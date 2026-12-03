import type { MaybePromise } from "../MaybePromise.js";

export interface MutexInterface {
  acquireLock(): MaybePromise<boolean>;
  releaseLock(): MaybePromise<boolean>;
  /**
   * Whether THIS mutex instance currently holds the lock (local state).
   * Must return a boolean synchronously: the engine throws a TypeError, and
   * rejects the operation, if it returns anything else (such as a Promise).
   * Use isLocked() to ask whether anyone holds the lock.
   */
  isAcquired(): boolean;
  isLocked(): MaybePromise<boolean>;
}
