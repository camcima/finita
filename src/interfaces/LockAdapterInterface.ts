import type { MaybePromise } from "../MaybePromise.js";

/**
 * A named lock shared by every machine that should exclude each other.
 * MutexFactory creates one LockAdapterMutex per machine over the same
 * adapter, so all exclusion — including between two machines in the same
 * process — comes from the adapter.
 *
 * Required semantics:
 * - acquireLock(name) returns false while the lock is held by anyone,
 *   including another caller in the same process, connection or session.
 *   It must not be re-entrant or reference-counted: PostgreSQL session
 *   advisory locks, for example, succeed again for the session that already
 *   holds them, so an adapter built on them needs a dedicated connection per
 *   held lock (see docs/mutex.md).
 * - releaseLock(name) releases only a lock this adapter acquired, and
 *   returns false if it could not — never another holder's lock.
 */
export interface LockAdapterInterface {
  acquireLock(resourceName: string): MaybePromise<boolean>;
  releaseLock(resourceName: string): MaybePromise<boolean>;
  isLocked(resourceName: string): MaybePromise<boolean>;
}
