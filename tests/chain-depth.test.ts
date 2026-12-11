import { describe, it, expect } from 'vitest';
import {
  ProcessBuilder,
  Statemachine,
  OnEnterObserver,
  ChainDepthExceededError,
  FinitaError,
} from '../src/index.js';
import type { EnqueueContext, TransitionFrame } from '../src/index.js';

/**
 * b --onEnter--> c and c --onEnter--> b: every chained op enqueues exactly
 * one successor, so the queue depth never exceeds one and no operation takes
 * an automatic hop. Neither maxQueueLength nor maxAutomaticHops can stop it;
 * maxChainDepth must.
 */
const cyclicOnEnter = () =>
  new ProcessBuilder('p')
    .addState('a', { initial: true })
    .addState('b')
    .addState('c')
    .addTransition('a', 'b', { event: 'go' })
    .addTransition('b', 'c', { event: 'onEnter' })
    .addTransition('c', 'b', { event: 'onEnter' })
    .build();

describe('maxChainDepth', () => {
  it('stops an onEnter cycle that neither maxAutomaticHops nor maxQueueLength bounds', async () => {
    const errors: unknown[] = [];
    const sm = new Statemachine({}, cyclicOnEnter(), {
      maxAutomaticHops: 1,
      maxQueueLength: 1,
      maxChainDepth: 10,
      onChainedOperationError: (err) => errors.push(err),
    });
    sm.attachAfter(new OnEnterObserver());
    let transitions = 0;
    sm.attachAfter({
      notify: () => {
        transitions++;
      },
    });

    await sm.triggerEvent('go');
    await sm.whenIdle();

    // The original transition plus 10 chained ones; the 11th chained op is refused.
    expect(transitions).toBe(11);
    expect(errors).toHaveLength(1);
    const err = errors[0] as ChainDepthExceededError;
    expect(err).toBeInstanceOf(ChainDepthExceededError);
    expect(err).toBeInstanceOf(FinitaError);
    expect(err.code).toBe('chainDepthExceeded');
    expect(err.eventName).toBe('onEnter');
    expect(err.depthLimit).toBe(10);
  });

  it('defaults to 100', async () => {
    const errors: unknown[] = [];
    const sm = new Statemachine({}, cyclicOnEnter(), {
      onChainedOperationError: (err) => errors.push(err),
    });
    sm.attachAfter(new OnEnterObserver());
    let transitions = 0;
    sm.attachAfter({
      notify: () => {
        transitions++;
      },
    });

    await sm.triggerEvent('go');
    await sm.whenIdle();

    expect(transitions).toBe(101);
    expect(errors[0]).toBeInstanceOf(ChainDepthExceededError);
  });

  it('leaves the machine usable after the chain is cut', async () => {
    const sm = new Statemachine({}, cyclicOnEnter(), {
      maxChainDepth: 3,
      onChainedOperationError: () => {},
    });
    const onEnter = new OnEnterObserver();
    sm.attachAfter(onEnter);
    await sm.triggerEvent('go');
    await sm.whenIdle();

    sm.detachAfter(onEnter);
    const before = sm.getCurrentState().getName();
    await sm.triggerEvent('onEnter');
    expect(sm.getCurrentState().getName()).not.toBe(before);
  });

  it('does not count independent top-level operations as one chain', async () => {
    const p = new ProcessBuilder('p')
      .addState('a', { initial: true })
      .addState('b')
      .addTransition('a', 'b', { event: 'flip' })
      .addTransition('b', 'a', { event: 'flip' })
      .build();
    const sm = new Statemachine({}, p, { maxChainDepth: 1 });
    for (let i = 0; i < 10; i++) await sm.triggerEvent('flip');
    expect(sm.getCurrentState().getName()).toBe('a');
  });

  it('counts depth through a late (deferred) enqueue', async () => {
    const errors: unknown[] = [];
    const sm = new Statemachine({}, cyclicOnEnter(), {
      maxChainDepth: 2,
      onChainedOperationError: (err) => errors.push(err),
    });
    let transitions = 0;
    let pending = 0;
    let done!: () => void;
    const settled = new Promise<void>((r) => (done = r));
    sm.attachAfter({
      notify(frame: TransitionFrame, ctx: EnqueueContext) {
        transitions++;
        pending++;
        setTimeout(() => {
          ctx.enqueue('onEnter', undefined, frame.toState.getName());
          void sm.whenIdle().then(() => {
            if (--pending === 0) done();
          });
        }, 1);
      },
    });

    await sm.triggerEvent('go');
    await settled;

    expect(transitions).toBe(3);
    expect(errors[0]).toBeInstanceOf(ChainDepthExceededError);
  });

  it.each([0, -1, 1.5, NaN, Infinity])('rejects maxChainDepth %s at construction', (value) => {
    expect(() => new Statemachine({}, cyclicOnEnter(), { maxChainDepth: value })).toThrow(
      RangeError,
    );
  });
});
