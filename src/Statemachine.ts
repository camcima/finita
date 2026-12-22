import type { StatemachineInterface } from './interfaces/StatemachineInterface.js';
import type { StateInterface } from './interfaces/StateInterface.js';
import type { ProcessInterface } from './interfaces/ProcessInterface.js';
import type { EventInterface } from './interfaces/EventInterface.js';
import type { MutexInterface } from './interfaces/MutexInterface.js';
import type { TransitionSelectorInterface } from './interfaces/TransitionSelectorInterface.js';
import type { BeforeTransitionObserver } from './interfaces/BeforeTransitionObserverInterface.js';
import type {
  AfterTransitionObserver,
  EnqueueContext,
} from './interfaces/AfterTransitionObserverInterface.js';
import type { TransitionFrame } from './interfaces/TransitionFrameInterface.js';
import type { StatemachineOptions } from './interfaces/StatemachineOptions.js';
import { OneOrNoneActiveTransition } from './selector/OneOrNoneActiveTransition.js';
import { NullMutex } from './mutex/NullMutex.js';
import { OperationQueue } from './internal/OperationQueue.js';
import type { QueuedOperation } from './internal/OperationQueue.js';
import { ActiveTransitionFilter } from './filter/ActiveTransitionFilter.js';
import { WrongEventForStateError } from './error/WrongEventForStateError.js';
import { LockCanNotBeAcquiredError } from './error/LockCanNotBeAcquiredError.js';
import { LockCanNotBeReleasedError } from './error/LockCanNotBeReleasedError.js';
import { LockOwnershipUncertainError } from './error/LockOwnershipUncertainError.js';
import { AutomaticTransitionCycleError } from './error/AutomaticTransitionCycleError.js';
import { ReentrancyError } from './error/ReentrancyError.js';
import { QueueLimitExceededError } from './error/QueueLimitExceededError.js';
import { ChainDepthExceededError } from './error/ChainDepthExceededError.js';
import { ChainedOperationsExceededError } from './error/ChainedOperationsExceededError.js';
import { ChainedOperationDiscardedError } from './error/ChainedOperationDiscardedError.js';
import { isMap, isPromiseLike, formatName } from './util/index.js';

/**
 * The queue uses a null event name for checkTransitions(), so a non-string
 * from an untyped caller (null from a JSON body) must not slip through and
 * run the automatic transitions instead.
 */
function assertEventName(name: unknown, operation: string): void {
  if (typeof name !== 'string') {
    throw new TypeError(
      `${operation} expects an event name string; got ${name === null ? 'null' : typeof name}`,
    );
  }
}

/** Checked before queuing: event commands would otherwise run before the bad context is noticed. */
function assertContext(context: unknown, operation: string): void {
  if (context != null && !isMap(context)) {
    throw new TypeError(`${operation} expects context to be a Map`);
  }
}

export class Statemachine<TSubject = unknown> implements StatemachineInterface<TSubject> {
  private readonly subject: TSubject;
  private readonly process: ProcessInterface;
  private readonly transitionSelector: TransitionSelectorInterface<TSubject>;
  private readonly mutex: MutexInterface;

  private currentState: StateInterface;
  private lastState: StateInterface | null = null;

  private autoreleaseLock: boolean;
  private readonly maxAutomaticHops: number;
  private readonly maxChainDepth: number;
  private readonly maxChainedOperations: number;
  private readonly maxQueueLength: number;
  /** Incremented on every committed transition; identifies the current state entry (EnqueueOptions.ifSameEntry). */
  private entrySeq = 0;

  private readonly queue = new OperationQueue();
  private running = false;
  private idleWaiters: Array<() => void> = [];
  private inSyncCallback = false;
  /** Set when releasing a held lock fails; see LockOwnershipUncertainError. */
  private ownershipUncertainty: { err: unknown } | null = null;
  /** True while the running operation holds a lock that it took and will release. */
  private operationHoldsLock = false;
  /** True from a successful manual acquireLock() until releaseLock(). */
  private manualHold = false;
  /** How many releases of a held lock have started; a change during an operation means it lost the lock. */
  private heldReleases = 0;
  /** In-flight release shared by overlapping releaseMutex() calls. */
  private pendingRelease: Promise<{ err: unknown } | null> | null = null;

  private readonly beforeObservers: BeforeTransitionObserver<TSubject>[] = [];
  private readonly afterObservers: AfterTransitionObserver<TSubject>[] = [];

  private readonly onChainedOperationError?: StatemachineOptions<TSubject>['onChainedOperationError'];
  private readonly onReleaseError?: StatemachineOptions<TSubject>['onReleaseError'];

  constructor(
    subject: TSubject,
    process: ProcessInterface,
    options: StatemachineOptions<TSubject> = {},
  ) {
    this.subject = subject;
    this.process = process;
    this.currentState =
      options.initialStateName !== undefined
        ? process.getState(options.initialStateName)
        : process.getInitialState();
    this.transitionSelector =
      options.transitionSelector ?? new OneOrNoneActiveTransition<TSubject>();
    this.mutex = options.mutex ?? new NullMutex();
    this.autoreleaseLock = options.autoreleaseLock ?? true;
    const hops = options.maxAutomaticHops ?? 100;
    if (!Number.isInteger(hops) || hops < 1) {
      throw new RangeError(
        `maxAutomaticHops must be a positive integer; got ${String(options.maxAutomaticHops)}`,
      );
    }
    this.maxAutomaticHops = hops;
    const chainDepth = options.maxChainDepth ?? 100;
    if (!Number.isInteger(chainDepth) || chainDepth < 1) {
      throw new RangeError(
        `maxChainDepth must be a positive integer; got ${String(options.maxChainDepth)}`,
      );
    }
    this.maxChainDepth = chainDepth;
    const chainedOps = options.maxChainedOperations ?? 1000;
    if (!Number.isInteger(chainedOps) || chainedOps < 1) {
      throw new RangeError(
        `maxChainedOperations must be a positive integer; got ${String(options.maxChainedOperations)}`,
      );
    }
    this.maxChainedOperations = chainedOps;
    const maxQueue = options.maxQueueLength ?? Infinity;
    if (maxQueue !== Infinity && (!Number.isInteger(maxQueue) || maxQueue < 1)) {
      throw new RangeError(
        `maxQueueLength must be a positive integer; got ${String(options.maxQueueLength)}`,
      );
    }
    this.maxQueueLength = maxQueue;
    this.onChainedOperationError = options.onChainedOperationError;
    this.onReleaseError = options.onReleaseError;
  }

  // --- public getters ---

  getCurrentState(): StateInterface {
    return this.currentState;
  }

  getLastState(): StateInterface | null {
    return this.lastState;
  }

  getSubject(): TSubject {
    return this.subject;
  }

  getProcess(): ProcessInterface {
    return this.process;
  }

  // --- public observer attach/detach ---

  attachBefore(observer: BeforeTransitionObserver<TSubject>): void {
    if (this.beforeObservers.includes(observer)) return;
    this.beforeObservers.push(observer);
  }

  detachBefore(observer: BeforeTransitionObserver<TSubject>): void {
    const idx = this.beforeObservers.indexOf(observer);
    if (idx >= 0) this.beforeObservers.splice(idx, 1);
  }

  /** Snapshot — detaching later does not change an already-returned list,
   *  and mutating it does not change the machine's registrations. */
  getBeforeObservers(): Iterable<BeforeTransitionObserver<TSubject>> {
    return [...this.beforeObservers];
  }

  attachAfter(observer: AfterTransitionObserver<TSubject>): void {
    if (this.afterObservers.includes(observer)) return;
    this.afterObservers.push(observer);
  }

  detachAfter(observer: AfterTransitionObserver<TSubject>): void {
    const idx = this.afterObservers.indexOf(observer);
    if (idx >= 0) this.afterObservers.splice(idx, 1);
  }

  /** Snapshot — see getBeforeObservers. */
  getAfterObservers(): Iterable<AfterTransitionObserver<TSubject>> {
    return [...this.afterObservers];
  }

  // --- public locking ---

  /**
   * Acquires the mutex and keeps it until releaseLock(). When an operation is
   * running on a lock it took itself, that lock is taken over: the operation
   * no longer releases it when it ends.
   */
  async acquireLock(): Promise<boolean> {
    while (true) {
      if (this.pendingRelease) await this.pendingRelease;
      if (this.operationHoldsLock && this.mutexIsAcquired()) {
        this.manualHold = true;
        return true;
      }
      const releasesBefore = this.heldReleases;
      if (!(await this.mutex.acquireLock())) return false;
      // The mutex may have shared this acquire with an operation that has
      // since ended and released the lock again; then it must be retaken.
      if (
        this.heldReleases === releasesBefore ||
        (!this.pendingRelease && this.mutexIsAcquired())
      ) {
        this.manualHold = true;
        return true;
      }
    }
  }

  /**
   * Releases the mutex. A failed release — whether the mutex throws or
   * returns false — is reported to the onReleaseError hook; it is not thrown,
   * so manual lock management keeps its existing control flow. Inspect
   * isLockAcquired() (or the hook) to learn whether the lock was actually
   * freed.
   *
   * A failed release of a held lock makes every later operation reject with
   * LockOwnershipUncertainError; a successful call here is how to recover.
   *
   * If acquireLock() took over the lock of an operation that is still running,
   * the lock is handed back to that operation, which releases it when it ends.
   * Any other release during an operation frees the lock at once, and the
   * operation then rejects, because part of it ran without the lock.
   */
  async releaseLock(): Promise<void> {
    const handBack = this.manualHold && this.operationHoldsLock;
    this.manualHold = false;
    if (handBack) return;
    await this.releaseMutex();
  }

  isLockAcquired(): boolean {
    return this.mutexIsAcquired();
  }

  /**
   * Reads mutex.isAcquired(), insisting on a synchronous boolean. The engine
   * treats the result as "this machine already holds the lock" and skips
   * acquisition when it is truthy, so an async implementation (a Promise is
   * always truthy) would silently disable all mutual exclusion. Throwing
   * makes that misuse fail closed: the operation rejects without running.
   */
  private mutexIsAcquired(): boolean {
    const held: unknown = this.mutex.isAcquired();
    if (typeof held !== 'boolean') {
      throw new TypeError(
        `MutexInterface.isAcquired() must return a boolean synchronously; got ${
          isPromiseLike(held) ? 'a Promise' : typeof held
        }. It reports whether this mutex instance holds the lock; use isLocked() for an async query.`,
      );
    }
    return held;
  }

  isAutoreleaseLock(): boolean {
    return this.autoreleaseLock;
  }

  setAutoreleaseLock(autorelease: boolean): void {
    this.autoreleaseLock = autorelease;
  }

  // --- public top-level operations ---

  triggerEvent(name: string, context?: Map<string, unknown>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      assertEventName(name, 'triggerEvent()');
      assertContext(context, 'triggerEvent()');
      this.assertNotReentrant(`triggerEvent(${formatName(name)})`);
      this.enqueueOperation(name, context, resolve, reject, { chainDepth: 0 });
    });
  }

  checkTransitions(context?: Map<string, unknown>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      assertContext(context, 'checkTransitions()');
      this.assertNotReentrant('checkTransitions()');
      this.enqueueOperation(null, context, resolve, reject, { chainDepth: 0 });
    });
  }

  /**
   * Resolves once the operation queue is empty and the runner is idle —
   * i.e. every operation enqueued so far, including operations chained via
   * EnqueueContext.enqueue(), has completed. Resolves immediately if the
   * machine is already idle. Note this is a quiescence point, not a
   * receipt: work scheduled later (e.g. from a timer) starts a new drain.
   *
   * Like triggerEvent/checkTransitions, this may not be called from inside an
   * observer or condition of the same machine: the machine cannot reach idle
   * while the runner is blocked on that very callback, so awaiting it there
   * always deadlocks.
   */
  whenIdle(): Promise<void> {
    // Reject rather than throw, matching triggerEvent/checkTransitions, so
    // `sm.whenIdle().catch(...)` handles the violation.
    if (this.inSyncCallback) {
      return Promise.reject(new ReentrancyError('whenIdle()'));
    }
    if (!this.running && this.queue.isEmpty()) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.idleWaiters.push(resolve);
    });
  }

  /** Runs fn with the re-entrancy flag set for its SYNCHRONOUS portion only:
   *  the flag is cleared as soon as fn returns (before any promise it returned
   *  is awaited), so concurrent external callers are never affected. This
   *  catches triggerEvent/checkTransitions calls made before a callback's first
   *  await; calls made after a prior await are not detectable without
   *  AsyncLocalStorage (Node-only) and will still deadlock — a documented gap. */
  private guardSync<T>(fn: () => T): T {
    this.inSyncCallback = true;
    try {
      return fn();
    } finally {
      this.inSyncCallback = false;
    }
  }

  private assertNotReentrant(operation: string): void {
    if (this.inSyncCallback) {
      throw new ReentrancyError(operation);
    }
  }

  /** Single entry point to the operation queue — every enqueue kicks the runner. */
  private enqueueOperation(
    eventName: string | null,
    context: Map<string, unknown> | undefined,
    resolve: () => void,
    reject: (err: unknown) => void,
    chain: Pick<QueuedOperation, 'chainDepth' | 'chainBudget' | 'ifStateName' | 'ifEntrySeq'>,
  ): void {
    if (this.queue.size() >= this.maxQueueLength) {
      throw new QueueLimitExceededError(this.maxQueueLength, eventName);
    }
    this.queue.enqueue({
      eventName,
      // Passed by reference, not copied: event commands and the caller may
      // use it as a shared channel. Guards read it when the op RUNS, so a
      // caller must not mutate or reuse a Map while its op is queued.
      context: context ?? new Map<string, unknown>(),
      ...chain,
      resolve,
      reject,
    });
    void this.runIfIdle();
  }

  // --- internal runner ---

  private async runIfIdle(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (!this.queue.isEmpty()) {
        const op = this.queue.dequeue()!;
        try {
          await this.runOperation(op);
        } catch (err) {
          // runOperation settles op itself; reaching here is an engine
          // defect. Settle the op (a no-op if already settled) and keep
          // draining rather than stranding the queue, leaking whenIdle()
          // waiters and rejecting the fire-and-forget runIfIdle() promise.
          op.reject(err);
        }
      }
    } finally {
      this.running = false;
      // The drain loop only exits when the queue is empty, but guard anyway:
      // waiters must never be released while work is pending.
      if (this.queue.isEmpty() && this.idleWaiters.length > 0) {
        const waiters = this.idleWaiters;
        this.idleWaiters = [];
        for (const waiter of waiters) waiter();
      }
    }
  }

  private async runOperation(op: QueuedOperation): Promise<void> {
    // Let an in-flight release (a manual releaseLock(), or the previous
    // operation's autorelease) finish first. Deciding whether to acquire
    // while the lock is being handed back would read a stale "held" flag
    // and run this operation with no lock at all.
    if (this.pendingRelease) {
      await this.pendingRelease;
    }

    // After a failed release the ownership flag is unreliable: the unlock
    // may have happened remotely with its reply lost. Running on it would
    // skip acquisition and execute under a lock another machine may now
    // hold, so reject before touching the mutex or any callback.
    if (this.ownershipUncertainty) {
      op.reject(new LockOwnershipUncertainError(this.ownershipUncertainty.err));
      return;
    }

    if (op.ifStateName !== undefined && this.currentState.getName() !== op.ifStateName) {
      // Stale chained op — the machine moved on before it was dequeued.
      op.resolve();
      return;
    }

    if (op.ifEntrySeq !== undefined && this.entrySeq !== op.ifEntrySeq) {
      // Stale chained op — the machine committed another transition (it may
      // have left and re-entered the same state) since the op was enqueued.
      op.resolve();
      return;
    }

    if (op.chainDepth > this.maxChainDepth) {
      op.reject(new ChainDepthExceededError(op.eventName, this.maxChainDepth));
      return;
    }

    // If the caller has already acquired the mutex (e.g. manual lock
    // management with autoreleaseLock: false), don't reacquire — many
    // mutex implementations (database advisory locks, redis SET NX, etc.)
    // are not idempotent and will fail on the second acquire. We only
    // release in this method if we acquired in this method.
    //
    // The caller's promise settles only AFTER the release completes, so
    // `await sm.triggerEvent(...)` guarantees the lock is free again.
    let acquiredHere = false;
    // Whether to release is decided when the lock is acquired: a callback
    // calling setAutoreleaseLock() mid-operation must not strand the lock
    // the engine took. The new setting applies from the next operation.
    let releaseAfter = false;
    /** heldReleases once this operation has the lock; null until then. */
    let releasesAtStart: number | null = null;
    let failure: { err: unknown } | null = null;
    try {
      if (!this.mutexIsAcquired()) {
        if (!(await this.mutex.acquireLock())) {
          throw new LockCanNotBeAcquiredError('Lock can not be acquired!');
        }
        acquiredHere = true;
        releaseAfter = this.autoreleaseLock;
        this.operationHoldsLock = releaseAfter;
      }
      releasesAtStart = this.heldReleases;

      const event = op.eventName !== null ? this.resolveEvent(op.eventName) : null;

      await this.processOperation(event, op.context, op);
    } catch (err) {
      failure = { err };
    } finally {
      // Always release a lock this operation took, even if the mutex now
      // reports it is no longer held: that means it was released or lost
      // (an expired lease) while the operation ran, so part of it ran
      // without exclusion, and the caller must hear about it.
      // The exception is a manual acquireLock() that took the lock over.
      const releasing = acquiredHere && releaseAfter && !this.manualHold;
      const lostLock = releasesAtStart !== null && this.lostLockSince(releasesAtStart, releasing);
      this.operationHoldsLock = false;
      if (releasing) {
        const releaseFailure = await this.releaseMutex();
        // A release failure must not mask an operation error, but when the
        // operation succeeded the caller must learn the lock may still be
        // held — otherwise every later operation silently piggybacks on
        // (and never releases) the stuck lock.
        if (releaseFailure && !failure) failure = releaseFailure;
      }
      if (lostLock && !failure) {
        failure = {
          err: new LockCanNotBeReleasedError(
            'The lock was released or lost while the operation was running, so part of it ran without the lock. Transitions it committed are NOT rolled back.',
          ),
        };
      }
    }
    if (failure) {
      op.reject(failure.err);
    } else {
      op.resolve();
    }
  }

  /**
   * Whether the lock an operation ran under went away before it ended. The
   * counter also catches a lock that was released and taken again. The mutex
   * itself is only asked when the operation is not about to release the lock:
   * otherwise the release reports a lost lock.
   */
  private lostLockSince(releasesAtStart: number, releasing: boolean): boolean {
    if (this.heldReleases !== releasesAtStart) return true;
    if (releasing) return false;
    try {
      return !this.mutexIsAcquired();
    } catch {
      return false; // cannot tell; the next operation rejects on the same error
    }
  }

  /**
   * Releases the mutex, normalizing its two failure modes into one result: a
   * thrown error, and a false return — the failure signal MutexInterface /
   * LockAdapterInterface define (a PostgreSQL advisory unlock that returns
   * false, a Redis DEL that removed nothing). A false return means the lock
   * may still be held, so it must never be mistaken for a successful release.
   *
   * Every failure is surfaced through the diagnostic hook — when the
   * operation also failed, the rejection carries the operation error and this
   * hook is the only place the release error appears.
   *
   * A failure while the mutex claimed to hold the lock leaves ownership
   * uncertain and blocks later operations; a success clears that state. A
   * failed release of a lock the mutex did not claim (a defensive manual
   * release) is still reported but changes nothing.
   *
   * Overlapping calls (a manual releaseLock() racing an operation's
   * autorelease, or two manual calls) share one underlying release and its
   * outcome. Otherwise each would decide on its own pre-await isAcquired()
   * snapshot, and the loser — whose release a correct, owner-checked mutex
   * refuses because the winner already freed the lock — would mark
   * ownership uncertain although nothing is held.
   *
   * @returns null on success, or the failure wrapped for the caller to raise.
   */
  private releaseMutex(): Promise<{ err: unknown } | null> {
    if (!this.pendingRelease) {
      const attempt = this.releaseMutexOnce();
      this.pendingRelease = attempt;
      const clear = (): void => {
        if (this.pendingRelease === attempt) this.pendingRelease = null;
      };
      attempt.then(clear, clear);
    }
    return this.pendingRelease;
  }

  private async releaseMutexOnce(): Promise<{ err: unknown } | null> {
    // A mutex whose isAcquired() throws cannot say whether it holds the
    // lock; assume it does, so a failed release fails closed. The probe runs
    // separately from the release: a throwing probe must not stop the
    // release from being attempted, or the lock would be orphaned.
    let held = true;
    let probeFailure: { err: unknown } | null = null;
    try {
      held = this.mutexIsAcquired();
    } catch (err) {
      probeFailure = { err };
    }
    if (held) {
      this.heldReleases++;
      this.operationHoldsLock = false;
    }
    let failure: { err: unknown } | null = null;
    try {
      if (!(await this.mutex.releaseLock())) {
        failure = {
          err: held
            ? new LockCanNotBeReleasedError()
            : new LockCanNotBeReleasedError(
                'Lock can not be released: it was no longer held. It was released or lost (for example an expired lease) before this release, so any operation still running on it ran without the lock.',
              ),
        };
      }
    } catch (err) {
      failure = { err };
    }
    if (failure) {
      if (held) this.ownershipUncertainty = failure;
    } else {
      // The release went through, so ownership is known again — even if
      // the probe failed.
      this.ownershipUncertainty = null;
    }
    const reported = failure ?? probeFailure;
    if (reported) {
      const err = reported.err;
      this.callDiagnosticHook(() => this.onReleaseError?.(err));
    }
    return reported;
  }

  /**
   * Runs a user diagnostic hook in isolation. Neither a synchronous throw nor
   * a rejection of a returned promise may reach the drain loop or the host:
   * an unavailable telemetry backend must not fail an operation or, via an
   * unhandled rejection, terminate the process. A returned promise is
   * deliberately not awaited — a slow reporter must not stall the runner.
   */
  private callDiagnosticHook(hook: () => unknown): void {
    try {
      const result = hook();
      if (isPromiseLike(result)) {
        result.then(undefined, () => {
          /* swallow hook failures */
        });
      }
    } catch {
      /* swallow hook failures */
    }
  }

  private resolveEvent(name: string): EventInterface {
    if (!this.currentState.hasEvent(name)) {
      throw new WrongEventForStateError(this.currentState.getName(), name);
    }
    return this.currentState.getEvent(name);
  }

  /**
   * Drive transitions starting from the current state, following automatic
   * transitions until quiescent. The first iteration may use the supplied
   * event; subsequent iterations are automatic.
   */
  private async processOperation(
    initialEvent: EventInterface | null,
    context: Map<string, unknown>,
    op: Pick<QueuedOperation, 'chainDepth' | 'chainBudget'>,
  ): Promise<void> {
    let event = initialEvent;
    let automaticHops = 0;

    // Fire event-attached observers (imperative commands attached via
    // event.attach()) when the user-supplied event is resolved, regardless
    // of whether a transition fires. Runs once per triggerEvent call —
    // automatic transitions in the iteration loop have event=null and don't
    // re-trigger this dispatch.
    if (event) {
      const userEvent = event; // const capture for the closure (event is a mutable let)
      // Dispatch event-attached observers individually so each observer's
      // synchronous portion runs under the re-entrancy guard. Calling
      // invoke()/notify() wholesale would guard only the FIRST observer: the
      // notify loop awaits between observers, and guardSync clears the flag the
      // moment the first observer's update() yields. Iterate a snapshot so an
      // observer that detaches during dispatch can't shift the live set.
      const invokeArgs: readonly unknown[] = [this.subject, context];
      // oxlint-disable-next-line unicorn/no-useless-spread -- deliberate snapshot (see above)
      for (const observer of [...userEvent.getObservers()]) {
        await this.guardSync(() => observer.update(userEvent, invokeArgs));
      }
    }

    while (true) {
      const transitions = this.currentState.getTransitions();
      // Pass the guard per-transition: filter() awaits each isActive() call in
      // sequence, so a single guardSync around the whole call would protect
      // only the first condition. Wrapping each evaluation keeps a re-entrant
      // condition on a LATER transition detectable instead of deadlocking.
      const active = await ActiveTransitionFilter.filter(
        transitions,
        this.subject,
        context,
        event ?? undefined,
        (fn) => this.guardSync(fn),
      );
      const selected = this.guardSync(() => this.transitionSelector.selectTransition(active));

      if (!selected) {
        return;
      }

      const target = selected.getTargetState();

      if (selected.getEventName() === null) {
        automaticHops += 1;
        if (automaticHops > this.maxAutomaticHops) {
          throw new AutomaticTransitionCycleError(target.getName(), this.maxAutomaticHops);
        }
      }

      if (this.currentState !== target) {
        const frame: TransitionFrame<TSubject> = Object.freeze({
          subject: this.subject,
          fromState: this.currentState,
          toState: target,
          transition: selected,
          event,
          condition: selected.getCondition(),
          context: this.readonlyContext(context),
          timestamp: Date.now(),
          machineName: this.process.getName(),
        });

        // Before phase — first observer to throw aborts. Iterate a snapshot
        // so observers that detach (themselves or others) during notify
        // can't shift the live array under the iterator.
        // oxlint-disable-next-line unicorn/no-useless-spread -- deliberate snapshot (see above)
        for (const observer of [...this.beforeObservers]) {
          await this.guardSync(() => observer.notify(frame));
        }

        // Commit.
        this.lastState = this.currentState;
        this.currentState = target;
        const entrySeq = ++this.entrySeq;

        // After phase — collect errors, notify all, then rethrow.
        //
        // Operations enqueued during the after-phase are held until every
        // after-observer has run, and only then queued — or, if any observer
        // failed, discarded and reported. The caller is told this operation
        // failed, and the automatic transitions below stop, so the chain
        // must not keep going either (e.g. onEnter of a state whose
        // persistence just failed). An enqueue after the after-phase (from a
        // timer) is queued immediately.
        let held: Array<{ eventName: string; enqueue: () => void }> | null = [];
        const reportChained = (err: unknown, eventName: string): void => {
          this.callDiagnosticHook(() => this.onChainedOperationError?.(err, { eventName }));
        };
        const enqueueCtx: EnqueueContext = {
          enqueue: (chainedEventName, chainedCtx, ifStateName, options) => {
            assertEventName(chainedEventName, 'enqueue()');
            assertContext(chainedCtx, 'enqueue()');
            // One budget per caller-started operation, shared by every op
            // chained from it (created by the first enqueue of the chain).
            const budget = (op.chainBudget ??= { enqueued: 0 });
            if (budget.enqueued >= this.maxChainedOperations) {
              throw new ChainedOperationsExceededError(chainedEventName, this.maxChainedOperations);
            }
            const enqueue = (): void =>
              this.enqueueOperation(
                chainedEventName,
                chainedCtx,
                () => {
                  /* chained ops are not awaited by the original caller */
                },
                // Chained errors do not propagate to the original caller;
                // surface them through the optional sink instead.
                (err) => reportChained(err, chainedEventName),
                {
                  chainDepth: op.chainDepth + 1,
                  chainBudget: budget,
                  ifStateName,
                  ifEntrySeq: options?.ifSameEntry ? entrySeq : undefined,
                },
              );
            if (held) {
              // Same back-pressure as an immediate enqueue: held ops count.
              if (this.queue.size() + held.length >= this.maxQueueLength) {
                throw new QueueLimitExceededError(this.maxQueueLength, chainedEventName);
              }
              held.push({ eventName: chainedEventName, enqueue });
            } else {
              enqueue();
            }
            budget.enqueued++;
          },
        };

        const errors: unknown[] = [];
        // Snapshot, as for the before observers: an observer may detach during dispatch.
        // oxlint-disable-next-line unicorn/no-useless-spread -- deliberate snapshot
        for (const observer of [...this.afterObservers]) {
          try {
            await this.guardSync(() => observer.notify(frame, enqueueCtx));
          } catch (err) {
            errors.push(err);
          }
        }
        const failure =
          errors.length === 0
            ? null
            : errors.length === 1
              ? errors[0]
              : new AggregateError(errors, `${errors.length} after-transition observer(s) threw`);
        const pending = held;
        held = null;
        for (const chained of pending) {
          if (failure === null) {
            try {
              chained.enqueue();
            } catch (err) {
              // The queue filled up meanwhile (a concurrent caller).
              reportChained(err, chained.eventName);
            }
          } else {
            reportChained(
              new ChainedOperationDiscardedError(chained.eventName, failure),
              chained.eventName,
            );
          }
        }
        if (failure !== null) {
          // Observers may throw any value; it is rethrown as-is (an AggregateError for several).
          // oxlint-disable-next-line typescript/only-throw-error
          throw failure;
        }
      }

      // Auto-follow-on: continue with no event.
      event = null;
    }
  }

  private readonlyContext(ctx: Map<string, unknown>): ReadonlyMap<string, unknown> {
    // Wrap to discourage mutation. We don't deep-freeze the values themselves —
    // keys removed from the wrapper map don't affect the underlying ctx, so
    // a thin wrapper suffices.
    return new Map(ctx);
  }
}
