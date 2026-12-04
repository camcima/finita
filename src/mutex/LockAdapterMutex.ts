import type { MutexInterface } from "../interfaces/MutexInterface.js";
import type { LockAdapterInterface } from "../interfaces/LockAdapterInterface.js";

export class LockAdapterMutex implements MutexInterface {
  private readonly lockAdapter: LockAdapterInterface;
  private readonly resourceName: string;
  private acquired = false;
  private pendingAcquire: Promise<boolean> | null = null;
  private pendingRelease: Promise<boolean> | null = null;

  constructor(lockAdapter: LockAdapterInterface, resourceName: string) {
    this.lockAdapter = lockAdapter;
    this.resourceName = resourceName;
  }

  /**
   * Overlapping calls share one underlying acquire: the `acquired` flag is
   * only set after the adapter resolves, so without this both callers would
   * pass the check and acquire twice on a non-idempotent adapter (database
   * advisory locks, redis SET NX). The pending promise is cleared once it
   * settles, so a failed acquire can still be retried.
   *
   * The clearing is attached to the attempt only after it is stored: an
   * adapter that throws synchronously settles the attempt before the
   * assignment would otherwise run, and clearing inside the attempt itself
   * would then leave the rejected promise cached forever.
   */
  async acquireLock(): Promise<boolean> {
    // Never start an acquire while a release is in flight: the lock is
    // still held at the adapter, and the stale `acquired` flag would let
    // this call report success for a lock that is being handed back.
    if (this.pendingRelease) {
      await this.pendingRelease.catch(() => false);
    }
    if (this.acquired) {
      return true;
    }
    if (!this.pendingAcquire) {
      const attempt = (async () => {
        // Normalize at the trust boundary: adapters often return a client's
        // raw reply (Redis SET NX gives "OK" or null), and storing that
        // would hand the engine a non-boolean isAcquired().
        this.acquired = Boolean(
          await this.lockAdapter.acquireLock(this.resourceName),
        );
        return this.acquired;
      })();
      this.pendingAcquire = attempt;
      const clear = (): void => {
        if (this.pendingAcquire === attempt) this.pendingAcquire = null;
      };
      attempt.then(clear, clear);
    }
    return this.pendingAcquire;
  }

  /**
   * Overlapping calls share one underlying release, mirroring acquireLock():
   * `acquired` is only cleared after the adapter resolves, so without this a
   * second caller would still see it set and release a second time. An
   * owner-checked adapter refuses that second release (the lock is no longer
   * ours), which reads as a failed release of a held lock and leaves the
   * machine permanently in the lock-ownership-uncertain state.
   */
  async releaseLock(): Promise<boolean> {
    if (this.pendingRelease) {
      return this.pendingRelease;
    }
    // A release issued while an acquire is in flight waits for it, so a
    // lock that is about to be taken is released rather than leaked.
    if (this.pendingAcquire) {
      await this.pendingAcquire.catch(() => false);
      if (this.pendingRelease) {
        return this.pendingRelease;
      }
    }
    if (!this.acquired) {
      return false;
    }
    const attempt = (async () => {
      const result = Boolean(
        await this.lockAdapter.releaseLock(this.resourceName),
      );
      if (result) {
        this.acquired = false;
      }
      return result;
    })();
    this.pendingRelease = attempt;
    const clear = (): void => {
      if (this.pendingRelease === attempt) this.pendingRelease = null;
    };
    attempt.then(clear, clear);
    return attempt;
  }

  /**
   * Whether this instance holds the lock and is not in the middle of
   * releasing it. A lock being released is not available for new work: the
   * engine then calls acquireLock(), which waits for the release to finish.
   */
  isAcquired(): boolean {
    return this.acquired && this.pendingRelease === null;
  }

  async isLocked(): Promise<boolean> {
    return Boolean(await this.lockAdapter.isLocked(this.resourceName));
  }
}
