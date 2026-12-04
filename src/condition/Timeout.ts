import type { ConditionInterface } from "../interfaces/ConditionInterface.js";
import type { LastStateHasChangedDateInterface } from "../interfaces/LastStateHasChangedDateInterface.js";
import { InvalidSubjectError } from "../error/InvalidSubjectError.js";

function isLastStateHasChangedDate(
  obj: unknown,
): obj is LastStateHasChangedDateInterface {
  return (
    typeof obj === "object" &&
    obj !== null &&
    "getLastStateHasChangedDate" in obj &&
    typeof (obj as LastStateHasChangedDateInterface)
      .getLastStateHasChangedDate === "function"
  );
}

export class Timeout implements ConditionInterface {
  private readonly timeoutMs: number;
  private readonly label: string;

  constructor(timeoutMs: number, label?: string) {
    // A negative value would pass the instant the state is entered, and NaN
    // (e.g. an unset env var through Number()) or a string would never pass.
    if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
      throw new RangeError(
        `Timeout timeoutMs must be a non-negative finite number; got ${String(timeoutMs)}`,
      );
    }
    this.timeoutMs = timeoutMs;
    this.label = label ?? `${timeoutMs}ms`;
  }

  getName(): string {
    return `Timeout: ${this.label}`;
  }

  protected getLastStateHasChangedDate(
    subject: unknown,
    _context: Map<string, unknown>,
  ): Date {
    if (isLastStateHasChangedDate(subject)) {
      const date: unknown = subject.getLastStateHasChangedDate();
      // An Invalid Date would make the guard silently never pass; a number
      // or string would throw a bare TypeError from getTime().
      if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
        throw new InvalidSubjectError(
          "LastStateHasChangedDateInterface",
          [],
          // Describe the value by kind only: String() can throw (a
          // null-prototype object) and would copy subject data or function
          // source into the message.
          `getLastStateHasChangedDate() must return a valid Date; got ${
            date instanceof Date
              ? "an Invalid Date"
              : date === null
                ? "null"
                : `a value of type ${typeof date}`
          }`,
        );
      }
      return date;
    }
    throw new InvalidSubjectError("LastStateHasChangedDateInterface", [
      "getLastStateHasChangedDate",
    ]);
  }

  checkCondition(subject: unknown, context: Map<string, unknown>): boolean {
    return (
      this.getLastStateHasChangedDate(subject, context).getTime() +
        this.timeoutMs <=
      Date.now()
    );
  }
}
