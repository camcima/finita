import type { StateNameDetectorInterface } from "../interfaces/StateNameDetectorInterface.js";
import type { StatefulInterface } from "../interfaces/StatefulInterface.js";
import { InvalidSubjectError } from "../error/InvalidSubjectError.js";

/**
 * Only the getter is required here: detection reads the state, and
 * StatefulStatusChanger (which needs the setter) is attached separately, so
 * read-only subjects stay valid for detection.
 */
export class StatefulStateNameDetector implements StateNameDetectorInterface<StatefulInterface> {
  detectCurrentStateName(subject: StatefulInterface): string | null {
    const value: unknown = subject;
    if (
      (typeof value !== "object" && typeof value !== "function") ||
      value === null
    ) {
      // Not an object at all: say what it is rather than reporting a
      // missing member, which would point at the wrong problem.
      const got =
        value === null || value === undefined
          ? String(value)
          : `a ${typeof value}`;
      throw new InvalidSubjectError(
        "StatefulInterface",
        [],
        `expected an object with getCurrentStateName(); got ${got}`,
      );
    }
    if (
      typeof (value as Partial<StatefulInterface>).getCurrentStateName !==
      "function"
    ) {
      throw new InvalidSubjectError("StatefulInterface", [
        "getCurrentStateName",
      ]);
    }
    const stateName: unknown = (
      value as StatefulInterface
    ).getCurrentStateName();
    // null/undefined pass through: the Factory's onMissingState decides.
    if (stateName != null && typeof stateName !== "string") {
      throw new InvalidSubjectError(
        "StatefulInterface",
        [],
        `getCurrentStateName() must return a string (or null for no state); got ${typeof stateName}`,
      );
    }
    return stateName ?? null;
  }
}
