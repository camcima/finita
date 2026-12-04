import { FinitaError } from "./FinitaError.js";
import { formatName } from "../util/index.js";

export class StateEventNotFoundError extends FinitaError {
  readonly code = "stateEventNotFound";
  readonly stateName: string;
  readonly eventName: string;

  constructor(stateName: string, eventName: string) {
    super(
      `State ${formatName(stateName)} has no event ${formatName(eventName)}`,
    );
    this.name = "StateEventNotFoundError";
    this.stateName = stateName;
    this.eventName = eventName;
  }
}
