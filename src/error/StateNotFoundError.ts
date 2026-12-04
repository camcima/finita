import { FinitaError } from "./FinitaError.js";
import { formatName } from "../util/index.js";

export class StateNotFoundError extends FinitaError {
  readonly code = "stateNotFound";
  readonly stateName: string;
  readonly availableStates: readonly string[];

  constructor(stateName: string, availableStates: Iterable<string>) {
    const list = Array.from(availableStates);
    const display =
      list.length > 0 ? list.map((n) => formatName(n)).join(", ") : "(none)";
    super(`State ${formatName(stateName)} not found. Available: ${display}`);
    this.name = "StateNotFoundError";
    this.stateName = stateName;
    this.availableStates = Object.freeze([...list]);
  }
}
