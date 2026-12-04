import { describe, it, expect } from "vitest";
import {
  ChainedOperationDiscardedError,
  FinitaError,
  OnEnterObserver,
  ProcessBuilder,
  QueueLimitExceededError,
  Statemachine,
} from "../src/index.js";
import type { EnqueueContext, TransitionFrame } from "../src/index.js";

/** paid --ship--> shipped; entering shipped chains shipped --onEnter--> notified. */
const build = () =>
  new ProcessBuilder("order")
    .addState("paid", { initial: true })
    .addState("shipped")
    .addState("notified")
    .addTransition("paid", "shipped", { event: "ship" })
    .addTransition("shipped", "notified", { event: "onEnter" })
    .build();

/** Stands in for StatefulStatusChanger whose database write rejects. */
const failingPersistence = (message = "database unavailable") => ({
  async notify(): Promise<void> {
    throw new Error(message);
  },
});

describe("operations chained by a transition whose after-phase failed", () => {
  it.each([
    ["OnEnterObserver attached first", true],
    ["OnEnterObserver attached last", false],
  ])("are discarded and reported (%s)", async (_label, onEnterFirst) => {
    const chainedErrors: Array<{ err: unknown; eventName: string }> = [];
    const sm = new Statemachine({}, build(), {
      onChainedOperationError: (err, info) =>
        chainedErrors.push({ err, eventName: info.eventName }),
    });
    const onEnter = new OnEnterObserver();
    const persistence = failingPersistence();
    if (onEnterFirst) {
      sm.attachAfter(onEnter);
      sm.attachAfter(persistence);
    } else {
      sm.attachAfter(persistence);
      sm.attachAfter(onEnter);
    }

    await expect(sm.triggerEvent("ship")).rejects.toThrow(
      "database unavailable",
    );
    await sm.whenIdle();

    // The failed transition stays committed, but the chain stops there.
    expect(sm.getCurrentState().getName()).toBe("shipped");
    expect(chainedErrors).toHaveLength(1);
    const { err, eventName } = chainedErrors[0]!;
    expect(eventName).toBe("onEnter");
    expect(err).toBeInstanceOf(ChainedOperationDiscardedError);
    expect(err).toBeInstanceOf(FinitaError);
    const discarded = err as ChainedOperationDiscardedError;
    expect(discarded.code).toBe("chainedOperationDiscarded");
    expect(discarded.eventName).toBe("onEnter");
    expect((discarded.cause as Error).message).toBe("database unavailable");
  });

  it("reports an AggregateError cause when several after-observers fail", async () => {
    const chainedErrors: unknown[] = [];
    const sm = new Statemachine({}, build(), {
      onChainedOperationError: (err) => chainedErrors.push(err),
    });
    sm.attachAfter(new OnEnterObserver());
    sm.attachAfter(failingPersistence("first"));
    sm.attachAfter(failingPersistence("second"));

    await expect(sm.triggerEvent("ship")).rejects.toBeInstanceOf(
      AggregateError,
    );
    await sm.whenIdle();

    const discarded = chainedErrors[0] as ChainedOperationDiscardedError;
    expect(discarded.cause).toBeInstanceOf(AggregateError);
  });

  it("still run when every after-observer succeeds", async () => {
    const sm = new Statemachine({}, build());
    sm.attachAfter(new OnEnterObserver());
    sm.attachAfter({ notify: () => undefined });

    await sm.triggerEvent("ship");
    await sm.whenIdle();

    expect(sm.getCurrentState().getName()).toBe("notified");
  });

  it("are enqueued in the order the observers asked", async () => {
    const p = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b")
      .addTransition("a", "b", { event: "go" })
      .addTransition("b", "b", { event: "first" })
      .addTransition("b", "b", { event: "second" })
      .build();
    const ran: string[] = [];
    for (const name of ["first", "second"]) {
      p.getState("b")
        .getEvent(name)
        .attach({ update: () => void ran.push(name) });
    }
    const sm = new Statemachine({}, p);
    sm.attachAfter({
      notify(_f: TransitionFrame, ctx: EnqueueContext) {
        ctx.enqueue("first");
        ctx.enqueue("second");
      },
    });
    await sm.triggerEvent("go");
    await sm.whenIdle();
    expect(ran).toEqual(["first", "second"]);
  });

  it("keeps maxQueueLength back-pressure while the ops are held", async () => {
    const sm = new Statemachine({}, build(), { maxQueueLength: 1 });
    sm.attachAfter({
      notify(_f: TransitionFrame, ctx: EnqueueContext) {
        ctx.enqueue("onEnter");
        ctx.enqueue("onEnter"); // the second would exceed the limit
      },
    });
    await expect(sm.triggerEvent("ship")).rejects.toBeInstanceOf(
      QueueLimitExceededError,
    );
  });

  it("does not hold an enqueue made after the after-phase finished", async () => {
    const sm = new Statemachine({}, build());
    let ctxRef: EnqueueContext | null = null;
    sm.attachAfter({
      notify(_f: TransitionFrame, ctx: EnqueueContext) {
        ctxRef = ctx;
      },
    });
    sm.attachAfter(failingPersistence());
    await sm.triggerEvent("ship").catch(() => undefined);

    // A late enqueue (for example from a timer) is queued immediately.
    ctxRef!.enqueue("onEnter");
    await sm.whenIdle();
    expect(sm.getCurrentState().getName()).toBe("notified");
  });
});
