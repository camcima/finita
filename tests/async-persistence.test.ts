import { describe, it, expect } from "vitest";
import {
  ProcessBuilder,
  Statemachine,
  StatefulStatusChanger,
} from "../src/index.js";
import type { MutexInterface, StatefulInterface } from "../src/index.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const build = () =>
  new ProcessBuilder("p")
    .addState("a", { initial: true })
    .addState("b")
    .addTransition("a", "b", { event: "go" })
    .build();

class DbSubject implements StatefulInterface {
  current = "a";
  persisted = "a";
  lockHeldDuringWrite: boolean | null = null;
  constructor(private readonly mutex?: MutexInterface) {}
  getCurrentStateName(): string {
    return this.current;
  }
  async setCurrentStateName(name: string): Promise<void> {
    this.current = name;
    await sleep(10); // database round-trip
    this.lockHeldDuringWrite = this.mutex?.isAcquired() ?? null;
    this.persisted = name;
  }
}

describe("StatefulStatusChanger with an async setCurrentStateName", () => {
  it("awaits the write before triggerEvent resolves", async () => {
    const subject = new DbSubject();
    const sm = new Statemachine(subject, build());
    sm.attachAfter(new StatefulStatusChanger());

    await sm.triggerEvent("go");

    expect(subject.persisted).toBe("b");
  });

  it("completes the write while the lock is still held", async () => {
    let held = false;
    const mutex: MutexInterface = {
      acquireLock: () => (held = true),
      releaseLock: () => !(held = false),
      isAcquired: () => held,
      isLocked: () => held,
    };
    const subject = new DbSubject(mutex);
    const sm = new Statemachine(subject, build(), { mutex });
    sm.attachAfter(new StatefulStatusChanger());

    await sm.triggerEvent("go");

    expect(subject.lockHeldDuringWrite).toBe(true);
    expect(held).toBe(false);
  });

  it("rejects the caller when the write fails (transition stays committed)", async () => {
    const subject: StatefulInterface = {
      getCurrentStateName: () => "a",
      setCurrentStateName: async () => {
        await sleep(1);
        throw new Error("db down");
      },
    };
    const sm = new Statemachine(subject, build());
    sm.attachAfter(new StatefulStatusChanger());

    await expect(sm.triggerEvent("go")).rejects.toThrow("db down");
    expect(sm.getCurrentState().getName()).toBe("b");
  });

  it("returns undefined (no promise) for a synchronous setter", () => {
    const subject = {
      state: "a",
      getCurrentStateName() {
        return this.state;
      },
      setCurrentStateName(n: string) {
        this.state = n;
      },
    };
    const changer = new StatefulStatusChanger();
    const p = build();
    const result = changer.notify({
      subject,
      fromState: p.getState("a"),
      toState: p.getState("b"),
      transition: [...p.getState("a").getTransitions()][0],
      event: null,
      condition: null,
      context: new Map(),
      timestamp: 0,
      machineName: "p",
    });
    expect(result).toBeUndefined();
    expect(subject.state).toBe("b");
  });
});
