# Core

The core module contains the fundamental building blocks of the state machine: states, transitions, events, processes, and the state machine itself. In v3, graph construction is routed through `ProcessBuilder`, which produces frozen `Process`/`State`/`Transition` instances.

## Table of Contents

- [ProcessBuilder](#processbuilder)
- [State](#state)
- [Transition](#transition)
- [Event](#event)
- [Process](#process)
- [Statemachine](#statemachine)

---

## ProcessBuilder

**Import:** `import { ProcessBuilder } from '@camcima/finita'`

The entry point for defining a workflow graph. Collects states and transitions, validates the graph, and produces a frozen `Process`.

### Constructor

```typescript
new ProcessBuilder<TSubject = unknown>(processName: string)
```

| Parameter     | Type     | Description      |
| ------------- | -------- | ---------------- |
| `processName` | `string` | The process name |

### Methods

| Method                              | Return Type | Description                                                                                                                                                             |
| ----------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `addState(name, options?)`          | `this`      | Declares a state. Pass `{ initial: true }` for the start state                                                                                                          |
| `addTransition(from, to, options?)` | `this`      | Declares a directed edge between two declared states                                                                                                                    |
| `build(options?)`                   | `Process`   | Validates and freezes the graph. May only be called once **successfully** — a failed build leaves the builder open so the error can be corrected and `build()` retried. |

### Name rules

Process, state, event and condition names must be non-empty, must not start or end with whitespace, and must not contain control characters or line breaks: C0 controls (including tab, `\n`, `\r` and NUL), DEL, C1 controls (including NEL, U+0085), U+2028 and U+2029. A name that breaks a rule throws `GraphValidationError` with code `invalidProcessName`, `invalidStateName`, `invalidEventName` or `invalidConditionName`. Names end up in diagrams, error messages and log lines, where a line break could forge content and a NUL could truncate it. Interior spaces, punctuation and non-ASCII letters are fine.

> **Behavior change:** earlier versions accepted control characters and line breaks inside names.

### `addState` options

| Option     | Type                      | Default | Description                              |
| ---------- | ------------------------- | ------- | ---------------------------------------- |
| `initial`  | `boolean`                 | `false` | Marks this state as the initial state    |
| `metadata` | `Record<string, unknown>` | `{}`    | Key-value metadata attached to the state |

### `addTransition` options

| Option      | Type                           | Default | Description                                         |
| ----------- | ------------------------------ | ------- | --------------------------------------------------- |
| `event`     | `string`                       | —       | The event name that triggers this transition        |
| `condition` | `ConditionInterface<TSubject>` | `null`  | Guard condition                                     |
| `weight`    | `number`                       | `1`     | Priority weight used by `WeightTransition` selector |

### `build` options

| Option                  | Type      | Default | Description                                                                                                           |
| ----------------------- | --------- | ------- | --------------------------------------------------------------------------------------------------------------------- |
| `strictOrphans`         | `boolean` | `false` | When `true`, unreachable states throw `GraphValidationError`                                                          |
| `strictSelfTransitions` | `boolean` | `false` | When `true`, an automatic transition from a state to itself throws `GraphValidationError` (`automaticSelfTransition`) |

### Errors thrown

- `ProcessFinalizedError` — `build()` called more than once on the same builder
- `GraphValidationError` — missing initial state, multiple initial states, unknown transition endpoint, empty event name, orphan state (strict mode)
- `DuplicateTransitionError` — two transitions with the same `(from, event, to)` identity but conflicting condition objects
- `DuplicateStateError` — `addState` called with an already-declared name

### Example

```typescript
import { ProcessBuilder } from '@camcima/finita';

const process = new ProcessBuilder('order-workflow')
  .addState('draft', { initial: true })
  .addState('review')
  .addState('published')
  .addState('archived')
  .addTransition('draft', 'review', { event: 'submit' })
  .addTransition('review', 'published', { event: 'approve' })
  .addTransition('review', 'draft', { event: 'reject' })
  .addTransition('published', 'archived', { event: 'archive' })
  .build();
```

---

## State

**Import:** `import type { StateInterface } from '@camcima/finita'`

A state represents a named node in the workflow graph. In v3, states are constructed exclusively by `ProcessBuilder` and are frozen after creation. You interact with states through `StateInterface`.

### Methods

| Method                  | Return Type                     | Description                                                                           |
| ----------------------- | ------------------------------- | ------------------------------------------------------------------------------------- |
| `getName()`             | `string`                        | Returns the state name                                                                |
| `getTransitions()`      | `Iterable<TransitionInterface>` | Returns a snapshot of all outgoing transitions; mutating it does not change the graph |
| `hasEvent(name)`        | `boolean`                       | Checks if an event exists on this state                                               |
| `getEvent(name)`        | `EventInterface`                | Returns the event with the given name                                                 |
| `getEventNames()`       | `string[]`                      | Returns the names of all events                                                       |
| `getMetadata()`         | `Record<string, unknown>`       | Returns all metadata as a plain object                                                |
| `getMetadataValue(key)` | `unknown`                       | Returns the value for a metadata key                                                  |
| `hasMetadataValue(key)` | `boolean`                       | Checks if a metadata key exists                                                       |

### Key Behaviors

- **Frozen after construction:** State objects are immutable. `addTransition`, `setMetadataValue`, and `deleteMetadataValue` no longer exist; use the builder to declare these at construction time.
- **Events:** Events on a state correspond to the event names of transitions that leave from that state. They are pre-baked by the builder.

### Example

```typescript
import { ProcessBuilder } from '@camcima/finita';

const process = new ProcessBuilder('example')
  .addState('open', { initial: true, metadata: { color: 'green' } })
  .addState('closed')
  .addTransition('open', 'closed', { event: 'close' })
  .addTransition('closed', 'open', { event: 'open' })
  .build();

const openState = process.getState('open');
console.log(openState.hasEvent('close')); // true
console.log(openState.getEventNames()); // ['close']
console.log(openState.getMetadataValue('color')); // 'green'
```

---

## Transition

**Import:** `import type { TransitionInterface } from '@camcima/finita'`

A transition represents a directed edge from one state to another. In v3, transitions are constructed exclusively by `ProcessBuilder` and are frozen.

### Methods

| Method                               | Return Type                            | Description                                                 |
| ------------------------------------ | -------------------------------------- | ----------------------------------------------------------- |
| `getTargetState()`                   | `StateInterface`                       | Returns the target state                                    |
| `getEventName()`                     | `string \| null`                       | Returns the event name, or `null` for automatic transitions |
| `getConditionName()`                 | `string \| null`                       | Returns the condition name, or `null` if no condition       |
| `getCondition()`                     | `ConditionInterface<TSubject> \| null` | Returns the condition object                                |
| `isActive(subject, context, event?)` | `Promise<boolean>`                     | Determines if this transition is currently active           |
| `getWeight()`                        | `number`                               | Returns the weight                                          |

### How `isActive()` Works

A transition is active when **both** of these are true:

1. **Event match:** If an `event` is provided, the event name must match the transition's event name. If no `event` is provided, the transition must be automatic (`eventName === null`).
2. **Condition check:** If the transition has a condition, it must return `true`.

### Types of Transitions

#### Event-Based Transition

Triggered explicitly by calling `statemachine.triggerEvent()`.

```typescript
const process = new ProcessBuilder('example')
  .addState('pending', { initial: true })
  .addState('approved')
  .addTransition('pending', 'approved', { event: 'approve' })
  .build();
```

#### Automatic Transition

Has no event name. Fires automatically when its condition is true, checked by `statemachine.checkTransitions()`.

```typescript
import { CallbackCondition, ProcessBuilder } from '@camcima/finita';

const isExpired = new CallbackCondition('isExpired', (subject) => subject.isExpired());

const process = new ProcessBuilder('subscription')
  .addState('active', { initial: true })
  .addState('expired')
  .addTransition('active', 'expired', { condition: isExpired })
  .build();
```

#### Conditional Event Transition

Triggered by an event, but only if the condition is also true.

```typescript
import { CallbackCondition, ProcessBuilder } from '@camcima/finita';

const canApprove = new CallbackCondition('hasPermission', (subject) => subject.canApprove);

const process = new ProcessBuilder('review')
  .addState('pending', { initial: true })
  .addState('approved')
  .addTransition('pending', 'approved', {
    event: 'approve',
    condition: canApprove,
  })
  .build();
```

### Weight

Transitions have a weight (default: `1`) used by the `WeightTransition` selector. Set it via `addTransition({ weight })`:

```typescript
const process = new ProcessBuilder('example')
  .addState('pending', { initial: true })
  .addState('vip-approved')
  .addState('standard-approved')
  .addTransition('pending', 'vip-approved', {
    event: 'approve',
    condition: isVip,
    weight: 10,
  })
  .addTransition('pending', 'standard-approved', {
    event: 'approve',
    condition: isNotVip,
    weight: 1,
  })
  .build();
```

---

## Event

**Import:** `import { Event } from '@camcima/finita'`

An event is a named trigger that notifies attached observers when invoked. Events implement the Observer pattern and carry invoke arguments and metadata.

### Constructor

```typescript
new Event(name: string)
```

### Methods

| Method                         | Return Type               | Description                                                                                            |
| ------------------------------ | ------------------------- | ------------------------------------------------------------------------------------------------------ |
| `getName()`                    | `string`                  | Returns the event name                                                                                 |
| `invoke(...args)`              | `Promise<void>`           | Notifies all observers, passing args directly to each `Observer.update` call                           |
| `getInvokeArgs()`              | `unknown[]`               | **Deprecated.** Always returns `[]`. Read args from the `args` parameter of `Observer.update` instead. |
| `attach(observer)`             | `void`                    | Adds an observer                                                                                       |
| `detach(observer)`             | `void`                    | Removes an observer                                                                                    |
| `notify(args?)`                | `Promise<void>`           | Notifies all attached observers, passing `args` to each `update` call                                  |
| `getObservers()`               | `Iterable<Observer>`      | Returns all attached observers                                                                         |
| `getMetadata()`                | `Record<string, unknown>` | Returns all metadata                                                                                   |
| `getMetadataValue(key)`        | `unknown`                 | Returns metadata value                                                                                 |
| `setMetadataValue(key, value)` | `void`                    | Sets metadata value                                                                                    |
| `hasMetadataValue(key)`        | `boolean`                 | Checks if metadata key exists                                                                          |
| `deleteMetadataValue(key)`     | `void`                    | Removes metadata key                                                                                   |

### Invoke Flow

When `invoke()` is called:

1. `notify(args)` is called, iterating over all observers
2. Each observer's `update(event, args)` is awaited sequentially — observers receive the arguments as the second `args` parameter
3. After all observers complete, the call resolves

> **Note:** `event.getInvokeArgs()` is **deprecated** and always returns `[]`. Custom `Observer` implementations should read invoke arguments from the `args` parameter of `update(subject, args)` instead.

> **`invoke()` vs `notify()` with no args:** `invoke()` always supplies a concrete array, so `event.invoke()` delivers `args = []` (an explicit zero-argument call). A bare `event.notify()` supplies no array, so observers receive `args = undefined` — letting them distinguish "invoked with zero args" from "no args supplied" (e.g. `CallbackObserver` routes the latter to its legacy `update(subject)` path).

### Example

```typescript
import { ProcessBuilder, CallbackObserver } from '@camcima/finita';

const process = new ProcessBuilder('article')
  .addState('draft', { initial: true })
  .addState('published')
  .addTransition('draft', 'published', { event: 'publish' })
  .build();

// Attach an observer to the 'publish' event on the 'draft' state
process
  .getState('draft')
  .getEvent('publish')
  .attach(
    new CallbackObserver((subject, context) => {
      console.log('Send welcome email to', subject.email);
    }),
  );
```

---

## Process

**Import:** `import type { ProcessInterface } from '@camcima/finita'`

A process defines a complete workflow as a named, frozen collection of states. In v3, processes are created exclusively by `ProcessBuilder.build()`.

### Methods

| Method              | Return Type                | Description                                  |
| ------------------- | -------------------------- | -------------------------------------------- |
| `getName()`         | `string`                   | Returns the process name                     |
| `getInitialState()` | `StateInterface`           | Returns the initial state                    |
| `getStates()`       | `Iterable<StateInterface>` | Returns a re-iterable snapshot of all states |
| `getState(name)`    | `StateInterface`           | Returns a state by name                      |
| `hasState(name)`    | `boolean`                  | Checks if a state exists                     |

### Immutability

A `Process` is **immutable after construction**. `Process`, every `State`, and every `Transition` are frozen (`Object.freeze`) by the builder.

Freezing is shallow by design: metadata **values** and condition objects are live references (though `addAnd()` and `addOr()` throw on a composite once a built process uses it), and each state's `Event` objects keep runtime-mutable observer lists (that is how `event.attach()` works). The frozen layer is the graph topology — states, transitions, names, and weights.

### Example

```typescript
import { ProcessBuilder } from '@camcima/finita';

const process = new ProcessBuilder('workflow')
  .addState('s1', { initial: true })
  .addState('s2')
  .addState('s3')
  .addTransition('s1', 's2', { event: 'next' })
  .addTransition('s2', 's3', { event: 'next' })
  .build();

console.log(process.hasState('s1')); // true
console.log(process.hasState('s2')); // true
console.log(process.hasState('s3')); // true
```

---

## Statemachine

**Import:** `import { Statemachine } from '@camcima/finita'`

The state machine is the runtime orchestrator. It tracks the current state, processes events, evaluates conditions, manages locks, and notifies observers.

### Constructor

```typescript
new Statemachine<TSubject = unknown>(
  subject: TSubject,
  process: ProcessInterface,
  options?: StatemachineOptions<TSubject>
)
```

| Parameter | Type                            | Description                                                     |
| --------- | ------------------------------- | --------------------------------------------------------------- |
| `subject` | `TSubject`                      | The domain object being managed (e.g., an Order, Article, etc.) |
| `process` | `ProcessInterface`              | The process defining the workflow                               |
| `options` | `StatemachineOptions<TSubject>` | Optional configuration object (see below)                       |

### `StatemachineOptions`

| Option                    | Type                                    | Default                               | Description                                                                                                                                                             |
| ------------------------- | --------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `initialStateName`        | `string`                                | `process.getInitialState().getName()` | Override the starting state                                                                                                                                             |
| `transitionSelector`      | `TransitionSelectorInterface<TSubject>` | `new OneOrNoneActiveTransition()`     | Strategy for selecting among active transitions                                                                                                                         |
| `mutex`                   | `MutexInterface`                        | `new NullMutex()`                     | Mutex for concurrency control                                                                                                                                           |
| `autoreleaseLock`         | `boolean`                               | `true`                                | When `true`, lock is released after each top-level operation                                                                                                            |
| `maxAutomaticHops`        | `number`                                | `100`                                 | Maximum automatic transitions one operation may take before `AutomaticTransitionCycleError`. Hops already committed are not rolled back                                 |
| `maxChainDepth`           | `number`                                | `100`                                 | Maximum length of a chain of operations enqueued by after-observers via `EnqueueContext.enqueue()`. A deeper op rejects with `ChainDepthExceededError`                  |
| `maxChainedOperations`    | `number`                                | `1000`                                | Maximum number of operations chained, in total, from one caller-started operation. Exceeding it makes `EnqueueContext.enqueue()` throw `ChainedOperationsExceededError` |
| `maxQueueLength`          | `number`                                | `Infinity`                            | Maximum operations waiting in the queue. Further calls reject with `QueueLimitExceededError`                                                                            |
| `onChainedOperationError` | `(error, info: { eventName }) => void`  | none                                  | Receives failures of operations chained via `EnqueueContext.enqueue()`, which no caller awaits. May be async; failures of the hook are swallowed                        |
| `onReleaseError`          | `(error) => void`                       | none                                  | Receives every failed lock release, including ones masked by an operation error. May be async; failures of the hook are swallowed                                       |

### Methods

| Method                         | Return Type              | Description                                                                   |
| ------------------------------ | ------------------------ | ----------------------------------------------------------------------------- |
| `getCurrentState()`            | `StateInterface`         | Returns the current state                                                     |
| `getLastState()`               | `StateInterface \| null` | Returns the state before the most recent transition                           |
| `getSubject()`                 | `TSubject`               | Returns the managed subject                                                   |
| `getProcess()`                 | `ProcessInterface`       | Returns the process                                                           |
| `triggerEvent(name, context?)` | `Promise<void>`          | Triggers a named event on the current state                                   |
| `checkTransitions(context?)`   | `Promise<void>`          | Evaluates automatic transitions                                               |
| `whenIdle()`                   | `Promise<void>`          | Resolves once the queue is drained and the runner is idle                     |
| `acquireLock()`                | `Promise<boolean>`       | Manually acquires the lock                                                    |
| `releaseLock()`                | `Promise<void>`          | Manually releases the lock; failures go to `onReleaseError`                   |
| `isLockAcquired()`             | `boolean`                | Checks if the lock is currently acquired                                      |
| `isAutoreleaseLock()`          | `boolean`                | Checks if auto-release is enabled                                             |
| `setAutoreleaseLock(value)`    | `void`                   | Enables/disables auto-release, from the next operation that acquires the lock |
| `attachBefore(observer)`       | `void`                   | Attaches a `BeforeTransitionObserver`                                         |
| `attachAfter(observer)`        | `void`                   | Attaches an `AfterTransitionObserver`                                         |

### Event Processing Flow

Every `triggerEvent(name, context?)` and `checkTransitions(context?)` call
becomes one operation on the machine's FIFO queue. A single runner executes
operations one at a time, so a call made while another operation runs waits
its turn. Each operation runs these steps:

> **The context must be a `Map`.** Anything else rejects with a `TypeError` before the operation is queued.

> **The context Map is passed by reference, not copied.** Event commands and
> guards receive the very Map you passed, and they read it when the operation
> _runs_, which may be after other queued operations. Do not mutate a Map, or
> reuse it for another call, while its operation is still queued — pass a
> fresh `new Map(...)` per call. (Observers see a per-transition copy in
> `frame.context`; see below.)

```mermaid
flowchart TD
    A[Dequeue operation] --> U{Lock ownership\nuncertain?}
    U -- Yes --> U2[Reject: LockOwnershipUncertainError]
    U -- No --> B{Chained op whose\nexpected state has passed?}
    B -- Yes --> B2[Resolve without running]
    B -- No --> C{Mutex already\nacquired?}
    C -- No --> D[Acquire lock]
    D --> D2{Acquired?}
    D2 -- No --> D3[Reject: LockCanNotBeAcquiredError]
    D2 -- Yes --> E
    C -- Yes --> E{Event given?}
    E -- No --> G
    E -- Yes --> F{Event exists on\ncurrent state?}
    F -- No --> F2[Fail: WrongEventForStateError]
    F -- Yes --> F3[Run event-attached observers]
    F3 --> G[Evaluate guards and\nselect one transition]
    G --> H{Transition selected?}
    H -- No --> R
    H -- Yes --> I{Target differs from\ncurrent state?}
    I -- No --> K
    I -- Yes --> J[Before-observers: a throw vetoes]
    J --> J2[Commit: update current state]
    J2 --> J3[After-observers: all run,\nerrors rethrown together]
    J3 --> K[Continue with automatic\ntransitions, no event]
    K --> G
    R[Release lock if acquired here\nand autoreleaseLock is true]
    R --> S[Settle the caller's promise]
```

1. **Uncertain lock ownership blocks the operation.** Once an earlier operation's release of a held lock has failed, every later operation rejects with `LockOwnershipUncertainError`. The operation whose release failed does not get this error; step 9 describes its outcome. See [Release Error Behavior](mutex.md#release-error-behavior).
2. **Stale chained operations are skipped, and runaway chains are cut.** An operation chained with an expected state, such as an `onEnter` event, resolves without running if the machine has already left that state (or, with `ifSameEntry`, left and re-entered it). A chained operation more than `maxChainDepth` links deep rejects with `ChainDepthExceededError`, reported to `onChainedOperationError`; enqueuing more than `maxChainedOperations` operations from one caller-started operation throws `ChainedOperationsExceededError` into the enqueuing observer.
3. **The lock is acquired first.** It is skipped if the mutex already holds it, as with manual lock management. A failed acquisition rejects with `LockCanNotBeAcquiredError`.
4. **The event is validated after locking.** An event the current state does not declare fails with `WrongEventForStateError`. Observers attached directly to the event with `event.attach()` then run once, in attach order, whether or not a transition fires. The first one that throws stops the rest and fails the operation before any guard runs; observers that already ran are not rolled back, and a retry runs them all again. See [Timing and errors](observers.md#timing-and-errors).
5. **Guards are evaluated and one transition is selected.** Each transition's condition is checked, and the transition selector picks one active transition or none. The default selector throws `AmbiguousTransitionError` when several are active.
6. **Before-observers can veto.** They see the frame while the machine is still in the source state. The first one that throws aborts the operation before the state changes. A self-transition skips the observers and the commit.
7. **The transition commits, then after-observers run.** Every after-observer runs even if an earlier one throws. Their errors are then rethrown together, so the operation can reject after its transition has already committed. Events the observers enqueue are held until all of them have run: they are queued if every observer succeeded, and discarded otherwise, each reported to `onChainedOperationError` as a `ChainedOperationDiscardedError`.
8. **Automatic transitions follow.** The loop repeats without an event until no transition is active. More than `maxAutomaticHops` automatic hops fails with `AutomaticTransitionCycleError`, and hops already committed stay committed.
9. **The lock is released.** This happens only when this operation acquired it and `autoreleaseLock` is `true`. A failed release is reported to `onReleaseError`. The operation then rejects with the release error, or keeps its own error if it had already failed. A failed release of a held lock also blocks every later operation, as step 1 describes.
10. **The caller's promise settles last.** Once `await sm.triggerEvent(...)` returns, the lock has already been released.

A failure in any step skips the remaining steps except the lock release.

### Observers

State machine observers are attached via `attachBefore` and `attachAfter`:

- **`BeforeTransitionObserver`** — runs before a transition commits; throwing vetoes the transition
- **`AfterTransitionObserver`** — runs after a transition commits; receives a frozen `TransitionFrame` plus an `EnqueueContext` for safely chaining events

```typescript
import type { AfterTransitionObserver, TransitionFrame, EnqueueContext } from '@camcima/finita';

class AuditObserver implements AfterTransitionObserver {
  notify(frame: TransitionFrame, ctx: EnqueueContext): void {
    console.log(`${frame.fromState.getName()} → ${frame.toState.getName()}`);
  }
}

const sm = new Statemachine(subject, process);
sm.attachAfter(new AuditObserver());
```

`getBeforeObservers()` and `getAfterObservers()` return a **snapshot**: detaching an observer afterwards does not change a list you already hold, and mutating that list does not change the machine's registrations.

`triggerEvent()`, `checkTransitions()` and `whenIdle()` must not be called on the same machine from inside an observer, condition or selector — see [ReentrancyError](errors.md#reentrancyerror). Use the `EnqueueContext` given to after-observers to chain events instead.

The `frame.context` map is a per-transition copy shared by every observer of that frame; it is `ReadonlyMap` at compile time only. Treat it as read-only — a caller that casts it and mutates will affect the observers that run after it.

### Concurrency

Concurrent calls to `triggerEvent` and `checkTransitions` on the same instance are automatically serialized into a FIFO queue. There is no longer any "already running" error for same-instance concurrency.

### Lock Management

By default, the state machine uses a `NullMutex` which always succeeds. For concurrency control across processes, pass a `MutexInterface` implementation via options.

```typescript
const sm = new Statemachine(subject, process, { mutex: myMutex });

// Auto-release (default): lock is released after each triggerEvent/checkTransitions
// Manual lock management:
const sm2 = new Statemachine(subject, process, {
  mutex: myMutex,
  autoreleaseLock: false,
});
await sm2.acquireLock();
await sm2.triggerEvent('step1');
await sm2.triggerEvent('step2');
await sm2.releaseLock();
```

### Typed Usage

```typescript
import { ProcessBuilder, Statemachine, CallbackCondition } from '@camcima/finita';

interface Order {
  id: number;
  total: number;
  status: string;
}

const canApprove = new CallbackCondition<Order>(
  'canApprove',
  (order) => order.total <= 1000, // order is typed as Order -- no cast needed
);

const process = new ProcessBuilder<Order>('order')
  .addState('pending', { initial: true })
  .addState('approved')
  .addTransition('pending', 'approved', {
    event: 'review',
    condition: canApprove,
  })
  .build();

const order: Order = { id: 1, total: 500, status: 'pending' };
const sm = new Statemachine<Order>(order, process);

const subject = sm.getSubject(); // typed as Order
console.log(subject.total); // 500 -- no cast needed
```
