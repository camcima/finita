import { describe, it, expect } from "vitest";
import { ProcessBuilder, GraphBuilder } from "../src/index.js";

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

describe("Mermaid line-terminator injection", () => {
  const injected = "Draft\n  s_x --> s_y : FORGED\n  %%";

  const mermaidFor = (build: (b: ProcessBuilder) => ProcessBuilder) => {
    const gb = new GraphBuilder();
    gb.addStates(build(new ProcessBuilder("p")).build().getStates());
    return gb.toMermaid();
  };

  it.each(["\n", "\r", "\r\n", "\u2028", "\u2029"])(
    "keeps a node label containing %j on one line",
    (eol) => {
      const out = mermaidFor((b) =>
        b.addState(`Draft${eol}  s_x --> s_y : FORGED`, { initial: true }),
      );
      // stateDiagram-v2, direction, one node: exactly three lines.
      expect(out.split(/\r\n|[\n\r\u2028\u2029]/)).toHaveLength(3);
      expect(out).not.toMatch(/^\s*s_x --> s_y/m);
    },
  );

  it("keeps an edge label with injected statements on one line", () => {
    const out = mermaidFor((b) =>
      b
        .addState("a", { initial: true })
        .addState("b")
        .addTransition("a", "b", { event: "go\r  s_x --> s_y : FORGED" }),
    );
    const lines = out.split(/\r\n|[\n\r\u2028\u2029]/);
    // header (2) + two nodes + one edge
    expect(lines).toHaveLength(5);
    expect(lines[4]).toMatch(/^ {2}s_a --> s_b : /);
  });

  it("still joins multi-part edge labels with ' / '", () => {
    const out = mermaidFor((b) =>
      b
        .addState("a", { initial: true })
        .addState("b")
        .addTransition("a", "b", { event: "go" }),
    );
    expect(out).toContain("s_a --> s_b : E: go / W: 1");
  });

  it("escapes # so a literal entity in a name is not decoded", () => {
    const out = mermaidFor((b) => b.addState("a#quot;b", { initial: true }));
    expect(out).toContain('"a#35;quot;b"');
  });

  it("does not let a node label inject, regression sample", () => {
    const out = mermaidFor((b) => b.addState(injected, { initial: true }));
    expect(out).not.toContain("\n  s_x --> s_y : FORGED");
  });
});
