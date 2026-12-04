import { describe, it, expect, afterEach } from "vitest";
import { ProcessBuilder, Statemachine } from "../src/index.js";
import type { MutexInterface } from "../src/index.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** isAcquired() works for the acquire check, then breaks (e.g. client closed). */
const breakingMutex = () => {
  const state = { held: false, broken: false };
  const mutex: MutexInterface = {
    acquireLock: () => (state.held = true),
    releaseLock: () => {
      state.held = false;
      return true;
    },
    isAcquired: () => {
      if (state.broken) throw new Error("client closed");
      return state.held;
    },
    isLocked: () => state.held,
  };
  return { mutex, state };
};

const build = () =>
  new ProcessBuilder("p")
    .addState("a", { initial: true })
    .addState("b")
    .addState("c")
    .addTransition("a", "b", { event: "go" })
    .addTransition("b", "c", { event: "next" })
    .build();

describe("a mutex whose isAcquired() throws during the autorelease", () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (e: unknown) => unhandled.push(e);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const proc = (globalThis as any).process;
  proc.on("unhandledRejection", onUnhandled);
  afterEach(() => {
    unhandled.length = 0;
  });

  it("settles the caller's promise instead of hanging", async () => {
    const { mutex, state } = breakingMutex();
    const releaseErrors: unknown[] = [];
    const sm = new Statemachine({}, build(), {
      mutex,
      onReleaseError: (err) => releaseErrors.push(err),
    });
    sm.attachAfter({ notify: () => void (state.broken = true) });

    const outcome = await Promise.race([
      sm.triggerEvent("go").then(
        () => "resolved",
        (err: Error) => err.message,
      ),
      sleep(200).then(() => "hung"),
    ]);

    expect(outcome).toBe("client closed");
    expect(releaseErrors).toHaveLength(1);
    await sleep(0);
    expect(unhandled).toEqual([]);
  });

  it("keeps draining queued operations and releases whenIdle() waiters", async () => {
    const { mutex, state } = breakingMutex();
    const sm = new Statemachine({}, build(), {
      mutex,
      onReleaseError: () => {},
    });
    sm.attachAfter({ notify: () => void (state.broken = true) });

    const first = sm.triggerEvent("go").catch((e: unknown) => e);
    const second = sm.triggerEvent("next").catch((e: unknown) => e);
    const idle = sm.whenIdle().then(() => "idle");

    const settled = await Promise.race([
      Promise.all([first, second, idle]),
      sleep(200).then(() => "hung"),
    ]);

    expect(settled).not.toBe("hung");
    const [, secondErr, idleResult] = settled as unknown[];
    // The release itself went through, but the mutex is still broken: the
    // queued op fails closed on its isAcquired() check, before running.
    expect((secondErr as Error).message).toBe("client closed");
    expect(idleResult).toBe("idle");
    expect(unhandled).toEqual([]);
  });
});
