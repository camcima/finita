import { FinitaError } from "./FinitaError.js";
import { formatName } from "../util/index.js";

export class WrongEventForStateError extends FinitaError {
  readonly code = "wrongEventForState";
  readonly stateName: string;
  readonly eventName: string;

  constructor(stateName: string, eventName: string) {
    super(
      `Current state ${formatName(stateName)} doesn't have event ${formatName(eventName)}`,
    );
    this.name = "WrongEventForStateError";
    this.stateName = stateName;
    this.eventName = eventName;
  }
}
