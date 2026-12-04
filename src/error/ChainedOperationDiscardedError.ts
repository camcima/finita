import { FinitaError } from "./FinitaError.js";
import { formatName } from "../util/index.js";

/**
 * Reported through onChainedOperationError for an operation that an
 * after-observer enqueued during a transition whose after-phase failed —
 * another after-observer of the same transition threw, for example because
 * persisting the new state failed. The caller of that operation was told it
 * failed, so the chain does not continue past it. `cause` is the
 * after-observer error (an AggregateError when several threw). The
 * transition itself stays committed, as after-observer errors never roll
 * back.
 */
export class ChainedOperationDiscardedError extends FinitaError {
  readonly code = "chainedOperationDiscarded";
  readonly eventName: string;

  constructor(eventName: string, cause: unknown) {
    super(
      `Chained event ${formatName(eventName)} was discarded: an after-observer of the ` +
        `transition that enqueued it failed, so the chain does not continue past that ` +
        `transition. See the cause for the observer error.`,
      { cause },
    );
    this.name = "ChainedOperationDiscardedError";
    this.eventName = eventName;
  }
}
