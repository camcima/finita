import { describe, it, expect } from 'vitest';
import {
  LockAdapterMutex,
  LockCanNotBeReleasedError,
  ProcessBuilder,
  Statemachine,
} from '../src/index.js';
import type { LockAdapterInterface, MutexInterface } from '../src/index.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const build = () =>
  new ProcessBuilder('p')
    .addState('a', { initial: true })
    .addState('b')
    .addState('c')
    .addTransition('a', 'b', { event: 'go' })
    .addTransition('b', 'c', { event: 'next' })
    .build();

const simpleMutex = () => {
  const state = { held: false, releases: 0 };
  const mutex: MutexInterface = {
    acquireLock: () => (state.held = true),
    releaseLock: () => {
      state.releases++;
      const was = state.held;
      state.held = false;
      return was;
    },
    isAcquired: () => state.held,
    isLocked: () => state.held,
  };
  return { mutex, state };
};

/** Owner-checked adapter with configurable latency and a call log. */
const slowAdapter = (delayMs = 10) => {
  const svc = { owner: null as string | null, log: [] as string[] };
  const adapter: LockAdapterInterface = {
    async acquireLock() {
      svc.log.push('acquire:start');
      await sleep(delayMs);
      const ok = svc.owner === null;
      if (ok) svc.owner = 'me';
      svc.log.push(`acquire:${ok}`);
      return ok;
    },
    async releaseLock() {
      svc.log.push('release:start');
      await sleep(delayMs);
      const ok = svc.owner === 'me';
      if (ok) svc.owner = null;
      svc.log.push(`release:${ok}`);
      return ok;
    },
    async isLocked() {
      return svc.owner !== null;
    },
  };
  return { adapter, svc };
};

describe('autorelease decision', () => {
  it('uses the setting in force when the engine acquired the lock', async () => {
    const { mutex, state } = simpleMutex();
    const sm = new Statemachine({}, build(), { mutex });
    // Flipping the setting mid-operation must not strand the engine's lock.
    sm.attachAfter({ notify: () => sm.setAutoreleaseLock(false) });

    await sm.triggerEvent('go');

    expect(state.held).toBe(false);
    expect(sm.isAutoreleaseLock()).toBe(false); // applies from the next operation
  });

  it('reports a lock released mid-operation instead of hiding it, without blocking the machine', async () => {
    // The callback releases the lock, so the rest of the operation ran
    // without exclusion. Rejecting tells the caller; the machine is not
    // left in the ownership-uncertain state, so the next operation works.
    const { mutex, state } = simpleMutex();
    const releaseErrors: unknown[] = [];
    const sm = new Statemachine({}, build(), {
      mutex,
      onReleaseError: (err) => releaseErrors.push(err),
    });
    const releaser = {
      notify: async () => {
        await sm.releaseLock();
      },
    };
    sm.attachAfter(releaser);

    let caught: unknown;
    await sm.triggerEvent('go').catch((e: unknown) => (caught = e));

    expect(caught).toBeInstanceOf(LockCanNotBeReleasedError);
    expect((caught as Error).message).toMatch(/no longer held/);
    expect(sm.getCurrentState().getName()).toBe('b');
    expect(releaseErrors).toHaveLength(1);

    sm.detachAfter(releaser);
    await expect(sm.triggerEvent('next')).resolves.toBeUndefined();
    expect(state.held).toBe(false);
  });

  it('reports a lock lost mid-operation (an expired lease)', async () => {
    const { mutex, state } = simpleMutex();
    const sm = new Statemachine({}, build(), {
      mutex,
      onReleaseError: () => {},
    });
    // A custom mutex clearing its own flag when its lease expires.
    sm.attachAfter({ notify: () => void (state.held = false) });

    await expect(sm.triggerEvent('go')).rejects.toThrow(/no longer held/);
  });
});

describe('LockAdapterMutex acquire/release ordering', () => {
  it('a release issued during an in-flight acquire waits for it and releases', async () => {
    const { adapter, svc } = slowAdapter();
    const mutex = new LockAdapterMutex(adapter, 'r');

    const acquiring = mutex.acquireLock();
    const released = await mutex.releaseLock();
    await acquiring;

    expect(released).toBe(true);
    expect(svc.owner).toBeNull(); // not leaked
    expect(mutex.isAcquired()).toBe(false);
  });

  it('an acquire issued during an in-flight release waits, then acquires afresh', async () => {
    const { adapter, svc } = slowAdapter();
    const mutex = new LockAdapterMutex(adapter, 'r');
    await mutex.acquireLock();

    const releasing = mutex.releaseLock();
    expect(mutex.isAcquired()).toBe(false); // being released: not held for new work
    const acquired = await mutex.acquireLock();
    await releasing;

    expect(acquired).toBe(true);
    expect(svc.owner).toBe('me');
    expect(svc.log).toEqual([
      'acquire:start',
      'acquire:true',
      'release:start',
      'release:true',
      'acquire:start',
      'acquire:true',
    ]);
  });
});

describe('engine waits for its own in-flight release', () => {
  it('an operation started during a manual release acquires the lock itself', async () => {
    const { adapter, svc } = slowAdapter();
    const sm = new Statemachine({}, build(), {
      mutex: new LockAdapterMutex(adapter, 'r'),
      autoreleaseLock: false,
    });
    await sm.acquireLock();

    let ownerDuringOp: string | null | undefined;
    sm.attachAfter({ notify: () => void (ownerDuringOp = svc.owner) });

    const releasing = sm.releaseLock();
    await sm.triggerEvent('go');
    await releasing;

    // The operation ran under a lock it acquired after the release finished,
    // not on the stale "acquired" flag of the lock being released.
    expect(ownerDuringOp).toBe('me');
    expect(svc.log.slice(-4)).toEqual([
      'release:start',
      'release:true',
      'acquire:start',
      'acquire:true',
    ]);
  });
});
