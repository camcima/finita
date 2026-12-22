import { describe, it, expect } from 'vitest';
import { LockAdapterMutex, ProcessBuilder, Statemachine } from '../src/index.js';
import type { LockAdapterInterface, MutexInterface, StatemachineOptions } from '../src/index.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const build = () =>
  new ProcessBuilder('p')
    .addState('a', { initial: true })
    .addState('b')
    .addState('c')
    .addTransition('a', 'b', { event: 'go' })
    .addTransition('b', 'c', { event: 'go' })
    .build();

const setup = (options: StatemachineOptions = {}) => {
  const held = new Set<string>();
  const adapter: LockAdapterInterface = {
    async acquireLock(name) {
      await sleep(2);
      if (held.has(name)) return false;
      held.add(name);
      return true;
    },
    async releaseLock(name) {
      await sleep(2);
      return held.delete(name);
    },
    isLocked: (name) => held.has(name),
  };
  const releaseErrors: unknown[] = [];
  const sm = new Statemachine({}, build(), {
    mutex: new LockAdapterMutex(adapter, 'r'),
    onReleaseError: (err) => releaseErrors.push(err),
    ...options,
  });
  return { sm, held, releaseErrors };
};

/** Lets a test act while an operation is inside its after-phase. */
const pauseInAfterPhase = (sm: Statemachine) => {
  let entered!: () => void;
  let finish!: () => void;
  const inside = new Promise<void>((r) => (entered = r));
  const gate = new Promise<void>((r) => (finish = r));
  sm.attachAfter({
    notify: async () => {
      entered();
      await gate;
    },
  });
  return { inside, finish };
};

const settle = (op: Promise<void>) =>
  op.then(
    () => 'resolved',
    (e: unknown) => String(e),
  );

const LOST = /released or lost while the operation was running/;

describe('manual acquireLock() overlapping an operation', () => {
  it('keeps the lock after the running operation ends', async () => {
    const { sm, held, releaseErrors } = setup();
    const { inside, finish } = pauseInAfterPhase(sm);
    const op = sm.triggerEvent('go');
    await inside;

    expect(await sm.acquireLock()).toBe(true);
    finish();
    await op;

    expect(sm.isLockAcquired()).toBe(true);
    expect(held.has('r')).toBe(true);

    await sm.releaseLock();
    expect(held.has('r')).toBe(false);
    expect(releaseErrors).toEqual([]);
  });

  it('keeps the lock when started together with an operation', async () => {
    const { sm, held } = setup();
    const acquiring = sm.acquireLock();
    const op = sm.triggerEvent('go');

    expect(await acquiring).toBe(true);
    await op;

    expect(held.has('r')).toBe(true);
  });

  it('holds the lock when the operation it raced fails at once', async () => {
    const { sm, held } = setup();
    const op = settle(sm.triggerEvent('unknown'));
    const acquiring = sm.acquireLock();

    expect(await acquiring).toBe(true);
    await op;

    expect(sm.isLockAcquired()).toBe(true);
    expect(held.has('r')).toBe(true);
  });

  it('a paired acquire and release inside a callback leaves the operation its lock', async () => {
    const { sm, held } = setup();
    let heldAfterManualRelease: boolean | undefined;
    sm.attachAfter({
      notify: async () => {
        await sm.acquireLock();
        await sm.releaseLock();
        heldAfterManualRelease = held.has('r');
      },
    });

    await sm.triggerEvent('go');

    expect(heldAfterManualRelease).toBe(true);
    expect(held.has('r')).toBe(false); // the operation still released it
  });
});

describe('manual acquireLock() that does not get the lock', () => {
  it('returns false and leaves later operations to release their own lock', async () => {
    const { sm, held } = setup();
    held.add('r'); // another machine has it

    expect(await sm.acquireLock()).toBe(false);
    expect(sm.isLockAcquired()).toBe(false);

    held.delete('r');
    await sm.triggerEvent('go');
    expect(held.has('r')).toBe(false);
  });
});

describe('lock released while an operation runs', () => {
  it('does not fail a finished operation when the mutex cannot report ownership', async () => {
    let probeFails = false;
    const mutex: MutexInterface = {
      acquireLock: () => Promise.resolve(true),
      releaseLock: () => Promise.resolve(true),
      isAcquired: () => {
        if (probeFails) throw new Error('probe failed');
        return true;
      },
      isLocked: () => true,
    };
    const { sm } = setup({ mutex, autoreleaseLock: false });
    const { inside, finish } = pauseInAfterPhase(sm);
    const op = sm.triggerEvent('go');
    await inside;

    probeFails = true;
    finish();

    await op;
    expect(sm.getCurrentState().getName()).toBe('b');
    await expect(sm.triggerEvent('go')).rejects.toThrow('probe failed');
  });

  it('rejects an operation that ran under a manually held lock', async () => {
    const { sm } = setup({ autoreleaseLock: false });
    await sm.acquireLock();
    const { inside, finish } = pauseInAfterPhase(sm);
    const outcome = settle(sm.triggerEvent('go'));
    await inside;

    await sm.releaseLock();
    finish();

    expect(await outcome).toMatch(LOST);
  });

  it('rejects when the release is still in flight as the operation ends', async () => {
    const { sm } = setup({ autoreleaseLock: false });
    await sm.acquireLock();
    const { inside, finish } = pauseInAfterPhase(sm);
    const outcome = settle(sm.triggerEvent('go'));
    await inside;

    const releasing = sm.releaseLock();
    finish();

    expect(await outcome).toMatch(LOST);
    await releasing;
  });

  it('rejects when the lock was released and taken again', async () => {
    const { sm } = setup();
    const { inside, finish } = pauseInAfterPhase(sm);
    const outcome = settle(sm.triggerEvent('go'));
    await inside;

    await sm.releaseLock();
    await sm.acquireLock();
    finish();

    expect(await outcome).toMatch(LOST);
    expect(sm.isLockAcquired()).toBe(true); // the manual hold survives
  });
});
