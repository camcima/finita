import { FinitaError } from "./FinitaError.js";
import { formatName } from "../util/index.js";

export interface DuplicateTransitionConflict {
  fromState: string;
  toState: string;
  eventName: string | null;
  existingConditionName: string | null;
  newConditionName: string | null;
  existingWeight?: number;
  newWeight?: number;
}

export class DuplicateTransitionError extends FinitaError {
  readonly code = "duplicateTransition";
  readonly conflict: Readonly<DuplicateTransitionConflict>;

  constructor(conflict: DuplicateTransitionConflict) {
    const eventLabel = conflict.eventName ?? "<automatic>";
    const existing = conflict.existingConditionName ?? "<no condition>";
    const incoming = conflict.newConditionName ?? "<no condition>";
    const weightInfo =
      conflict.existingWeight !== undefined &&
      conflict.newWeight !== undefined &&
      conflict.existingWeight !== conflict.newWeight
        ? `, existing weight ${conflict.existingWeight} vs new weight ${conflict.newWeight}`
        : "";
    super(
      `Conflicting transition declarations from ${formatName(conflict.fromState)} to ${formatName(conflict.toState)} on event ${formatName(eventLabel)}: existing condition ${formatName(existing)} vs new condition ${formatName(incoming)}${weightInfo}`,
    );
    this.name = "DuplicateTransitionError";
    this.conflict = Object.freeze({ ...conflict });
  }
}
