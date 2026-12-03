import { describe, it, expect } from "vitest";
import { ProcessBuilder, GraphBuilder } from "../src/index.js";
import type { StateInterface, TransitionInterface } from "../src/index.js";

describe("GraphBuilder escaping", () => {
  it("escapes backslashes in DOT output", () => {
    const process = new ProcessBuilder("p")
      .addState("tmp\\", { initial: true }) // state literally named  tmp\
      .addState("b")
      .addTransition("tmp\\", "b", { event: "go" })
      .build();
    const gb = new GraphBuilder();
    gb.addStates(process.getStates());
    const dot = gb.toDot();
    // One literal backslash must come out as two: "tmp\\"
    expect(dot).toContain('"tmp\\\\"');
    // No unterminated string: every quote in the output is balanced.
    expect((dot.match(/"/g) ?? []).length % 2).toBe(0);
  });

  it("escapes backslashes in mermaid labels", () => {
    const process = new ProcessBuilder("p")
      .addState("tmp\\", { initial: true })
      .addState("b")
      .addTransition("tmp\\", "b", { event: "go" })
      .build();
    const gb = new GraphBuilder();
    gb.addStates(process.getStates());
    expect(gb.toMermaid()).toContain("#92;");
  });
});

/**
 * ProcessBuilder rejects control characters in names, but GraphBuilder also
 * renders states, transitions and observers that never went through the
 * builder (custom StateInterface implementations). These tests feed it such
 * names directly by wrapping real graph objects.
 */
const renamedState = (
  state: StateInterface,
  name: string,
  transitions?: TransitionInterface[],
): StateInterface =>
  Object.create(state, {
    getName: { value: () => name },
    ...(transitions ? { getTransitions: { value: () => transitions } } : {}),
  }) as StateInterface;

const withEventName = (
  transition: TransitionInterface,
  eventName: string,
): TransitionInterface =>
  Object.create(transition, {
    getEventName: { value: () => eventName },
  }) as TransitionInterface;

describe("Mermaid line-terminator injection", () => {
  const base = () =>
    new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b")
      .addTransition("a", "b", { event: "go" })
      .build();

  const mermaidOf = (...states: StateInterface[]) => {
    const gb = new GraphBuilder();
    gb.addStates(states);
    return gb.toMermaid();
  };

  const lines = (out: string) => out.split(/\r\n|[\n\r\u2028\u2029]/);

  it.each(["\n", "\r", "\r\n", "\u2028", "\u2029"])(
    "keeps a node label containing %j on one line",
    (eol) => {
      const p = new ProcessBuilder("p")
        .addState("a", { initial: true })
        .build();
      const out = mermaidOf(
        renamedState(p.getState("a"), `Draft${eol}  s_x --> s_y : FORGED`),
      );
      // stateDiagram-v2, direction, one node: exactly three lines.
      expect(lines(out)).toHaveLength(3);
      expect(out).not.toMatch(/^\s*s_x --> s_y/m);
    },
  );

  it("keeps an edge label with injected statements on one line", () => {
    const p = base();
    const a = p.getState("a");
    const [go] = Array.from(a.getTransitions());
    const out = mermaidOf(
      renamedState(a, "a", [withEventName(go!, "go\r  s_x --> s_y : FORGED")]),
    );
    const all = lines(out);
    // header (2) + two nodes + one edge
    expect(all).toHaveLength(5);
    expect(all[4]).toMatch(/^ {2}s_a --> s_b : /);
  });

  it("still joins multi-part edge labels with ' / '", () => {
    expect(mermaidOf(base().getState("a"))).toContain(
      "s_a --> s_b : E: go / W: 1",
    );
  });

  it("escapes # so a literal entity in a name is not decoded", () => {
    const p = new ProcessBuilder("p")
      .addState("a#quot;b", { initial: true })
      .build();
    expect(mermaidOf(p.getState("a#quot;b"))).toContain('"a#35;quot;b"');
  });
});
