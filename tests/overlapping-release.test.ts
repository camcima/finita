import { describe, it, expect } from "vitest";
import {
  ProcessBuilder,
  Statemachine,
  LockAdapterMutex,
  LockOwnershipUncertainError,
} from "../src/index.js";
import type { LockAdapterInterface, MutexInterface } from "../src/index.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Owner-checked adapter: releasing a lock it no longer owns returns false. */
const ownerAdapter = (): LockAdapterInterface & {
  owner: string | null;
  releases: number;
} => ({
  owner: null,
  releases: 0,
  async acquireLock() {
    if (this.owner !== null) return false;
    this.owner = "me";
    return true;
  },
  async releaseLock() {
    this.releases++;
    await sleep(5);
    const released = this.owner === "me";
    if (released) this.owner = null;
    return released;
  },
  async isLocked() {
    return this.owner !== null;
  },
});

const build = () =>
  new ProcessBuilder("p")
    .addState("a", { initial: true })
    .addState("b")
    .addTransition("a", "b", { event: "go" })
    .build();

describe("overlapping lock releases", () => {
  it("LockAdapterMutex shares one adapter call between overlapping releases", async () => {
    const adapter = ownerAdapter();
    const mutex = new LockAdapterMutex(adapter, "r");
    await mutex.acquireLock();

    const results = await Promise.all([
      mutex.releaseLock(),
      mutex.releaseLock(),
    ]);

    expect(results).toEqual([true, true]);
    expect(adapter.releases).toBe(1);
    expect(adapter.owner).toBeNull();
    expect(mutex.isAcquired()).toBe(false);
  });

  it("LockAdapterMutex can release again after the shared attempt settles", async () => {
    const adapter = ownerAdapter();
    const mutex = new LockAdapterMutex(adapter, "r");
    await mutex.acquireLock();
    await mutex.releaseLock();
    await mutex.acquireLock();
    expect(await mutex.releaseLock()).toBe(true);
    expect(adapter.releases).toBe(2);
  });

  it("overlapping Statemachine.releaseLock() calls do not leave ownership uncertain", async () => {
    const adapter = ownerAdapter();
    const releaseErrors: unknown[] = [];
    const sm = new Statemachine({}, build(), {
      mutex: new LockAdapterMutex(adapter, "r"),
      onReleaseError: (err) => releaseErrors.push(err),
    });
    await sm.acquireLock();

    await Promise.all([sm.releaseLock(), sm.releaseLock()]);

    expect(adapter.owner).toBeNull();
    expect(releaseErrors).toEqual([]);
    await sm.triggerEvent("go");
    expect(sm.getCurrentState().getName()).toBe("b");
  });

  it("coalesces overlapping releases for a custom (non-coalescing) mutex too", async () => {
    // A mutex shaped like LockAdapterMutex before the fix: no in-flight guard.
    const adapter = ownerAdapter();
    let acquired = false;
    const mutex: MutexInterface = {
      async acquireLock() {
        acquired = await adapter.acquireLock("r");
        return acquired;
      },
      async releaseLock() {
        if (!acquired) return false;
        const ok = await adapter.releaseLock("r");
        if (ok) acquired = false;
        return ok;
      },
      isAcquired: () => acquired,
      isLocked: () => adapter.isLocked("r"),
    };
    const sm = new Statemachine({}, build(), {
      mutex,
      onReleaseError: () => {},
    });
    await sm.acquireLock();

    await Promise.all([sm.releaseLock(), sm.releaseLock()]);

    expect(adapter.releases).toBe(1);
    await expect(sm.triggerEvent("go")).resolves.toBeUndefined();
  });

  it("a manual release racing an operation's autorelease shares its outcome", async () => {
    const adapter = ownerAdapter();
    const sm = new Statemachine({}, build(), {
      mutex: new LockAdapterMutex(adapter, "r"),
      onReleaseError: () => {},
    });
    const manual: Promise<void>[] = [];
    sm.attachAfter({
      notify() {
        // Fires while the operation holds the lock; the autorelease follows.
        manual.push(sleep(0).then(() => sm.releaseLock()));
      },
    });
    await sm.triggerEvent("go");
    await Promise.all(manual);
    expect(adapter.owner).toBeNull();
    // No uncertainty: the next operation is not rejected.
    await expect(sm.checkTransitions()).resolves.toBeUndefined();
  });

  it("still blocks later operations after a genuine release failure", async () => {
    const adapter = ownerAdapter();
    const sm = new Statemachine({}, build(), {
      mutex: new LockAdapterMutex(adapter, "r"),
      onReleaseError: () => {},
    });
    await sm.acquireLock();
    adapter.owner = "someone-else"; // our release will be refused
    await sm.releaseLock();
    await expect(sm.triggerEvent("go")).rejects.toBeInstanceOf(
      LockOwnershipUncertainError,
    );
  });
});
