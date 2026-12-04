import { FinitaError } from "./FinitaError.js";

export type GraphValidationCode =
  | "unknownTarget"
  | "unknownSource"
  | "missingInitialState"
  | "multipleInitialStates"
  | "invalidStateName"
  | "invalidEventName"
  | "invalidConditionName"
  | "invalidTransitionWeight"
  | "orphanState";

export class GraphValidationError extends FinitaError {
  readonly code: GraphValidationCode;
  readonly details: Readonly<Record<string, unknown>>;

  constructor(
    code: GraphValidationCode,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(`[${code}] ${message}`);
    this.name = "GraphValidationError";
    this.code = code;
    // Freeze array values too (initialStates, orphanStates), matching how
    // every other error freezes its collections; copy them first so the
    // caller's own arrays are left alone.
    this.details = Object.freeze(
      Object.fromEntries(
        Object.entries(details).map(([key, value]) => [
          key,
          Array.isArray(value) ? Object.freeze([...value]) : value,
        ]),
      ),
    );
  }
}
