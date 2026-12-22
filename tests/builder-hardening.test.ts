import { describe, it, expect } from 'vitest';
import {
  AndComposite,
  CallbackCondition,
  Contradiction,
  Not,
  OrComposite,
  ProcessBuilder,
  StateNotFoundError,
  Tautology,
} from '../src/index.js';
import type { ConditionInterface, GraphValidationError } from '../src/index.js';

const LF = String.fromCodePoint(0x0a);
const BACKSLASH = String.fromCodePoint(0x5c);

const withCondition = (condition: ConditionInterface) =>
  new ProcessBuilder('p')
    .addState('a', { initial: true })
    .addState('b')
    .addTransition('a', 'b', { event: 'go', condition });

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (err) {
    return (err as GraphValidationError).code;
  }
  return undefined;
};

describe('process name validation', () => {
  it.each([
    ['empty', ''],
    ['padded', ' p'],
    ['split by a line break', 'a' + LF + 'b'],
  ])('rejects a name that is %s', (_label, name) => {
    expect(codeOf(() => new ProcessBuilder(name))).toBe('invalidProcessName');
  });
});

describe('composite conditions and build()', () => {
  it('AndComposite.addAnd() throws once a process uses the composite', () => {
    const and = new AndComposite(new Tautology());
    withCondition(and).build();
    expect(() => and.addAnd(new Contradiction())).toThrow(/already part of a built process/);
  });

  it('protects composites nested in Not and in other composites', () => {
    const inner = new OrComposite(new Tautology());
    withCondition(new AndComposite(new Not(inner))).build();
    expect(() => inner.addOr(new Contradiction())).toThrow(/already part of a built process/);
  });

  it('a composite can still be extended between addTransition() and build()', () => {
    const and = new AndComposite(new Tautology('x'));
    const builder = withCondition(and);
    and.addAnd(new Tautology('y'));
    const [transition] = builder.build().getState('a').getTransitions();
    expect(transition.getConditionName()).toBe('(x and y)');
  });

  it('build() rejects a name that became invalid after addTransition()', () => {
    const and = new AndComposite(new Tautology('x'));
    const builder = withCondition(and);
    and.addAnd(new CallbackCondition('bad' + LF + 'name', () => true));
    expect(codeOf(() => builder.build())).toBe('invalidConditionName');
  });
});

describe('bidirectional controls in messages', () => {
  it.each([0x202a, 0x202e, 0x2066, 0x2069])('escapes code point %i', (codePoint) => {
    const char = String.fromCodePoint(codePoint);
    const { message } = new StateNotFoundError('x' + char + 'y', []);
    expect(message).not.toContain(char);
    expect(message).toContain('x' + BACKSLASH + 'u' + codePoint.toString(16) + 'y');
  });
});

describe('strictSelfTransitions', () => {
  const selfLoop = () =>
    new ProcessBuilder('p')
      .addState('a', { initial: true })
      .addTransition('a', 'a', { condition: new Tautology() });

  it('rejects an automatic self-transition', () => {
    expect(codeOf(() => selfLoop().build({ strictSelfTransitions: true }))).toBe(
      'automaticSelfTransition',
    );
  });

  it('allows one by default', () => {
    expect(() => selfLoop().build()).not.toThrow();
  });

  it('allows a self-transition that has an event', () => {
    const builder = new ProcessBuilder('p')
      .addState('a', { initial: true })
      .addTransition('a', 'a', { event: 'ping' });
    expect(() => builder.build({ strictSelfTransitions: true })).not.toThrow();
  });
});
