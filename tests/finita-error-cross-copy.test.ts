import { beforeAll, describe, it, expect, vi } from 'vitest';

/**
 * The package ships separate ESM and CJS builds, so one process can load two
 * copies of the library, each with its own FinitaError class. Two module
 * instances of the source reproduce that.
 */
type Lib = typeof import('../src/index.js');
let a: Lib;
let b: Lib;

// Loading two full copies is slow under a busy test run, so do it once.
beforeAll(async () => {
  vi.resetModules();
  a = await import('../src/index.js');
  vi.resetModules();
  b = await import('../src/index.js');
}, 60_000);

describe('FinitaError across two copies of the library', () => {
  it('loads genuinely separate classes', async () => {
    expect(a.FinitaError).not.toBe(b.FinitaError);
  });

  it('instanceof FinitaError recognizes an error from the other copy', async () => {
    const err = new b.WrongEventForStateError('draft', 'ship');
    expect(err instanceof a.FinitaError).toBe(true);
    expect(err instanceof b.FinitaError).toBe(true);
  });

  it('isFinitaError recognizes errors from either copy', async () => {
    expect(a.isFinitaError(new b.StateNotFoundError('x', []))).toBe(true);
    expect(b.isFinitaError(new a.ReentrancyError('triggerEvent()'))).toBe(true);
  });

  it('subclass checks keep ordinary, per-copy semantics', async () => {
    const err = new b.WrongEventForStateError('draft', 'ship');
    expect(err instanceof b.WrongEventForStateError).toBe(true);
    expect(err instanceof a.WrongEventForStateError).toBe(false);
    // The documented cross-copy check after the catch-all:
    expect(err.code).toBe('wrongEventForState');
  });

  it('does not match other errors or look-alikes', async () => {
    expect(new Error('x') instanceof a.FinitaError).toBe(false);
    expect(a.isFinitaError({ code: 'wrongEventForState' })).toBe(false);
    expect(a.isFinitaError(null)).toBe(false);
  });

  it('leaves serialization unchanged (the brand is not enumerable)', async () => {
    const err = new a.WrongEventForStateError('draft', 'ship');
    // Spreading an error instance is the point: it checks what a copy carries over.
    // oxlint-disable-next-line typescript/no-misused-spread
    expect(Object.getOwnPropertySymbols({ ...err })).toEqual([]);
    expect(JSON.parse(JSON.stringify(err))).toEqual({
      code: 'wrongEventForState',
      name: 'WrongEventForStateError',
      stateName: 'draft',
      eventName: 'ship',
    });
  });
});
