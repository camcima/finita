import { describe, it, expect } from "vitest";
import {
  CallbackCondition,
  CallbackObserver,
  ProcessBuilder,
  Statemachine,
} from "../src/index.js";

/**
 * Pins the documented error contract for event observers (commands attached
 * with event.attach()): they run in attach order before any guard, the first
 * one to throw stops the rest and rejects the operation, nothing is rolled
 * back, and a retry runs every command again.
 */
describe("event observer error contract", () => {
  const setup = () => {
    const ran: string[] = [];
    let guardEvaluated = false;
    let failSecond = true;
    const process = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b")
      .addTransition("a", "b", {
        event: "go",
        condition: new CallbackCondition("guard", () => {
          guardEvaluated = true;
          return true;
        }),
      })
      .build();
    const event = process.getState("a").getEvent("go");
    event.attach(new CallbackObserver(() => void ran.push("first")));
    event.attach(
      new CallbackObserver(() => {
        ran.push("second");
        if (failSecond) throw new Error("second failed");
      }),
    );
    event.attach(new CallbackObserver(() => void ran.push("third")));
    const sm = new Statemachine({}, process);
    return {
      sm,
      ran,
      guardEvaluated: () => guardEvaluated,
      heal: () => (failSecond = false),
    };
  };

  it("stops at the first throw and rejects before any guard runs", async () => {
    const { sm, ran, guardEvaluated } = setup();

    await expect(sm.triggerEvent("go")).rejects.toThrow("second failed");

    expect(ran).toEqual(["first", "second"]);
    expect(guardEvaluated()).toBe(false);
    expect(sm.getCurrentState().getName()).toBe("a");
  });

  it("runs every command again on retry (earlier side effects repeat)", async () => {
    const { sm, ran, heal } = setup();
    await sm.triggerEvent("go").catch(() => undefined);
    heal();

    await sm.triggerEvent("go");

    expect(ran).toEqual(["first", "second", "first", "second", "third"]);
    expect(sm.getCurrentState().getName()).toBe("b");
  });
});
