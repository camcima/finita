import { describe, it, expect } from "vitest";
import {
  CallbackCondition,
  DuplicateStateError,
  DuplicateTransitionError,
  ProcessBuilder,
} from "../src/index.js";

const caught = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (e) {
    return e as Error;
  }
  throw new Error("expected a throw");
};

describe("DuplicateStateError message", () => {
  it("says the name is already declared, without claiming an identity check", () => {
    const err = caught(() =>
      new ProcessBuilder("p")
        .addState("open", { initial: true })
        .addState("open"),
    );
    expect(err).toBeInstanceOf(DuplicateStateError);
    expect(err.message).toBe(
      'A state named "open" is already declared in this process',
    );
  });
});

describe("DuplicateTransitionError message", () => {
  const base = () =>
    new ProcessBuilder("p").addState("a", { initial: true }).addState("b");

  it("explains that two condition objects with the same name conflict by identity", () => {
    const err = caught(() =>
      base()
        .addTransition("a", "b", {
          event: "go",
          condition: new CallbackCondition("paid", () => true),
        })
        .addTransition("a", "b", {
          event: "go",
          condition: new CallbackCondition("paid", () => true),
        })
        .build(),
    );
    expect(err).toBeInstanceOf(DuplicateTransitionError);
    expect(err.message).toContain(
      'two different condition objects both named "paid"',
    );
    expect(err.message).not.toContain("vs new condition");
  });

  it("names both conditions when they differ", () => {
    const err = caught(() =>
      base()
        .addTransition("a", "b", {
          event: "go",
          condition: new CallbackCondition("paid", () => true),
        })
        .addTransition("a", "b", {
          event: "go",
          condition: new CallbackCondition("shipped", () => true),
        })
        .build(),
    );
    expect(err.message).toContain(
      'existing condition "paid" vs new condition "shipped"',
    );
  });

  it("mentions only the weights when they are the only difference", () => {
    const err = caught(() =>
      base()
        .addTransition("a", "b", { event: "go", weight: 1 })
        .addTransition("a", "b", { event: "go", weight: 2 })
        .build(),
    );
    expect(err.message).toContain("existing weight 1 vs new weight 2");
    expect(err.message).not.toContain("condition");
  });
});
