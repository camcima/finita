import { describe, it, expect } from "vitest";
import { ProcessBuilder, Statemachine } from "../src/index.js";

const build = () =>
  new ProcessBuilder("p")
    .addState("a", { initial: true })
    .addState("b")
    .addTransition("a", "b") // automatic, guarded by nothing
    .addTransition("a", "a", { event: "stay" })
    .build();

describe("triggerEvent() event name type", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["a number", 42],
    ["an object", { name: "stay" }],
  ])(
    "rejects %s instead of running as checkTransitions()",
    async (_l, name) => {
      const sm = new Statemachine({}, build());
      await expect(
        sm.triggerEvent(name as unknown as string),
      ).rejects.toBeInstanceOf(TypeError);
      // No automatic transition ran.
      expect(sm.getCurrentState().getName()).toBe("a");
    },
  );

  it("still accepts a string", async () => {
    const sm = new Statemachine({}, build());
    await sm.triggerEvent("stay");
    expect(sm.getCurrentState().getName()).toBe("b");
  });
});
