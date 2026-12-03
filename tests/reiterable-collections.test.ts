import { describe, it, expect } from "vitest";
import {
  ProcessBuilder,
  FilterStateByEvent,
  FilterStateByFinalState,
  FilterStateByTransition,
  FilterTransitionByEvent,
  GraphBuilder,
} from "../src/index.js";
import type { StateInterface } from "../src/index.js";

const build = () =>
  new ProcessBuilder("p")
    .addState("a", { initial: true })
    .addState("b")
    .addState("c")
    .addTransition("a", "b", { event: "go" })
    .addTransition("b", "c")
    .build();

const names = (states: Iterable<{ getName(): string }>) =>
  Array.from(states, (s) => s.getName());

describe("Process.getStates()", () => {
  it("can be iterated more than once", () => {
    const states = build().getStates();
    expect(names(states)).toEqual(["a", "b", "c"]);
    expect(names(states)).toEqual(["a", "b", "c"]);
  });

  it("feeds a GraphBuilder after being inspected", () => {
    const states = build().getStates();
    expect(Array.from(states).length).toBe(3);
    const gb = new GraphBuilder();
    gb.addStates(states);
    expect(gb.getGraph().nodes).toHaveLength(3);
  });

  it("is a snapshot: mutating it does not change the process", () => {
    const p = build();
    const states = p.getStates() as StateInterface[];
    states.length = 0;
    expect(names(p.getStates())).toEqual(["a", "b", "c"]);
  });
});

describe("filters", () => {
  it("return results that can be iterated more than once", () => {
    const p = build();
    const a = p.getState("a");
    const cases: Array<Iterable<{ getName(): string }>> = [
      FilterStateByEvent.filter(p.getStates(), "go"),
      FilterStateByFinalState.filter(p.getStates()),
      FilterStateByTransition.filter(p.getStates()),
    ];
    for (const result of cases) {
      const first = names(result);
      expect(first.length).toBeGreaterThan(0);
      expect(names(result)).toEqual(first);
    }
    const transitions = FilterTransitionByEvent.filter(
      a.getTransitions(),
      "go",
    );
    expect(Array.from(transitions)).toHaveLength(1);
    expect(Array.from(transitions)).toHaveLength(1);
  });

  it("stay lazy: nothing is read from the input until iteration", () => {
    let pulls = 0;
    const p = build();
    const source: Iterable<StateInterface> = {
      *[Symbol.iterator]() {
        for (const s of p.getStates()) {
          pulls++;
          yield s;
        }
      },
    };
    const result = FilterStateByFinalState.filter(source);
    expect(pulls).toBe(0);
    expect(names(result)).toEqual(["c"]);
    expect(pulls).toBe(3);
  });
});
