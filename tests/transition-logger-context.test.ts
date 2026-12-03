import { describe, it, expect, vi } from "vitest";
import {
  CallbackCondition,
  ProcessBuilder,
  Statemachine,
  TransitionLogger,
} from "../src/index.js";
import type { LoggerInterface } from "../src/index.js";

class SecretCondition extends CallbackCondition {
  readonly apiToken = "sk-live-secret";
}

describe("TransitionLogger log context", () => {
  it("logs names and scalars, not live graph objects", async () => {
    const process = new ProcessBuilder("orders")
      .addState("a", { initial: true })
      .addState("b")
      .addTransition("a", "b", {
        event: "go",
        condition: new SecretCondition("approved", () => true),
        weight: 2,
      })
      .build();
    const logger: LoggerInterface = { log: vi.fn() };
    const sm = new Statemachine({}, process);
    sm.attachAfter(new TransitionLogger(logger));

    await sm.triggerEvent("go");

    const [, , context] = (logger.log as ReturnType<typeof vi.fn>).mock
      .calls[0]!;
    expect(context).toEqual({
      fromState: "a",
      toState: "b",
      event: "go",
      condition: "approved",
      weight: 2,
      machineName: "orders",
    });
    // Nothing a serializer could walk into.
    expect(JSON.stringify(context)).not.toContain("sk-live-secret");
  });

  it("uses null for a missing event or condition", async () => {
    const process = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b")
      .addTransition("a", "b")
      .build();
    const logger: LoggerInterface = { log: vi.fn() };
    const sm = new Statemachine({}, process);
    sm.attachAfter(new TransitionLogger(logger));

    await sm.checkTransitions();

    const [, , context] = (logger.log as ReturnType<typeof vi.fn>).mock
      .calls[0]!;
    expect(context).toMatchObject({ event: null, condition: null });
  });
});
