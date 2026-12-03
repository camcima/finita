import { describe, it, expect } from "vitest";
import { ProcessBuilder, Statemachine } from "../src/index.js";
import type { MutexInterface } from "../src/index.js";

const build = () =>
  new ProcessBuilder("p")
    .addState("a", { initial: true })
    .addState("b")
    .addTransition("a", "b", { event: "go" })
    .build();

/** A plain-JS mutex whose isAcquired() is (wrongly) async. */
const asyncIsAcquiredMutex = () => {
  const calls = { acquire: 0 };
  const mutex = {
    acquireLock: () => {
      calls.acquire++;
      return true;
    },
    releaseLock: () => true,
    isAcquired: async () => false,
    isLocked: () => false,
  } as unknown as MutexInterface;
  return { mutex, calls };
};

describe("MutexInterface.isAcquired() must return a boolean", () => {
  it("rejects the operation instead of silently skipping the lock", async () => {
    const { mutex, calls } = asyncIsAcquiredMutex();
    const sm = new Statemachine({}, build(), { mutex });

    await expect(sm.triggerEvent("go")).rejects.toThrow(
      /isAcquired\(\) must return a boolean/,
    );
    // Fails closed: no transition ran without the lock.
    expect(sm.getCurrentState().getName()).toBe("a");
    expect(calls.acquire).toBe(0);
  });

  it("isLockAcquired() throws rather than returning a truthy promise", () => {
    const { mutex } = asyncIsAcquiredMutex();
    const sm = new Statemachine({}, build(), { mutex });
    expect(() => sm.isLockAcquired()).toThrow(TypeError);
  });

  it("accepts a correct synchronous boolean", async () => {
    let held = false;
    const mutex: MutexInterface = {
      acquireLock: () => (held = true),
      releaseLock: () => !(held = false),
      isAcquired: () => held,
      isLocked: () => held,
    };
    const sm = new Statemachine({}, build(), { mutex });
    await sm.triggerEvent("go");
    expect(sm.getCurrentState().getName()).toBe("b");
    expect(sm.isLockAcquired()).toBe(false);
  });
});
