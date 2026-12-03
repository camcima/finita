import { FinitaError } from "./FinitaError.js";

/**
 * Thrown by Factory.createStatemachine() when the factory was configured
 * with `onMissingState: "throw"` and the state-name detector returned null
 * or undefined. Treat it as a data-integrity signal (a NULL state column, a
 * cache miss, a mis-mapped field): restarting the subject from the initial
 * state would let it repeat transitions it has already taken.
 */
export class MissingStateError extends FinitaError {
  readonly code = "missingState";
  readonly processName: string;

  constructor(processName: string) {
    super(
      `The state-name detector returned no state for a subject of process "${processName}". ` +
        `Refusing to fall back to the initial state (onMissingState: "throw").`,
    );
    this.name = "MissingStateError";
    this.processName = processName;
  }
}
