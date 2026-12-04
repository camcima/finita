import type { MaybePromise } from "../MaybePromise.js";
import type { TransitionFrame } from "./TransitionFrameInterface.js";

/** Options for EnqueueContext.enqueue(). */
export interface EnqueueOptions {
  /**
   * When true, the enqueued event is silently skipped if the machine has
   * committed any transition since the transition whose observer received
   * this EnqueueContext — i.e. it runs only while the machine is still in
   * the very entry of frame.toState that the frame announced. Unlike
   * ifStateName, leaving the state and returning to it (even within the
   * same operation) makes the op stale. Defaults to false.
   */
  ifSameEntry?: boolean;
}

/**
 * Handle passed to AfterTransitionObserver.notify so observers can
 * append events to the FSM's queue without reentering it.
 *
 * enqueue() never runs the event inline — it returns immediately. The
 * event runs as its own top-level operation after the current operation
 * (and any auto-follow-on transitions) completes.
 *
 * An event enqueued while the transition's after-observers are running is
 * held until all of them have run. It is queued if every observer
 * succeeded; if any threw, it is discarded and reported to
 * onChainedOperationError as a ChainedOperationDiscardedError, so the chain
 * does not continue past a transition whose caller was told it failed. An
 * event enqueued after the after-phase (from a timer) is queued at once.
 *
 * Each enqueued operation is one link deeper in the chain that started with
 * the operation whose transition fired the observer. A chain longer than the
 * machine's maxChainDepth (default 100) is cut: the op is rejected with
 * ChainDepthExceededError, reported through onChainedOperationError. This is
 * what stops observers that enqueue each other in a cycle — maxAutomaticHops
 * counts only eventless hops inside one operation, and maxQueueLength only
 * pending operations, so neither bounds such a cycle. The chain's total size
 * is limited too: once maxChainedOperations (default 1000) operations have
 * been chained from one caller-started operation, enqueue() throws
 * ChainedOperationsExceededError, so an observer that enqueues several
 * events per transition cannot grow the chain exponentially.
 */
export interface EnqueueContext {
  /**
   * @param ifStateName When provided, the enqueued event is silently
   * skipped unless the machine is still in that state when the operation
   * is dequeued — the machine may have moved on in the meantime.
   * If the machine leaves and returns to that state, the op is not skipped
   * — only the state name is compared, not entry identity or count. Pass
   * `{ ifSameEntry: true }` to compare entry identity as well.
   * @param options See EnqueueOptions.
   */
  enqueue(
    event: string,
    context?: Map<string, unknown>,
    ifStateName?: string,
    options?: EnqueueOptions,
  ): void;
}

/**
 * Runs after a transition has committed. State has already moved.
 *
 * Errors thrown by an after-observer do NOT roll back the transition.
 * All after-observers are still invoked (no early bail). After all have
 * run, the caller's promise rejects: with the thrown error if exactly
 * one observer threw, or with a standard AggregateError if multiple did.
 */
export interface AfterTransitionObserver<TSubject = unknown> {
  notify(
    frame: TransitionFrame<TSubject>,
    ctx: EnqueueContext,
  ): MaybePromise<void>;
}
