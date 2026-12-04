import { describe, it, expect } from "vitest";
import { GraphValidationError, ProcessBuilder } from "../src/index.js";

const caught = (fn: () => unknown): GraphValidationError => {
  try {
    fn();
  } catch (e) {
    return e as GraphValidationError;
  }
  throw new Error("expected a throw");
};

describe("GraphValidationError.details", () => {
  it("freezes array values, not just the top-level bag", () => {
    const err = caught(() =>
      new ProcessBuilder("p")
        .addState("a", { initial: true })
        .addState("b", { initial: true })
        .build(),
    );
    expect(err.code).toBe("multipleInitialStates");
    const states = err.details.initialStates as string[];
    expect(Object.isFrozen(err.details)).toBe(true);
    expect(Object.isFrozen(states)).toBe(true);
    expect(() => states.push("x")).toThrow(TypeError);
    expect(states).toEqual(["a", "b"]);
  });

  it("copies arrays, so the caller's array is not frozen", () => {
    const list = ["x"];
    const err = new GraphValidationError("orphanState", "msg", {
      orphanStates: list,
    });
    list.push("y");
    expect(err.details.orphanStates).toEqual(["x"]);
    expect(Object.isFrozen(list)).toBe(false);
  });
});
