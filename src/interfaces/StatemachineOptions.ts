import type { MutexInterface } from "./MutexInterface.js";
import type { TransitionSelectorInterface } from "./TransitionSelectorInterface.js";

export interface StatemachineOptions<TSubject = unknown> {
  /** Override the process's initial state. Defaults to process.getInitialState(). */
  initialStateName?: string;
  /** Defaults to OneOrNoneActiveTransition. */
  transitionSelector?: TransitionSelectorInterface<TSubject>;
  /**
   * Defaults to NullMutex (no cross-process serialization).
   *
   * Must be exclusive to this machine — never share one MutexInterface
   * instance between machines: the engine reads isAcquired() as "this
   * machine holds the lock", so a shared instance silently disables mutual
   * exclusion. To coordinate machines, share the underlying
   * LockAdapterInterface (same resource name) and construct one mutex per
   * machine, as MutexFactory does.
   */
  mutex?: MutexInterface;
  /** When true, the engine releases the mutex at the end of each top-level operation. Defaults to true. */
  autoreleaseLock?: boolean;
  /**
   * Maximum number of automatic (eventless) transitions a single operation
   * may take before AutomaticTransitionCycleError is thrown. Guards against
   * non-terminating automatic loops while allowing legitimate bounded loops
   * (e.g. condition-terminated retry cycles). Note: transitions committed
   * before the limit is hit are NOT rolled back. Must be a positive integer;
   * constructing a Statemachine with a value < 1 throws a RangeError.
   * Defaults to 100.
   */
  maxAutomaticHops?: number;
  /**
   * Maximum length of a chain of operations enqueued via
   * EnqueueContext.enqueue(), where each link is enqueued by an
   * after-observer of the previous link's transition (OnEnterObserver is
   * the built-in example). The first chained op has depth 1; an op deeper
   * than this limit is rejected with ChainDepthExceededError, reported
   * through onChainedOperationError, and the chain ends there. Guards
   * against observers that enqueue each other in a cycle, which neither
   * maxAutomaticHops nor maxQueueLength bounds. Transitions committed
   * before the limit is hit are NOT rolled back. Must be a positive
   * integer; constructing a Statemachine with a value < 1 throws a
   * RangeError. Defaults to 100.
   */
  maxChainDepth?: number;
  /**
   * Maximum number of operations that may be chained, in total, from one
   * caller-started triggerEvent()/checkTransitions() call via
   * EnqueueContext.enqueue() — every descendant counts, however deep.
   * maxChainDepth limits how deep a chain goes; this limits its size, so an
   * after-observer that enqueues two events per transition cannot double
   * the work at every level. Exceeding it makes enqueue() throw
   * ChainedOperationsExceededError into the enqueuing after-observer's
   * error path, like maxQueueLength. Each caller-started operation gets its
   * own budget. Must be a positive integer; constructing a Statemachine with
   * a value < 1 throws a RangeError. Defaults to 1000.
   */
  maxChainedOperations?: number;
  /**
   * Called when an operation chained via EnqueueContext.enqueue() fails, or
   * is discarded because an after-observer of the transition that enqueued
   * it failed (ChainedOperationDiscardedError).
   * Chained operations are not awaited by the caller whose transition
   * enqueued them, so without this hook their errors are discarded.
   * The hook may be async. It is not awaited, and both exceptions it throws
   * and rejections of the promise it returns are swallowed — it must not be
   * able to break the machine's drain loop or surface as an unhandled
   * rejection. (The return type stays `void`, which already admits async
   * functions, so callbacks returning incidental values keep compiling.)
   */
  onChainedOperationError?: (
    error: unknown,
    info: { eventName: string },
  ) => void;
  /**
   * Maximum number of operations that may wait in the queue (the running
   * operation does not count). When the limit is reached, further
   * triggerEvent/checkTransitions calls reject with
   * QueueLimitExceededError, and EnqueueContext.enqueue() throws it into
   * the enqueuing after-observer's error path. In that case the original
   * caller's promise rejects even though its transition already
   * committed — check the machine's state, not just the rejection, before
   * retrying. Events that observers of that transition had already enqueued
   * are discarded (see ChainedOperationDiscardedError). Must be a positive integer when set. Defaults to Infinity
   * (unbounded, the previous behavior).
   */
  maxQueueLength?: number;
  /**
   * Diagnostic hook called whenever the automatic post-operation lock
   * release throws — including when the operation itself also failed, in
   * which case the caller's rejection carries the operation error and the
   * release error would otherwise be discarded. Does not change rejection
   * behavior. The hook may be async; it is not awaited, and both exceptions
   * it throws and rejections of the promise it returns are swallowed.
   */
  onReleaseError?: (error: unknown) => void;
}
