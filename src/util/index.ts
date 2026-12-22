import type { Named } from '../interfaces/Named.js';

export function isNamed(obj: unknown): obj is Named {
  return (
    (typeof obj === 'object' || typeof obj === 'function') &&
    obj !== null &&
    'getName' in obj &&
    typeof (obj as Named).getName === 'function'
  );
}

/**
 * Render any value as a string without ever throwing. A function is rendered
 * by its name — String(fn) would be its source code, which must not leak
 * into logs, error messages or published diagrams. A value String() cannot
 * convert (a null-prototype object, a throwing toString) becomes
 * "[unprintable]".
 */
export function safeString(value: unknown): string {
  try {
    if (typeof value === 'string') return value;
    if (typeof value === 'function') {
      const name: unknown = value.name;
      return typeof name === 'string' && name !== '' ? name : '[anonymous function]';
    }
    return String(value);
  } catch {
    return '[unprintable]';
  }
}

/**
 * Render any value by its getName() when present, otherwise by safeString().
 * Total: always returns a string and never throws, even when getName()
 * itself throws or returns a non-string such as a function.
 */
export function nameOrString(obj: unknown): string {
  try {
    if (isNamed(obj)) return safeString(obj.getName());
  } catch {
    return '[unprintable]';
  }
  return safeString(obj);
}

/**
 * Characters JSON.stringify leaves as-is but that still break or forge log
 * lines: DEL, the C1 controls (including NEL), the Unicode line and
 * paragraph separators, and the bidirectional embedding, override and
 * isolate controls, which reorder the text displayed around them. Built from code points so the source file itself
 * never contains them.
 */
const LINE_UNSAFE = new RegExp(
  `[${String.fromCharCode(0x7f)}-${String.fromCharCode(0x9f)}${String.fromCharCode(0x2028, 0x2029)}${String.fromCharCode(0x202a)}-${String.fromCharCode(0x202e)}${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}]`,
  'g',
);

/**
 * Quote a name for interpolation into an error or log message, escaping
 * every control character and line break so a name that arrives at runtime
 * (an event passed to triggerEvent, a persisted state name, a detected
 * process name) cannot forge or truncate the message. Ordinary names render
 * exactly as before: formatName("draft") is "\"draft\"".
 */
export function formatName(value: unknown): string {
  return JSON.stringify(safeString(value)).replace(
    LINE_UNSAFE,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

/**
 * True for a Map from any realm (instanceof would reject one created in a
 * node:vm context or another window).
 */
export function isMap(value: unknown): value is Map<unknown, unknown> {
  return Object.prototype.toString.call(value) === '[object Map]';
}

/**
 * True for any thenable. Callers use it to await a MaybePromise only when it
 * actually is one: awaiting a plain value still yields to the microtask
 * queue, which ends the synchronous window the re-entrancy guard relies on.
 */
export function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    typeof (value as PromiseLike<T>).then === 'function'
  );
}
