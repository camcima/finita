import { FinitaError } from "./FinitaError.js";
import { formatName } from "../util/index.js";

export class DuplicateStateError extends FinitaError {
  readonly code = "duplicateState";
  readonly stateName: string;

  constructor(stateName: string) {
    super(
      `A state named ${formatName(stateName)} is already declared in this process`,
    );
    this.name = "DuplicateStateError";
    this.stateName = stateName;
  }
}
