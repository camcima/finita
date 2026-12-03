import { describe, it, expect } from "vitest";
import { ProcessBuilder, GraphValidationError } from "../src/index.js";

describe("ProcessBuilder.addState name validation", () => {
  it("rejects an empty state name with code invalidStateName", () => {
    const b = new ProcessBuilder("p");
    expect(() => b.addState("")).toThrow(GraphValidationError);
    try {
      b.addState("");
    } catch (err) {
      expect((err as GraphValidationError).code).toBe("invalidStateName");
    }
  });

  it("rejects a whitespace-padded state name", () => {
    const b = new ProcessBuilder("p");
    expect(() => b.addState(" pending ")).toThrow(GraphValidationError);
  });

  it("rejects a whitespace-padded condition name (unified rule)", () => {
    const cond = {
      getName: () => " cond ",
      checkCondition: () => true,
    };
    const b = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b");
    expect(() =>
      b.addTransition("a", "b", { event: "go", condition: cond }),
    ).toThrow(GraphValidationError);
    try {
      b.addTransition("a", "b", { event: "go", condition: cond });
    } catch (err) {
      expect((err as GraphValidationError).code).toBe("invalidConditionName");
    }
  });

  it("accepts clean names", () => {
    expect(() =>
      new ProcessBuilder("p").addState("pending", { initial: true }),
    ).not.toThrow();
  });
});

describe("ProcessBuilder rejects control characters in names", () => {
  const bad = [
    ["a newline", "a\nb"],
    ["a carriage return", "a\rb"],
    ["a tab", "a\tb"],
    ["NUL", "a\u0000b"],
    ["DEL", "a\u007fb"],
    ["NEL (U+0085)", "a\u0085b"],
    ["a line separator (U+2028)", "a\u2028b"],
    ["a paragraph separator (U+2029)", "a\u2029b"],
  ] as const;

  const codeOf = (fn: () => unknown): string | undefined => {
    try {
      fn();
    } catch (err) {
      expect(err).toBeInstanceOf(GraphValidationError);
      return (err as GraphValidationError).code;
    }
    return undefined;
  };

  it.each(bad)("rejects %s in a state name", (_label, name) => {
    expect(codeOf(() => new ProcessBuilder("p").addState(name))).toBe(
      "invalidStateName",
    );
  });

  it.each(bad)("rejects %s in an event name", (_label, name) => {
    const b = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b");
    expect(codeOf(() => b.addTransition("a", "b", { event: name }))).toBe(
      "invalidEventName",
    );
  });

  it.each(bad)("rejects %s in a condition name", (_label, name) => {
    const cond = { getName: () => name, checkCondition: () => true };
    const b = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b");
    expect(
      codeOf(() => b.addTransition("a", "b", { event: "go", condition: cond })),
    ).toBe("invalidConditionName");
  });

  it("names the offending character in the message", () => {
    expect(() => new ProcessBuilder("p").addState("a\nb")).toThrow(
      /control character or line break/,
    );
  });

  it("still accepts interior spaces, punctuation and non-ASCII letters", () => {
    expect(() =>
      new ProcessBuilder("p")
        .addState("awaiting payment", { initial: true })
        .addState("pagamento-confirmado ✓")
        .addState("審査中")
        .addTransition("awaiting payment", "審査中", { event: "submit: v2" })
        .build(),
    ).not.toThrow();
  });
});
