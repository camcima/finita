import { FinitaError } from "./FinitaError.js";
import { formatName } from "../util/index.js";

/**
 * Rejects an operation chained via EnqueueContext.enqueue() whose chain —
 * the sequence of operations each enqueued by an after-observer of the
 * previous one — is longer than maxChainDepth. Chained operations are not
 * awaited by any caller, so this error reaches the host through the
 * onChainedOperationError hook.
 */
export class ChainDepthExceededError extends FinitaError {
  readonly code = "chainDepthExceeded";
  readonly eventName: string | null;
  readonly depthLimit: number;

  constructor(eventName: string | null, depthLimit: number) {
    super(
      `${eventName === null ? "checkTransitions()" : `Chained event ${formatName(eventName)}`} rejected: ` +
        `more than ${depthLimit} operation(s) were chained via EnqueueContext.enqueue() ` +
        `without the chain ending — after-observers are likely enqueuing each other in a cycle ` +
        `(e.g. onEnter transitions that lead back to each other). ` +
        `Raise maxChainDepth if the chain is legitimate and bounded. ` +
        `Transitions committed before this error are NOT rolled back.`,
    );
    this.name = "ChainDepthExceededError";
    this.eventName = eventName;
    this.depthLimit = depthLimit;
  }
}
