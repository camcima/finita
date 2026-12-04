import { describe, it, expect } from "vitest";
import {
  AndComposite,
  CallbackCondition,
  FilterStateByTransition,
  GraphBuilder,
  OrComposite,
  ProcessBuilder,
} from "../src/index.js";
import type { StateInterface, TransitionInterface } from "../src/index.js";

describe("GraphBuilder edge metadata", () => {
  it("keeps an event metadata key named __proto__ as a plain property", () => {
    const p = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b")
      .addTransition("a", "b", { event: "go" })
      .build();
    p.getState("a")
      .getEvent("go")
      .setMetadataValue("__proto__", { polluted: true });
    p.getState("a").getEvent("go").setMetadataValue("color", "red");
    const gb = new GraphBuilder();
    gb.addStates(p.getStates());
    const md = gb.getGraph().edges[0]!.metadata;
    expect(Object.getPrototypeOf(md)).toBe(Object.prototype);
    expect((md as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(md, "__proto__")).toBe(true);
    expect(md.color).toBe("red");
  });
});

describe("composite conditions mutated during an async evaluation", () => {
  const deferred = () => {
    let resolve!: (v: boolean) => void;
    const promise = new Promise<boolean>((r) => (resolve = r));
    return { promise, resolve };
  };

  it("an OR evaluation in flight does not pick up a condition added mid-way", async () => {
    const first = deferred();
    const or = new OrComposite(
      new CallbackCondition("slow", () => first.promise),
    );
    const result = or.checkCondition({}, new Map());
    or.addOr(new CallbackCondition("added-later", () => true));
    first.resolve(false);
    expect(await result).toBe(false);
  });

  it("an AND evaluation in flight does not pick up a condition added mid-way", async () => {
    const first = deferred();
    const and = new AndComposite(
      new CallbackCondition("slow", () => first.promise),
    );
    const result = and.checkCondition({}, new Map());
    and.addAnd(new CallbackCondition("added-later", () => false));
    first.resolve(true);
    expect(await result).toBe(true);
  });

  it("the next evaluation does see the added condition", async () => {
    const or = new OrComposite(new CallbackCondition("no", () => false));
    or.addOr(new CallbackCondition("yes", () => true));
    expect(await or.checkCondition({}, new Map())).toBe(true);
  });
});

describe("FilterStateByTransition", () => {
  it("treats only a null event name as automatic, matching the engine", () => {
    const p = new ProcessBuilder("p")
      .addState("a", { initial: true })
      .addState("b")
      .addTransition("a", "b", { event: "go" })
      .build();
    const real = p.getState("a");
    const [go] = Array.from(real.getTransitions());
    const emptyEvent = Object.create(go!, {
      getEventName: { value: () => "" },
    }) as TransitionInterface;
    const state = Object.create(real, {
      getTransitions: { value: () => [emptyEvent] },
    }) as StateInterface;
    expect(Array.from(FilterStateByTransition.filter([state]))).toHaveLength(0);
  });
});
