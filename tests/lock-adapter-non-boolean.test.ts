import { describe, it, expect } from "vitest";
import {
  LockAdapterMutex,
  LockOwnershipUncertainError,
  ProcessBuilder,
  Statemachine,
} from "../src/index.js";
import type { LockAdapterInterface, MutexInterface } from "../src/index.js";

/**
 * A Redis-style adapter that returns the client's raw replies: SET NX gives
 * "OK" or null, DEL gives 1 or 0. TypeScript would reject this for a typed
 * client, but `any`-typed clients compile cleanly.
 */
const redisStyleAdapter = () => {
  const svc = { owner: null as string | null };
  const adapter = {
    async acquireLock() {
      if (svc.owner !== null) return null;
      svc.owner = "me";
      return "OK";
    },
    async releaseLock() {
      const ok = svc.owner === "me";
      if (ok) svc.owner = null;
      return ok ? 1 : 0;
    },
    async isLocked() {
      return svc.owner !== null ? 1 : 0;
    },
  } as unknown as LockAdapterInterface;
  return { adapter, svc };
};

const build = () =>
  new ProcessBuilder("p")
    .addState("a", { initial: true })
    .addState("b")
    .addState("c")
    .addTransition("a", "b", { event: "go" })
    .addTransition("b", "c", { event: "next" })
    .build();

describe("LockAdapterMutex with an adapter returning non-boolean values", () => {
  it("normalizes the adapter's replies to booleans", async () => {
    const { adapter } = redisStyleAdapter();
    const mutex = new LockAdapterMutex(adapter, "r");
    expect(await mutex.acquireLock()).toBe(true);
    expect(mutex.isAcquired()).toBe(true);
    expect(await mutex.isLocked()).toBe(true);
    expect(await mutex.releaseLock()).toBe(true);
    expect(mutex.isAcquired()).toBe(false);
    expect(await mutex.isLocked()).toBe(false);
  });

  it("reports a null acquire reply as not acquired", async () => {
    const { adapter, svc } = redisStyleAdapter();
    svc.owner = "someone-else";
    const mutex = new LockAdapterMutex(adapter, "r");
    expect(await mutex.acquireLock()).toBe(false);
    expect(mutex.isAcquired()).toBe(false);
  });

  it("keeps the machine working and releases the lock after each operation", async () => {
    const { adapter, svc } = redisStyleAdapter();
    const sm = new Statemachine({}, build(), {
      mutex: new LockAdapterMutex(adapter, "r"),
    });
    await sm.triggerEvent("go");
    expect(svc.owner).toBeNull();
    await sm.triggerEvent("next");
    expect(sm.getCurrentState().getName()).toBe("c");
    expect(svc.owner).toBeNull();
  });
});

describe("autorelease when the mutex's isAcquired() check throws", () => {
  it("still attempts the release, so the lock is not orphaned", async () => {
    let held = false;
    let broken = false;
    let releases = 0;
    const mutex: MutexInterface = {
      acquireLock: () => (held = true),
      releaseLock: () => {
        releases++;
        held = false;
        return true;
      },
      isAcquired: () => {
        if (broken) throw new Error("client closed");
        return held;
      },
      isLocked: () => held,
    };
    const sm = new Statemachine({}, build(), {
      mutex,
      onReleaseError: () => {},
    });
    sm.attachAfter({ notify: () => void (broken = true) });

    await expect(sm.triggerEvent("go")).rejects.toThrow("client closed");

    expect(releases).toBe(1);
    expect(held).toBe(false);
  });

  it("does not latch ownership uncertainty when that release succeeds", async () => {
    let held = false;
    let breakOnce = false;
    const mutex: MutexInterface = {
      acquireLock: () => (held = true),
      releaseLock: () => !(held = false),
      isAcquired: () => {
        if (breakOnce) {
          breakOnce = false;
          throw new Error("transient");
        }
        return held;
      },
      isLocked: () => held,
    };
    const sm = new Statemachine({}, build(), {
      mutex,
      onReleaseError: () => {},
    });
    const flip = { notify: () => void (breakOnce = true) };
    sm.attachAfter(flip);
    await sm.triggerEvent("go").catch(() => undefined);
    sm.detachAfter(flip);

    // The release went through, so the next operation is not blocked.
    await expect(sm.triggerEvent("next")).resolves.toBeUndefined();
    expect(sm.getCurrentState().getName()).toBe("c");
  });

  it("still blocks later operations when the release itself fails", async () => {
    let held = false;
    let broken = false;
    const mutex: MutexInterface = {
      acquireLock: () => (held = true),
      releaseLock: () => {
        if (broken) throw new Error("connection reset");
        held = false;
        return true;
      },
      isAcquired: () => {
        if (broken) throw new Error("client closed");
        return held;
      },
      isLocked: () => held,
    };
    const sm = new Statemachine({}, build(), {
      mutex,
      onReleaseError: () => {},
    });
    sm.attachAfter({ notify: () => void (broken = true) });
    await sm.triggerEvent("go").catch(() => undefined);
    await expect(sm.triggerEvent("next")).rejects.toBeInstanceOf(
      LockOwnershipUncertainError,
    );
  });
});
