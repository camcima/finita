import { describe, it, expect } from "vitest";
import {
  GraphValidationError,
  ProcessBuilder,
  Tautology,
} from "../src/index.js";

/**
 * Transition identity was once built by joining (from, event, to) with NUL,
 * so names containing NUL could make distinct tuples share a key. The key is
 * now a JSON tuple, and names may no longer contain NUL (or any other
 * control character) at all — the builder rejects them.
 */
describe("transition identity", () => {
  it("rejects the NUL characters that once made delimiter-joined keys collide", () => {
    expect(() =>
      new ProcessBuilder("p").addState("a", { initial: true }).addState("a\0x"),
    ).toThrow(GraphValidationError);
    expect(() =>
      new ProcessBuilder("p")
        .addState("a", { initial: true })
        .addState("z")
        .addTransition("a", "z", { event: "x\0y" }),
    ).toThrow(GraphValidationError);
  });

  it("keeps transitions that differ only in where a name boundary falls", () => {
    // "a|x" + "y" vs "a" + "x|y": distinct tuples that a naive "|" join
    // would merge.
    const process = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("a|x")
      .addState("z")
      .addTransition("a", "z", { event: "x|y" })
      .addTransition("a|x", "z", { event: "y" })
      .build();
    expect(Array.from(process.getState("a").getTransitions())).toHaveLength(1);
    expect(Array.from(process.getState("a|x").getTransitions())).toHaveLength(
      1,
    );
  });

  it("still deduplicates a genuinely identical re-declaration", () => {
    const condition = new Tautology();
    const process = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("z")
      .addTransition("a", "z", { event: "go", condition })
      .addTransition("a", "z", { event: "go", condition })
      .build();
    expect(Array.from(process.getState("a").getTransitions())).toHaveLength(1);
  });
});
