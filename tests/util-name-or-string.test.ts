import { describe, it, expect } from 'vitest';
import { isNamed, nameOrString } from '../src/util/index.js';

describe('isNamed / nameOrString', () => {
  it('accepts a callable that implements getName()', () => {
    const fn = Object.assign(() => undefined, { getName: () => 'fnName' });
    expect(isNamed(fn)).toBe(true);
    expect(nameOrString(fn)).toBe('fnName');
  });

  it('renders a plain function by its name, never its source', () => {
    function secretImpl(): string {
      return 'token-123';
    }
    expect(nameOrString(secretImpl)).toBe('secretImpl');
    expect(nameOrString(() => undefined)).not.toContain('=>');
  });

  it('does not throw for values that cannot be converted to a string', () => {
    expect(nameOrString(Object.create(null))).toBe('[unprintable]');
    const hostile = {
      toString() {
        throw new Error('boom');
      },
    };
    expect(nameOrString(hostile)).toBe('[unprintable]');
  });

  it('always returns a string, even if getName() does not', () => {
    const odd = { getName: () => 42 as unknown as string };
    expect(nameOrString(odd)).toBe('42');
  });

  it('keeps rendering ordinary values with String()', () => {
    expect(nameOrString({ getName: () => 'n' })).toBe('n');
    expect(nameOrString('plain')).toBe('plain');
    expect(nameOrString(7)).toBe('7');
  });
});
