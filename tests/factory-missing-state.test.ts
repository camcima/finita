import { describe, it, expect } from "vitest";
import {
  Factory,
  FinitaError,
  MissingStateError,
  ProcessBuilder,
  SingleProcessDetector,
  StatefulStateNameDetector,
} from "../src/index.js";
import type {
  StateNameDetectorInterface,
  StatefulInterface,
} from "../src/index.js";

const process = new ProcessBuilder("orders")
  .addState("new", { initial: true })
  .addState("shipped")
  .addTransition("new", "shipped", { event: "ship" })
  .build();

const subjectWith = (state: unknown): StatefulInterface => ({
  getCurrentStateName: () => state as string,
  setCurrentStateName: () => undefined,
});

describe("Factory onMissingState", () => {
  it.each([null, undefined])(
    "defaults to the initial state when the detector returns %s",
    async (state) => {
      const factory = new Factory(
        new SingleProcessDetector(process),
        new StatefulStateNameDetector(),
      );
      const sm = await factory.createStatemachine(subjectWith(state));
      expect(sm.getCurrentState().getName()).toBe("new");
    },
  );

  it.each([null, undefined])(
    "throws MissingStateError for %s with onMissingState: 'throw'",
    async (state) => {
      const factory = new Factory(
        new SingleProcessDetector(process),
        new StatefulStateNameDetector(),
        { onMissingState: "throw" },
      );
      let caught: unknown;
      try {
        await factory.createStatemachine(subjectWith(state));
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(MissingStateError);
      expect(caught).toBeInstanceOf(FinitaError);
      const err = caught as MissingStateError;
      expect(err.code).toBe("missingState");
      expect(err.processName).toBe("orders");
    },
  );

  it("still restores a present state with onMissingState: 'throw'", async () => {
    const factory = new Factory(
      new SingleProcessDetector(process),
      new StatefulStateNameDetector(),
      { onMissingState: "throw" },
    );
    const sm = await factory.createStatemachine(subjectWith("shipped"));
    expect(sm.getCurrentState().getName()).toBe("shipped");
  });

  it("does not apply without a state-name detector", async () => {
    const factory = new Factory(new SingleProcessDetector(process), null, {
      onMissingState: "throw",
    });
    const sm = await factory.createStatemachine(subjectWith(null));
    expect(sm.getCurrentState().getName()).toBe("new");
  });

  it("applies to custom detectors too", async () => {
    const detector: StateNameDetectorInterface<unknown> = {
      detectCurrentStateName: () => null,
    };
    const factory = new Factory(new SingleProcessDetector(process), detector, {
      onMissingState: "throw",
    });
    await expect(factory.createStatemachine({})).rejects.toBeInstanceOf(
      MissingStateError,
    );
  });

  it("rejects an unknown onMissingState value", () => {
    expect(
      () =>
        new Factory(new SingleProcessDetector(process), null, {
          onMissingState: "explode" as "throw",
        }),
    ).toThrow(RangeError);
  });

  it("does not leak onMissingState into the machine options", async () => {
    // Engine options still forward: a bad maxQueueLength would throw here.
    const factory = new Factory(
      new SingleProcessDetector(process),
      new StatefulStateNameDetector(),
      { onMissingState: "throw", maxQueueLength: 5 },
    );
    const sm = await factory.createStatemachine(subjectWith("new"));
    await sm.triggerEvent("ship");
    expect(sm.getCurrentState().getName()).toBe("shipped");
  });
});
