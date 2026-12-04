import { FinitaError } from "./FinitaError.js";
import { formatName } from "../util/index.js";

export class ProcessFinalizedError extends FinitaError {
  readonly code = "processFinalized";
  readonly processName: string;

  constructor(processName: string) {
    super(
      `Process ${formatName(processName)} has already been built; ProcessBuilder.build() may only be called once`,
    );
    this.name = "ProcessFinalizedError";
    this.processName = processName;
  }
}
