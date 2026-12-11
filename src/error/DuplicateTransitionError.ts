import { FinitaError } from './FinitaError.js';
import { formatName } from '../util/index.js';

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
  readonly code = 'duplicateTransition';
  readonly conflict: Readonly<DuplicateTransitionConflict>;

  constructor(conflict: DuplicateTransitionConflict) {
    const eventLabel = conflict.eventName ?? '<automatic>';
    const existing = conflict.existingConditionName ?? '<no condition>';
    const incoming = conflict.newConditionName ?? '<no condition>';
    const details: string[] = [];
    if (existing !== incoming) {
      details.push(
        `existing condition ${formatName(existing)} vs new condition ${formatName(incoming)}`,
      );
    } else if (conflict.existingConditionName !== null) {
      // Same name, so the conflict is object identity: conditions are
      // compared by reference, and two instances never deduplicate.
      details.push(
        `two different condition objects both named ${formatName(existing)} (conditions are compared by identity; reuse one instance to declare the same transition twice)`,
      );
    }
    if (
      conflict.existingWeight !== undefined &&
      conflict.newWeight !== undefined &&
      conflict.existingWeight !== conflict.newWeight
    ) {
      details.push(
        `existing weight ${conflict.existingWeight} vs new weight ${conflict.newWeight}`,
      );
    }
    super(
      `Conflicting transition declarations from ${formatName(conflict.fromState)} to ${formatName(conflict.toState)} on event ${formatName(eventLabel)}: ${details.join(', ')}`,
    );
    this.name = 'DuplicateTransitionError';
    this.conflict = Object.freeze({ ...conflict });
  }
}
