/**
 * Shared across every copy of the library in the process: Symbol.for()
 * returns the same symbol to the ESM and the CJS build alike.
 */
const FINITA_ERROR_BRAND = Symbol.for("@camcima/finita.error");

/**
 * True for any error thrown by @camcima/finita — from this copy of the
 * library or any other loaded in the same process (the package ships
 * separate ESM and CJS builds, and each defines its own classes).
 */
export function isFinitaError(value: unknown): value is FinitaError {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as Record<symbol, unknown>)[FINITA_ERROR_BRAND] === true
  );
}

export abstract class FinitaError extends Error {
  abstract readonly code: string;

  constructor(message?: string, options?: ErrorOptions) {
    super(message, options);
    if (new.target === FinitaError) {
      throw new TypeError(
        "FinitaError is abstract and cannot be instantiated directly",
      );
    }
    // Non-enumerable, so serialization and spreading are unchanged.
    Object.defineProperty(this, FINITA_ERROR_BRAND, { value: true });
  }

  /**
   * `err instanceof FinitaError` checks the shared brand, so the catch-all
   * also recognizes errors from another copy of the library (an ESM and a
   * CJS consumer in one process). Subclass checks such as
   * `instanceof WrongEventForStateError` keep ordinary, per-copy semantics;
   * check `err.code` to tell errors apart across copies.
   */
  static [Symbol.hasInstance](value: unknown): boolean {
    if (this === FinitaError) return isFinitaError(value);
    return Function.prototype[Symbol.hasInstance].call(this, value);
  }
}
