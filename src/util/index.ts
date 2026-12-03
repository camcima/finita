import type { Named } from "../interfaces/Named.js";

export function isNamed(obj: unknown): obj is Named {
  return (
    (typeof obj === "object" || typeof obj === "function") &&
    obj !== null &&
    "getName" in obj &&
    typeof (obj as Named).getName === "function"
  );
}

/**
 * Render any value by its getName() when present, String(value) otherwise.
 * Total: always returns a string and never throws. A function without
 * getName() is rendered by its name — String(fn) would be its source code,
 * which must not leak into logs or published diagrams.
 */
export function nameOrString(obj: unknown): string {
  try {
    if (isNamed(obj)) return String(obj.getName());
    if (typeof obj === "function") return obj.name || "[anonymous function]";
    return String(obj);
  } catch {
    return "[unprintable]";
  }
}

/**
 * True for any thenable. Callers use it to await a MaybePromise only when it
 * actually is one: awaiting a plain value still yields to the microtask
 * queue, which ends the synchronous window the re-entrancy guard relies on.
 */
export function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    typeof (value as PromiseLike<T>).then === "function"
  );
}
