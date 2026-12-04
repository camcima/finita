import { describe, it, expect } from "vitest";
import { FilterTransitionByEvent, ProcessBuilder } from "../src/index.js";

const transitions = () =>
  new ProcessBuilder("p")
    .addState("a", { initial: true })
    .addState("b")
    .addState("c")
    .addTransition("a", "b") // automatic
    .addTransition("a", "c", { event: "go" })
    .build()
    .getState("a")
    .getTransitions();

describe("FilterTransitionByEvent event name type", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["a number", 1],
  ])("throws a TypeError for %s when filter() is called", (_l, name) => {
    expect(() =>
      FilterTransitionByEvent.filter(transitions(), name as unknown as string),
    ).toThrow(TypeError);
  });

  it("never returns automatic transitions for a string name", () => {
    const result = Array.from(
      FilterTransitionByEvent.filter(transitions(), "go"),
    );
    expect(result).toHaveLength(1);
    expect(result[0]!.getEventName()).toBe("go");
  });
});
