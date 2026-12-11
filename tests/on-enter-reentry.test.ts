import { describe, it, expect } from 'vitest';
import {
  ProcessBuilder,
  Statemachine,
  OnEnterObserver,
  CallbackCondition,
  CallbackObserver,
} from '../src/index.js';
import type { EnqueueContext, TransitionFrame } from '../src/index.js';

describe('OnEnterObserver with a state re-entered inside one operation', () => {
  it('fires onEnter once for the entry the machine rests in, not once per pass', async () => {
    // idle --start--> processing; processing --[retry]--> backoff --> processing
    // runs the backoff loop twice inside the single "start" operation.
    let retries = 0;
    const p = new ProcessBuilder('p')
      .addState('idle', { initial: true })
      .addState('processing')
      .addState('backoff')
      .addTransition('idle', 'processing', { event: 'start' })
      .addTransition('processing', 'backoff', {
        condition: new CallbackCondition('retry', () => retries++ < 2),
      })
      .addTransition('backoff', 'processing')
      .addTransition('processing', 'processing', { event: 'onEnter' })
      .build();
    let commands = 0;
    p.getState('processing')
      .getEvent('onEnter')
      .attach(
        new CallbackObserver(() => {
          commands++;
        }),
      );

    const sm = new Statemachine({}, p);
    sm.attachAfter(new OnEnterObserver());
    await sm.triggerEvent('start');
    await sm.whenIdle();

    expect(sm.getCurrentState().getName()).toBe('processing');
    expect(commands).toBe(1);
  });
});

describe('EnqueueContext.enqueue ifSameEntry option', () => {
  const build = () =>
    new ProcessBuilder('p')
      .addState('a', { initial: true })
      .addState('b')
      .addTransition('a', 'b', { event: 'go' })
      .addTransition('b', 'a', { event: 'back' })
      .build();

  it('skips an op queued behind a leave-and-return of the same state', async () => {
    for (const ifSameEntry of [false, true]) {
      const sm = new Statemachine({}, build());
      let enqueued = false;
      sm.attachAfter({
        notify(frame: TransitionFrame, ctx: EnqueueContext) {
          if (!enqueued && frame.toState.getName() === 'b') {
            enqueued = true;
            ctx.enqueue('back', undefined, 'b', { ifSameEntry });
          }
        },
      });
      // Queue go, back, go before the first op commits: the chained "back"
      // lands behind them and is dequeued in a LATER entry of b.
      const ops = [sm.triggerEvent('go'), sm.triggerEvent('back'), sm.triggerEvent('go')];
      await Promise.all(ops);
      await sm.whenIdle();
      // Name-only guard: the stale op still runs and moves b -> a.
      // ifSameEntry: the op is skipped and the machine stays in b.
      expect(sm.getCurrentState().getName()).toBe(ifSameEntry ? 'b' : 'a');
    }
  });

  it('without ifSameEntry, ifStateName alone still matches on name only', async () => {
    const sm = new Statemachine({}, build());
    const ran: string[] = [];
    let ctxRef: EnqueueContext | null = null;
    sm.attachAfter({
      notify(frame: TransitionFrame, ctx: EnqueueContext) {
        ran.push(frame.toState.getName());
        if (frame.toState.getName() === 'b' && !ctxRef) ctxRef = ctx;
      },
    });
    await sm.triggerEvent('go'); // a -> b
    await sm.triggerEvent('back'); // b -> a
    await sm.triggerEvent('go'); // a -> b (a different entry of b)
    ctxRef!.enqueue('back', undefined, 'b');
    await sm.whenIdle();
    expect(sm.getCurrentState().getName()).toBe('a');
  });

  it('with ifSameEntry, a later entry of the same state does not satisfy the guard', async () => {
    const sm = new Statemachine({}, build());
    let ctxRef: EnqueueContext | null = null;
    sm.attachAfter({
      notify(frame: TransitionFrame, ctx: EnqueueContext) {
        if (frame.toState.getName() === 'b' && !ctxRef) ctxRef = ctx;
      },
    });
    await sm.triggerEvent('go'); // a -> b (entry captured)
    await sm.triggerEvent('back'); // b -> a
    await sm.triggerEvent('go'); // a -> b (new entry)
    ctxRef!.enqueue('back', undefined, 'b', { ifSameEntry: true });
    await sm.whenIdle();
    expect(sm.getCurrentState().getName()).toBe('b');
  });

  it('with ifSameEntry, the op runs while the machine is still in that entry', async () => {
    const sm = new Statemachine({}, build());
    let ctxRef: EnqueueContext | null = null;
    sm.attachAfter({
      notify(frame: TransitionFrame, ctx: EnqueueContext) {
        if (frame.toState.getName() === 'b' && !ctxRef) ctxRef = ctx;
      },
    });
    await sm.triggerEvent('go');
    ctxRef!.enqueue('back', undefined, 'b', { ifSameEntry: true });
    await sm.whenIdle();
    expect(sm.getCurrentState().getName()).toBe('a');
  });
});
