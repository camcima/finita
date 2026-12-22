import { describe, it, expect } from 'vitest';
import { runInNewContext } from 'node:vm';
import { CallbackCondition, CallbackObserver, ProcessBuilder, Statemachine } from '../src/index.js';

const build = () =>
  new ProcessBuilder('p')
    .addState('a', { initial: true })
    .addState('b')
    .addState('c')
    .addTransition('a', 'b', { event: 'go' })
    .addTransition('b', 'c', {
      condition: new CallbackCondition('ready', (_s, ctx) => ctx.get('ready') === true),
    })
    .build();

const plainObject = { a: 1 } as unknown as Map<string, unknown>;

describe('EnqueueContext.enqueue() input', () => {
  it('rejects a null event name instead of running automatic transitions', async () => {
    const sm = new Statemachine({}, build());
    sm.attachAfter({
      notify: (_frame, ctx) => ctx.enqueue(null as unknown as string, new Map([['ready', true]])),
    });

    await expect(sm.triggerEvent('go')).rejects.toThrow(/enqueue\(\) expects an event name string/);
    await sm.whenIdle();
    expect(sm.getCurrentState().getName()).toBe('b');
  });

  it('rejects a context that is not a Map', async () => {
    const sm = new Statemachine({}, build());
    sm.attachAfter({ notify: (_frame, ctx) => ctx.enqueue('go', plainObject) });

    await expect(sm.triggerEvent('go')).rejects.toThrow(/enqueue\(\) expects context to be a Map/);
  });
});

describe('operation context type', () => {
  it('triggerEvent() rejects a plain object before any event command runs', async () => {
    const process = build();
    let commands = 0;
    process
      .getState('a')
      .getEvent('go')
      .attach(
        new CallbackObserver(() => {
          commands++;
        }),
      );
    const sm = new Statemachine({}, process);

    await expect(sm.triggerEvent('go', plainObject)).rejects.toThrow(
      /triggerEvent\(\) expects context to be a Map/,
    );
    expect(commands).toBe(0);
  });

  it('checkTransitions() rejects a plain object', async () => {
    const sm = new Statemachine({}, build());
    await expect(sm.checkTransitions(plainObject)).rejects.toThrow(
      /checkTransitions\(\) expects context to be a Map/,
    );
  });

  it('accepts a Map from another realm', async () => {
    const sm = new Statemachine({}, build());
    const foreign = runInNewContext('new Map()') as Map<string, unknown>;
    await expect(sm.triggerEvent('go', foreign)).resolves.toBeUndefined();
  });
});
