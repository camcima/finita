import { FinitaError } from "./FinitaError.js";
import { formatName } from "../util/index.js";

/**
 * Thrown by AbstractNamedProcessDetector.addProcess() when a different
 * process is already registered under the same name. Silently replacing it
 * would swap the workflow graph for every subject routed to that name.
 */
export class DuplicateProcessError extends FinitaError {
  readonly code = "duplicateProcess";
  readonly processName: string;

  constructor(processName: string) {
    super(
      `A different process is already registered under the name ${formatName(processName)}`,
    );
    this.name = "DuplicateProcessError";
    this.processName = processName;
  }
}
