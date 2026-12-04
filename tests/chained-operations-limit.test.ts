import { describe, it, expect } from "vitest";
import {
  ChainedOperationsExceededError,
  FinitaError,
  OnEnterObserver,
  ProcessBuilder,
  Statemachine,
} from "../src/index.js";
import type { EnqueueContext, TransitionFrame } from "../src/index.js";

const flipFlop = () =>
  new ProcessBuilder("p")
    .addState("a", { initial: true })
    .addState("b")
    .addTransition("a", "b", { event: "flip" })
    .addTransition("b", "a", { event: "flip" })
    .build();

/** After-observer that enqueues `fanOut` flips per committed transition. */
const fanOutObserver = (fanOut: number, counter: { n: number }) => ({
  notify(_frame: TransitionFrame, ctx: EnqueueContext) {
    counter.n++;
    for (let i = 0; i < fanOut; i++) ctx.enqueue("flip");
  },
});

describe("maxChainedOperations", () => {
  it("bounds an observer that enqueues more than one event per transition", async () => {
    const errors: unknown[] = [];
    const sm = new Statemachine({}, flipFlop(), {
      maxChainedOperations: 50,
      onChainedOperationError: (err) => errors.push(err),
    });
    const counter = { n: 0 };
    sm.attachAfter(fanOutObserver(2, counter));

    await sm.triggerEvent("flip").catch(() => undefined);
    await sm.whenIdle();

    // The caller's transition plus at most 50 chained ones.
    expect(counter.n).toBeLessThanOrEqual(51);
    expect(counter.n).toBeGreaterThan(40);
    const err = errors.find(
      (e) => e instanceof ChainedOperationsExceededError,
    ) as ChainedOperationsExceededError | undefined;
    expect(err).toBeInstanceOf(FinitaError);
    expect(err?.code).toBe("chainedOperationsExceeded");
    expect(err?.operationLimit).toBe(50);
    expect(err?.eventName).toBe("flip");
  });

  it("defaults to 1000", async () => {
    const sm = new Statemachine({}, flipFlop(), {
      onChainedOperationError: () => {},
    });
    const counter = { n: 0 };
    sm.attachAfter(fanOutObserver(2, counter));

    await sm.triggerEvent("flip").catch(() => undefined);
    await sm.whenIdle();

    expect(counter.n).toBeLessThanOrEqual(1001);
    expect(counter.n).toBeGreaterThan(900);
  });

  it("rejects the enqueuing operation, like maxQueueLength", async () => {
    // The caller's own observer exceeds the budget on its second enqueue:
    // the caller's promise rejects even though its transition committed,
    // and the op that did fit the budget is discarded with the failed
    // after-phase instead of running.
    const sm = new Statemachine({}, flipFlop(), {
      maxChainedOperations: 1,
      onChainedOperationError: () => {},
    });
    let transitions = 0;
    sm.attachAfter({
      notify(_f: TransitionFrame, ctx: EnqueueContext) {
        transitions++;
        ctx.enqueue("flip");
        ctx.enqueue("flip");
      },
    });
    await expect(sm.triggerEvent("flip")).rejects.toBeInstanceOf(
      ChainedOperationsExceededError,
    );
    await sm.whenIdle();
    expect(transitions).toBe(1);
    expect(sm.getCurrentState().getName()).toBe("b");
  });

  it("gives every caller-started operation its own budget", async () => {
    const sm = new Statemachine({}, flipFlop(), { maxChainedOperations: 1 });
    let enqueued = 0;
    sm.attachAfter({
      notify(_f: TransitionFrame, ctx: EnqueueContext) {
        if (enqueued++ % 2 === 0) ctx.enqueue("flip"); // root enqueues one
      },
    });
    for (let i = 0; i < 5; i++) {
      await sm.triggerEvent("flip");
      await sm.whenIdle();
    }
    expect(sm.getCurrentState().getName()).toBe("a");
  });

  it("does not trip on a long single-link chain within maxChainDepth", async () => {
    // A linear chain of 20 onEnter hops stays within both limits.
    const builder = new ProcessBuilder("chain").addState("s0", {
      initial: true,
    });
    for (let i = 1; i <= 20; i++) builder.addState(`s${i}`);
    builder.addTransition("s0", "s1", { event: "go" });
    for (let i = 1; i < 20; i++) {
      builder.addTransition(`s${i}`, `s${i + 1}`, { event: "onEnter" });
    }
    const sm = new Statemachine({}, builder.build(), {
      maxChainedOperations: 25,
    });
    sm.attachAfter(new OnEnterObserver());
    await sm.triggerEvent("go");
    await sm.whenIdle();
    expect(sm.getCurrentState().getName()).toBe("s20");
  });

  it.each([0, -1, 1.5, NaN, Infinity])(
    "rejects maxChainedOperations %s at construction",
    (value) => {
      expect(
        () => new Statemachine({}, flipFlop(), { maxChainedOperations: value }),
      ).toThrow(RangeError);
    },
  );
});
