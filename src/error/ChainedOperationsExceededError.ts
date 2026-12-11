import { FinitaError } from './FinitaError.js';
import { formatName } from '../util/index.js';

/**
 * Thrown by EnqueueContext.enqueue() when the operations chained from one
 * caller-started operation would exceed maxChainedOperations. Unlike
 * maxChainDepth, which limits how deep a chain goes, this limits how many
 * operations it holds in total, so an observer that enqueues several events
 * per transition cannot grow the chain exponentially. Like
 * QueueLimitExceededError, it is thrown into the enqueuing after-observer's
 * error path: the enqueuing operation rejects even though its own
 * transition committed.
 */
export class ChainedOperationsExceededError extends FinitaError {
  readonly code = 'chainedOperationsExceeded';
  readonly eventName: string;
  readonly operationLimit: number;

  constructor(eventName: string, operationLimit: number) {
    super(
      `Cannot enqueue event ${formatName(eventName)}: the operations chained from one ` +
        `triggerEvent()/checkTransitions() call already reached maxChainedOperations ` +
        `(${operationLimit}). After-observers are likely enqueuing more than one event per ` +
        `transition in a loop. Raise maxChainedOperations if the work is legitimate and bounded. ` +
        `Transitions committed before this error are NOT rolled back.`,
    );
    this.name = 'ChainedOperationsExceededError';
    this.eventName = eventName;
    this.operationLimit = operationLimit;
  }
}
