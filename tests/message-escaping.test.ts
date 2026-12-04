import { describe, it, expect, vi } from "vitest";
import {
  AmbiguousTransitionError,
  CallbackCondition,
  DuplicateProcessError,
  GraphBuilder,
  InvalidSubjectError,
  MissingStateError,
  ProcessBuilder,
  ProcessNotFoundError,
  QueueLimitExceededError,
  ReentrancyError,
  Statemachine,
  StateEventNotFoundError,
  StateNotFoundError,
  Timeout,
  TransitionLogger,
  WrongEventForStateError,
} from "../src/index.js";
import type { LoggerInterface, StateInterface } from "../src/index.js";
import { formatName, nameOrString, safeString } from "../src/util/index.js";

const ch = (code: number) => String.fromCharCode(code);
const LF = ch(0x0a);
const CR = ch(0x0d);
const NUL = ch(0x00);
const DEL = ch(0x7f);
const NEL = ch(0x85);
const LS = ch(0x2028);
const PS = ch(0x2029);

/** Matches any character that can break or forge a log line. */
const UNSAFE = new RegExp(
  `[${ch(0)}-${ch(0x1f)}${ch(0x7f)}-${ch(0x9f)}${LS}${PS}]`,
);
const forged = `x${LF}FORGED`;

describe("formatName", () => {
  it("renders ordinary names exactly as before", () => {
    expect(formatName("draft")).toBe('"draft"');
    expect(formatName("in progress: v2")).toBe('"in progress: v2"');
  });

  it.each([
    ["LF", LF],
    ["CR", CR],
    ["NUL", NUL],
    ["DEL", DEL],
    ["NEL", NEL],
    ["U+2028", LS],
    ["U+2029", PS],
  ])("escapes %s", (_label, c) => {
    const out = formatName(`a${c}b`);
    expect(out).not.toMatch(UNSAFE);
    expect(out.startsWith('"a\\')).toBe(true);
  });

  it("never throws", () => {
    expect(formatName(Object.create(null))).toBe('"[unprintable]"');
  });
});

describe("safeString / nameOrString", () => {
  it("renders a function by name, never by its source", () => {
    function secretImpl(): string {
      return "token-123";
    }
    expect(safeString(secretImpl)).toBe("secretImpl");
    expect(nameOrString({ getName: () => secretImpl })).toBe("secretImpl");
  });

  it("falls back for a function whose name is not a string", () => {
    const fn = () => undefined;
    Object.defineProperty(fn, "name", { value: 42 });
    expect(safeString(fn)).toBe("[anonymous function]");
  });

  it("returns [unprintable] when getName() throws", () => {
    const odd = {
      getName() {
        throw new Error("boom");
      },
    };
    expect(nameOrString(odd)).toBe("[unprintable]");
  });
});

describe("error messages escape names that arrive at runtime", () => {
  it.each([
    ["WrongEventForStateError", () => new WrongEventForStateError("a", forged)],
    ["StateEventNotFoundError", () => new StateEventNotFoundError("a", forged)],
    ["StateNotFoundError", () => new StateNotFoundError(forged, ["a", forged])],
    ["ProcessNotFoundError", () => new ProcessNotFoundError(forged, [forged])],
    ["DuplicateProcessError", () => new DuplicateProcessError(forged)],
    ["QueueLimitExceededError", () => new QueueLimitExceededError(1, forged)],
    ["MissingStateError", () => new MissingStateError(forged)],
    [
      "AmbiguousTransitionError",
      () =>
        new AmbiguousTransitionError(2, [
          {
            targetStateName: "b",
            eventName: forged,
            conditionName: forged,
            weight: 1,
          },
        ]),
    ],
  ])("%s", (_label, make) => {
    const err = make();
    expect(err.message).not.toMatch(UNSAFE);
    expect(err.message).toContain("FORGED");
  });

  it("ReentrancyError from a re-entrant triggerEvent", async () => {
    const p = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b")
      .addTransition("a", "b", { event: "go" })
      .build();
    const sm = new Statemachine({}, p);
    let caught: unknown;
    sm.attachAfter({
      notify() {
        sm.triggerEvent(forged).catch((e: unknown) => (caught = e));
      },
    });
    await sm.triggerEvent("go");
    expect(caught).toBeInstanceOf(ReentrancyError);
    expect((caught as Error).message).not.toMatch(UNSAFE);
  });

  it("ProcessBuilder messages for undeclared endpoints", () => {
    let caught: unknown;
    try {
      new ProcessBuilder("p")
        .addState("a", { initial: true })
        .addTransition("a", forged, { event: "go" })
        .build();
    } catch (e) {
      caught = e;
    }
    expect((caught as Error).message).toContain("FORGED");
    expect((caught as Error).message).not.toMatch(UNSAFE);
  });

  it("TransitionLogger messages, for a condition whose name changes after build", async () => {
    let name = "approved";
    const cond = new CallbackCondition("approved", () => true);
    cond.getName = () => name;
    const p = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b")
      .addTransition("a", "b", { event: "go", condition: cond })
      .build();
    name = forged;
    const logger: LoggerInterface = { log: vi.fn() };
    const sm = new Statemachine({}, p);
    sm.attachAfter(new TransitionLogger(logger));
    await sm.triggerEvent("go");
    const [, message] = (logger.log as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(message).toContain("FORGED");
    expect(message).not.toMatch(UNSAFE);
  });
});

describe("DOT output", () => {
  it("renders multi-part edge labels with DOT's \\n escape, never a raw newline", () => {
    const p = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b")
      .addTransition("a", "b", { event: "go" })
      .build();
    const gb = new GraphBuilder();
    gb.addStates(p.getStates());
    const dot = gb.toDot();
    expect(dot).toContain('[label="E: go\\nW: 1"]');
    // header, rankdir, two nodes, one edge, closing brace
    expect(dot.split(LF)).toHaveLength(6);
  });

  it("escapes control characters in labels from states that bypassed the builder", () => {
    const p = new ProcessBuilder("p").addState("a", { initial: true }).build();
    const real = p.getState("a");
    const renamed = Object.create(real, {
      getName: { value: () => `A${CR}${LF}B${NUL}C${LS}D` },
    }) as StateInterface;
    const gb = new GraphBuilder();
    gb.addStates([renamed]);
    const dot = gb.toDot();
    expect(dot).not.toMatch(new RegExp(`[${NUL}${CR}${LS}]`));
    expect(dot).toContain("A\\nB C\\nD");
  });
});

describe("Timeout's invalid-date error", () => {
  it.each([
    ["a null-prototype object", Object.create(null), /type object/],
    ["a function", () => "token-123", /type function/],
    ["null", null, /got null/],
  ])(
    "describes %s by kind, without throwing or copying it",
    (_l, value, msg) => {
      const subject = { getLastStateHasChangedDate: () => value };
      let caught: unknown;
      try {
        new Timeout(1000).checkCondition(subject, new Map());
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(InvalidSubjectError);
      expect((caught as Error).message).toMatch(msg);
      expect((caught as Error).message).not.toContain("token-123");
    },
  );
});
