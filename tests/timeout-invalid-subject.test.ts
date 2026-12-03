import { describe, it, expect } from "vitest";
import { Timeout, InvalidSubjectError } from "../src/index.js";

describe("Timeout subject validation", () => {
  it("throws InvalidSubjectError (not a plain Error) for a subject without the interface", () => {
    const timeout = new Timeout(1000);
    expect(() => timeout.checkCondition({}, new Map())).toThrow(
      InvalidSubjectError,
    );
  });

  it("compares against the timeout numerically", () => {
    const timeout = new Timeout(1000);
    const past = {
      getLastStateHasChangedDate: () => new Date(Date.now() - 5000),
    };
    const recent = { getLastStateHasChangedDate: () => new Date() };
    expect(timeout.checkCondition(past, new Map())).toBe(true);
    expect(timeout.checkCondition(recent, new Map())).toBe(false);
  });
});

describe("Timeout input validation", () => {
  it.each([-1, -Infinity, Infinity, NaN, "5000" as unknown as number])(
    "rejects timeoutMs %s at construction",
    (value) => {
      expect(() => new Timeout(value)).toThrow(RangeError);
    },
  );

  it("accepts 0", () => {
    const timeout = new Timeout(0);
    const subject = { getLastStateHasChangedDate: () => new Date() };
    expect(timeout.checkCondition(subject, new Map())).toBe(true);
  });

  it.each([
    ["an Invalid Date", new Date(Number.NaN)],
    ["an epoch number", 1764000000000],
    ["an ISO string", "2026-12-03T00:00:00Z"],
    ["null", null],
  ])(
    "throws InvalidSubjectError when the subject returns %s",
    (_label, value) => {
      const timeout = new Timeout(1000);
      const subject = { getLastStateHasChangedDate: () => value };
      let caught: unknown;
      try {
        timeout.checkCondition(subject, new Map());
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(InvalidSubjectError);
      const err = caught as InvalidSubjectError;
      expect(err.missingMembers).toEqual([]);
      expect(err.message).toMatch(/valid Date/);
    },
  );
});
