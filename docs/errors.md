# Errors

Custom error classes thrown by the state machine.

Names in error messages are quoted with JSON-style escaping: control characters and line breaks appear as escapes such as `\n` or `\u2028`, so a name that arrives at runtime (an event passed to `triggerEvent()`, a stored state name, a detected process name) cannot forge or truncate a log line. Ordinary names read as before, for example `"draft"`. The error's own properties (`eventName`, `stateName`, …) hold the original, unescaped values.

## Table of Contents

- [FinitaError](#finitaerror)
- [WrongEventForStateError](#wrongeventforstateerror)
- [LockCanNotBeAcquiredError](#lockcannotbeacquirederror)
- [LockCanNotBeReleasedError](#lockcannotbereleasederror)
- [LockOwnershipUncertainError](#lockownershipuncertainerror)
- [DuplicateStateError](#duplicatestateerror)
- [DuplicateProcessError](#duplicateprocesserror)
- [ProcessFinalizedError](#processfinalizederror)
- [GraphValidationError](#graphvalidationerror)
- [DuplicateTransitionError](#duplicatetransitionerror)
- [StateNotFoundError](#statenotfounderror)
- [StateEventNotFoundError](#stateeventnotfounderror)
- [ProcessNotFoundError](#processnotfounderror)
- [InvalidSubjectError](#invalidsubjecterror)
- [AmbiguousTransitionError](#ambiguoustransitionerror)
- [AutomaticTransitionCycleError](#automatictransitioncycleerror)
- [ChainDepthExceededError](#chaindepthexceedederror)
- [ChainedOperationsExceededError](#chainedoperationsexceedederror)
- [ChainedOperationDiscardedError](#chainedoperationdiscardederror)
- [MissingStateError](#missingstateerror)
- [ReentrancyError](#reentrancyerror)

---

## WrongEventForStateError

**Import:** `import { WrongEventForStateError } from '@camcima/finita'`

Thrown when `triggerEvent()` is called with an event name that doesn't exist on the current state.

### Properties

| Property    | Type     | Description                                                      |
| ----------- | -------- | ---------------------------------------------------------------- |
| `stateName` | `string` | The name of the state that doesn't have the event                |
| `eventName` | `string` | The event name that was triggered                                |
| `message`   | `string` | `'Current state "{stateName}" doesn't have event "{eventName}"'` |
| `name`      | `string` | `'WrongEventForStateError'`                                      |

### Example

```typescript
import { WrongEventForStateError } from '@camcima/finita';

try {
  await statemachine.triggerEvent('nonexistent');
} catch (error) {
  if (error instanceof WrongEventForStateError) {
    console.log(`State "${error.stateName}" doesn't support "${error.eventName}"`);
    // Show available events:
    console.log('Available events:', statemachine.getCurrentState().getEventNames());
  }
}
```

### When It's Thrown

This error is thrown by `Statemachine.dispatchEvent()` when the current state does not have the requested event. Check `state.hasEvent(name)` before triggering to avoid this error:

```typescript
if (statemachine.getCurrentState().hasEvent('approve')) {
  await statemachine.triggerEvent('approve');
} else {
  console.log('Cannot approve from this state');
}
```

---

## LockCanNotBeAcquiredError

**Import:** `import { LockCanNotBeAcquiredError } from '@camcima/finita'`

Thrown when the state machine cannot acquire its lock before processing an event or checking transitions.

### Properties

| Property  | Type     | Description                   |
| --------- | -------- | ----------------------------- |
| `message` | `string` | `'Lock can not be acquired!'` |

### Example

```typescript
import { LockCanNotBeAcquiredError } from '@camcima/finita';

try {
  await statemachine.triggerEvent('process');
} catch (error) {
  if (error instanceof LockCanNotBeAcquiredError) {
    console.log('State machine is locked -- another operation is in progress');
    // Retry later or queue the event
  }
}
```

### When It's Thrown

This error is thrown when:

- `triggerEvent()` is called but the mutex `acquireLock()` returns `false`
- `checkTransitions()` is called but the mutex `acquireLock()` returns `false`

With the default `NullMutex`, this error is never thrown because `acquireLock()` always returns `true`. It only occurs when using a real locking mechanism (e.g., `LockAdapterMutex`) and the lock is held by another process.

---

## LockCanNotBeReleasedError

**Import:** `import { LockCanNotBeReleasedError } from '@camcima/finita'`

Thrown when the mutex reports a failed release by returning `false` — the failure signal `MutexInterface` and `LockAdapterInterface` define (a PostgreSQL advisory unlock that returns `false`, a Redis `DEL` that removed nothing).

### Properties

| Property  | Type     | Description                                                                             |
| --------- | -------- | --------------------------------------------------------------------------------------- |
| `code`    | `string` | `'lockCanNotBeReleased'`                                                                |
| `message` | `string` | `'Lock can not be released! releaseLock() returned false; the lock may still be held.'` |

### When It's Thrown

After a top-level operation completes, the engine releases the lock it acquired. If that release fails — whether the mutex **throws** or **returns `false`** — the failure is reported to `onReleaseError`, and:

- if the operation itself succeeded, the caller's promise rejects with the release error, because the lock may still be held;
- if the operation itself failed, the caller's promise rejects with the **operation** error (the release error is not masked over it) and `onReleaseError` is the only place the release failure appears.

A failed release must never be mistaken for a successful one: the engine skips acquisition when the mutex reports it is already held, so a silently stuck lock would let every later operation piggyback on it and never release it.

Both diagnostic hooks, `onReleaseError` and `onChainedOperationError`, may be async. The engine does not await them, and it swallows both a synchronous throw and a rejection of the returned promise, so an unavailable logging backend can neither change the operation's outcome nor surface as an unhandled rejection.

`Statemachine.releaseLock()` (manual lock management) reports failures through `onReleaseError` but does **not** throw, preserving its `Promise<void>` contract. Inspect `isLockAcquired()` to confirm the lock was freed.

```typescript
const sm = new Statemachine(order, process, {
  mutex,
  onReleaseError: (error) => logger.error('lock release failed', { error }),
});
```

---

## LockOwnershipUncertainError

**Import:** `import { LockOwnershipUncertainError } from '@camcima/finita'`

Rejects an operation because an earlier release of a held lock failed. The machine cannot tell whether the unlock happened, so it refuses to run further work on its old ownership flag.

### Properties

| Property | Type      | Description                                     |
| -------- | --------- | ----------------------------------------------- |
| `code`   | `string`  | `'lockOwnershipUncertain'`                      |
| `cause`  | `unknown` | The release failure that made ownership unclear |

### When It's Thrown

Every operation queued behind, chained from, or started after a failed release of a held lock rejects with this error until a manual `Statemachine.releaseLock()` succeeds. If that release cannot succeed, discard the machine and rebuild it from persisted state. See [Release Error Behavior](mutex.md#release-error-behavior) for the full recovery procedure.

---

## DuplicateStateError

**Import:** `import { DuplicateStateError } from '@camcima/finita'`

Thrown by `ProcessBuilder.addState()` when a state with the same name has already been declared on that builder.

### Properties

| Property    | Type     | Description                                                         |
| ----------- | -------- | ------------------------------------------------------------------- |
| `stateName` | `string` | The duplicate state name                                            |
| `message`   | `string` | `'A state named "{stateName}" is already declared in this process'` |
| `name`      | `string` | `'DuplicateStateError'`                                             |

### Example

```typescript
import { DuplicateStateError, ProcessBuilder } from '@camcima/finita';

try {
  new ProcessBuilder('example').addState('open', { initial: true }).addState('open'); // Duplicate name — throws
} catch (error) {
  if (error instanceof DuplicateStateError) {
    console.log(`Duplicate state: "${error.stateName}"`);
  }
}
```

### When It's Thrown

- `ProcessBuilder.addState()` is called with a name that was already declared

---

## DuplicateProcessError

**Import:** `import { DuplicateProcessError } from '@camcima/finita'`

Thrown by `AbstractNamedProcessDetector.addProcess()` when a **different** process is already registered under the same name. Silently replacing it would swap the workflow graph for every subject routed to that name. Registering the same instance again is a no-op.

### Properties

| Property      | Type                 | Description                    |
| ------------- | -------------------- | ------------------------------ |
| `code`        | `"duplicateProcess"` | Discriminator                  |
| `processName` | `string`             | The name that is already taken |
| `name`        | `string`             | `'DuplicateProcessError'`      |

---

## ProcessFinalizedError

**Import:** `import { ProcessFinalizedError } from '@camcima/finita'`

Thrown when `ProcessBuilder.build()` is called more than once on the same builder instance. A builder is single-use: once `build()` succeeds, the builder is finalized and all further mutations or build calls are rejected.

### Properties

| Property      | Type     | Description                                              |
| ------------- | -------- | -------------------------------------------------------- |
| `processName` | `string` | The name of the finalized process                        |
| `message`     | `string` | Contains the process name and a description of the error |
| `name`        | `string` | `'ProcessFinalizedError'`                                |

### Example

```typescript
import { ProcessBuilder, ProcessFinalizedError } from '@camcima/finita';

const builder = new ProcessBuilder('workflow')
  .addState('start', { initial: true })
  .addState('end')
  .addTransition('start', 'end', { event: 'finish' });

const process = builder.build(); // OK

try {
  builder.build(); // Throws — builder already finalized
} catch (error) {
  if (error instanceof ProcessFinalizedError) {
    console.log(`Builder for "${error.processName}" was already used`);
  }
}
```

---

## GraphValidationError

**Import:** `import { GraphValidationError } from '@camcima/finita'`

Thrown by `ProcessBuilder.build()` when the declared graph has a structural problem. The `code` property identifies the specific violation.

### Properties

| Property  | Type                      | Description                                            |
| --------- | ------------------------- | ------------------------------------------------------ |
| `code`    | `GraphValidationCode`     | A machine-readable code identifying the violation type |
| `details` | `Record<string, unknown>` | Additional context (state names, etc.)                 |
| `message` | `string`                  | Human-readable description including the code          |
| `name`    | `string`                  | `'GraphValidationError'`                               |

### `GraphValidationCode` values

| Code                      | When                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| `missingInitialState`     | No state was declared with `{ initial: true }`                                                 |
| `multipleInitialStates`   | More than one state declared with `{ initial: true }`                                          |
| `unknownTarget`           | A transition's `toState` name was never passed to `addState`                                   |
| `unknownSource`           | A transition's `fromState` name was never passed to `addState`                                 |
| `invalidProcessName`      | `new ProcessBuilder` was called with a name that breaks the [name rules](core.md#name-rules)   |
| `automaticSelfTransition` | An automatic transition leads from a state to itself (only with `strictSelfTransitions: true`) |
| `invalidStateName`        | `addState` was called with a name that breaks the [name rules](core.md#name-rules)             |
| `invalidEventName`        | `addTransition` was called with an event name that breaks the name rules                       |
| `invalidConditionName`    | `addTransition` was called with a condition whose `getName()` breaks the name rules            |
| `orphanState`             | Unreachable state found (only when `strictOrphans: true`)                                      |

### Example

```typescript
import { ProcessBuilder, GraphValidationError } from '@camcima/finita';

try {
  new ProcessBuilder('bad')
    .addState('start', { initial: true })
    .addTransition('start', 'nonexistent', { event: 'go' }) // unknown target
    .build();
} catch (error) {
  if (error instanceof GraphValidationError) {
    console.log(error.code); // 'unknownTarget'
    console.log(error.details); // { fromState: 'start', toState: 'nonexistent', eventName: 'go' }
  }
}
```

---

## DuplicateTransitionError

**Import:** `import { DuplicateTransitionError } from '@camcima/finita'`

Thrown by `ProcessBuilder.build()` when two `addTransition` calls describe the same `(fromState, event, toState)` triple but reference **different condition object instances**, regardless of whether the conditions share a `getName()` value. Declaring the same transition twice with the **same condition reference** is silently deduplicated (idempotent re-declaration); declaring it with two different references is treated as conflicting logic, since the library cannot introspect callable bodies to compare them. See [Condition Identity for Deduplication](conditions.md#condition-identity-for-deduplication) for the rationale.

### Properties

| Property   | Type                          | Description                                    |
| ---------- | ----------------------------- | ---------------------------------------------- |
| `conflict` | `DuplicateTransitionConflict` | Object describing the conflicting declarations |
| `message`  | `string`                      | Human-readable description of the conflict     |
| `name`     | `string`                      | `'DuplicateTransitionError'`                   |

### `DuplicateTransitionConflict` shape

```typescript
interface DuplicateTransitionConflict {
  fromState: string;
  toState: string;
  eventName: string | null;
  existingConditionName: string | null;
  newConditionName: string | null;
}
```

### Example

```typescript
import { ProcessBuilder, DuplicateTransitionError, CallbackCondition } from '@camcima/finita';

const c1 = new CallbackCondition('conditionA', () => true);
const c2 = new CallbackCondition('conditionB', () => false);

try {
  new ProcessBuilder('conflict')
    .addState('draft', { initial: true })
    .addState('submitted')
    .addTransition('draft', 'submitted', { event: 'submit', condition: c1 })
    .addTransition('draft', 'submitted', { event: 'submit', condition: c2 }) // conflict!
    .build();
} catch (error) {
  if (error instanceof DuplicateTransitionError) {
    console.log(error.conflict.fromState); // 'draft'
    console.log(error.conflict.existingConditionName); // 'conditionA'
    console.log(error.conflict.newConditionName); // 'conditionB'
  }
}
```

---

## FinitaError

**Import:** `import { FinitaError, isFinitaError } from '@camcima/finita'`

Abstract base class for every error thrown by `@camcima/finita`. Every typed
error class in this document extends `FinitaError`. Use `instanceof FinitaError`
(or the `isFinitaError(err)` type guard) to catch any library-thrown error in
one branch, then tell errors apart by `err.code`.

**Two copies of the library.** The package ships separate ESM and CommonJS
builds, and an application can load both, for example when an ESM dependency
imports the library and your CommonJS code `require`s it. Each copy defines
its own classes. `instanceof FinitaError` and `isFinitaError()` still
recognize errors from either copy, through a shared brand. Subclass checks
such as `instanceof WrongEventForStateError` only match errors from the same
copy, so switch on `err.code` instead, as below.

### Properties

| Property  | Type     | Description                                                    |
| --------- | -------- | -------------------------------------------------------------- |
| `code`    | `string` | Discriminator unique to each subclass (e.g. `"stateNotFound"`) |
| `message` | `string` | Human-readable description                                     |
| `name`    | `string` | The subclass name                                              |

### Example

```typescript
import { isFinitaError } from '@camcima/finita';

try {
  await statemachine.triggerEvent('go');
} catch (err) {
  if (isFinitaError(err)) {
    switch (err.code) {
      case 'wrongEventForState':
        /* ... */ break;
      case 'automaticTransitionCycle':
        /* ... */ break;
      default: /* ... */
    }
  } else {
    throw err;
  }
}
```

---

## StateNotFoundError

**Import:** `import { StateNotFoundError } from '@camcima/finita'`

Thrown by `StateCollection.getState(name)` when no state with that name exists.

### Properties

| Property          | Type                | Description                              |
| ----------------- | ------------------- | ---------------------------------------- |
| `code`            | `"stateNotFound"`   | Discriminator                            |
| `stateName`       | `string`            | The name that was looked up              |
| `availableStates` | `readonly string[]` | Names that are present in the collection |
| `name`            | `string`            | `'StateNotFoundError'`                   |

---

## StateEventNotFoundError

**Import:** `import { StateEventNotFoundError } from '@camcima/finita'`

Thrown by `State.getEvent(name)` when the named event is not declared on the state.

### Properties

| Property    | Type                   | Description                       |
| ----------- | ---------------------- | --------------------------------- |
| `code`      | `"stateEventNotFound"` | Discriminator                     |
| `stateName` | `string`               | The state being queried           |
| `eventName` | `string`               | The event name that was looked up |
| `name`      | `string`               | `'StateEventNotFoundError'`       |

---

## ProcessNotFoundError

**Import:** `import { ProcessNotFoundError } from '@camcima/finita'`

Thrown by `AbstractNamedProcessDetector.detectProcess(subject)` when no process matches the detected name.

### Properties

| Property             | Type                | Description                                   |
| -------------------- | ------------------- | --------------------------------------------- |
| `code`               | `"processNotFound"` | Discriminator                                 |
| `processName`        | `string`            | The process name that was detected            |
| `availableProcesses` | `readonly string[]` | Names of processes registered on the detector |
| `name`               | `string`            | `'ProcessNotFoundError'`                      |

---

## InvalidSubjectError

**Import:** `import { InvalidSubjectError } from '@camcima/finita'`

Thrown by `StatefulStateNameDetector.detectCurrentStateName(subject)` and by the `Timeout` condition when the subject does not satisfy the expected interface. When a required member is missing, `missingMembers` lists it. When the problem is something else — the subject is not an object at all (`null`, a string, …), or (for `Timeout`) `getLastStateHasChangedDate()` does not return a valid `Date` — `missingMembers` is empty and the message names the problem.

### Properties

| Property            | Type                | Description                                         |
| ------------------- | ------------------- | --------------------------------------------------- |
| `code`              | `"invalidSubject"`  | Discriminator                                       |
| `expectedInterface` | `string`            | Name of the interface the subject failed to satisfy |
| `missingMembers`    | `readonly string[]` | Method/property names that were absent              |
| `name`              | `string`            | `'InvalidSubjectError'`                             |

---

## AmbiguousTransitionError

**Import:** `import { AmbiguousTransitionError } from '@camcima/finita'`

Thrown by `OneOrNoneActiveTransition.selectTransition(transitions)` when more than one transition is simultaneously active.

### Properties

| Property      | Type                                      | Description                           |
| ------------- | ----------------------------------------- | ------------------------------------- |
| `code`        | `"ambiguousTransition"`                   | Discriminator                         |
| `activeCount` | `number`                                  | How many transitions were active      |
| `candidates`  | `readonly AmbiguousTransitionCandidate[]` | The competing transitions (see below) |
| `name`        | `string`                                  | `'AmbiguousTransitionError'`          |

### `AmbiguousTransitionCandidate` shape

Each candidate describes one of the simultaneously-active transitions, which is what you need to resolve the ambiguity — a count alone does not identify the culprits. The candidates are also rendered into the error message.

```typescript
interface AmbiguousTransitionCandidate {
  targetStateName: string;
  eventName: string | null; // null for automatic transitions
  conditionName: string | null;
  weight: number;
}
```

```typescript
try {
  await sm.triggerEvent('submit');
} catch (error) {
  if (error instanceof AmbiguousTransitionError) {
    // e.g. ['approved', 'rejected'] — both guards passed
    console.log(error.candidates.map((c) => c.targetStateName));
  }
}
```

---

## AutomaticTransitionCycleError

**Import:** `import { AutomaticTransitionCycleError } from '@camcima/finita'`

Thrown by `Statemachine` when the number of consecutive automatic (eventless) transitions in a single operation exceeds the `maxAutomaticHops` limit (default `100`). This guards against genuinely non-terminating automatic loops while still allowing legitimate bounded loops such as condition-terminated retry cycles.

**Partial-commit caveat:** any transitions already committed before the limit was hit are **not** rolled back. Observers (e.g. persistence layers) attached to those hops will have already fired.

Concretely, the error is thrown on the automatic hop _after_ `maxAutomaticHops` automatic transitions have already committed (the check is `> maxAutomaticHops`). To allow a longer but still bounded loop, pass a higher limit: `new Statemachine(subject, process, { maxAutomaticHops: 500 })`. The value must be a positive integer; constructing a `Statemachine` with a value below `1` (or a non-integer) throws a `RangeError`.

### Properties

| Property    | Type                         | Description                                           |
| ----------- | ---------------------------- | ----------------------------------------------------- |
| `code`      | `"automaticTransitionCycle"` | Discriminator                                         |
| `stateName` | `string`                     | The last target state when the hop limit was exceeded |
| `hopLimit`  | `number`                     | The `maxAutomaticHops` value that was exceeded        |
| `name`      | `string`                     | `'AutomaticTransitionCycleError'`                     |

---

## ChainDepthExceededError

**Import:** `import { ChainDepthExceededError } from '@camcima/finita'`

Rejects an operation chained via `EnqueueContext.enqueue()` when the chain it belongs to is longer than the `maxChainDepth` limit (default `100`). A chain starts with a caller's `triggerEvent()` / `checkTransitions()`; every operation an after-observer enqueues is one link deeper than the operation whose transition fired the observer. The first chained operation has depth `1`.

This is the guard against after-observers that enqueue each other in a cycle — for example two states whose `onEnter` transitions lead back to each other. `maxAutomaticHops` cannot catch that (each link is a separate operation driven by a named event) and neither can `maxQueueLength` (each link enqueues exactly one successor, so at most one operation is ever pending).

Chained operations are not awaited by any caller, so this error reaches you through the `onChainedOperationError` hook. The chain stops at the rejected operation; the machine stays usable.

**Partial-commit caveat:** transitions committed by earlier links of the chain are **not** rolled back.

To allow a longer but still bounded chain, pass a higher limit: `new Statemachine(subject, process, { maxChainDepth: 500 })`. The value must be a positive integer; constructing a `Statemachine` with a value below `1` (or a non-integer) throws a `RangeError`.

### Properties

| Property     | Type                   | Description                                 |
| ------------ | ---------------------- | ------------------------------------------- |
| `code`       | `"chainDepthExceeded"` | Discriminator                               |
| `eventName`  | `string \| null`       | The event of the rejected chained operation |
| `depthLimit` | `number`               | The `maxChainDepth` value that was exceeded |
| `name`       | `string`               | `'ChainDepthExceededError'`                 |

---

## ChainedOperationsExceededError

**Import:** `import { ChainedOperationsExceededError } from '@camcima/finita'`

Thrown by `EnqueueContext.enqueue()` when the operations chained from one caller-started `triggerEvent()` / `checkTransitions()` call would exceed `maxChainedOperations` (default `1000`). Every operation descending from that call counts, however deep.

`maxChainDepth` limits how deep a chain goes, but not how wide: an after-observer that enqueues two events per transition doubles the work at every level, so a chain within the depth limit can still grow without bound. This limit caps its total size.

Like `QueueLimitExceededError`, the error is thrown into the enqueuing after-observer's error path: the enqueuing operation rejects even though its own transition committed. If that operation was itself chained, the rejection reaches you through `onChainedOperationError`. Each caller-started operation gets its own budget.

**Partial-commit caveat:** transitions committed by the chain before the limit was hit are **not** rolled back.

To allow a larger but still bounded chain, pass a higher limit: `new Statemachine(subject, process, { maxChainedOperations: 10_000 })`. The value must be a positive integer; constructing a `Statemachine` with a value below `1` (or a non-integer) throws a `RangeError`.

### Properties

| Property         | Type                          | Description                                   |
| ---------------- | ----------------------------- | --------------------------------------------- |
| `code`           | `"chainedOperationsExceeded"` | Discriminator                                 |
| `eventName`      | `string`                      | The event whose enqueue was refused           |
| `operationLimit` | `number`                      | The `maxChainedOperations` value that was hit |
| `name`           | `string`                      | `'ChainedOperationsExceededError'`            |

---

## ChainedOperationDiscardedError

**Import:** `import { ChainedOperationDiscardedError } from '@camcima/finita'`

Reported through `onChainedOperationError` for an event an after-observer enqueued during a transition whose after-phase failed — another after-observer of the same transition threw, for example because persisting the new state failed, or `enqueue()` itself threw because a limit was reached.

Events enqueued during the after-phase are held until every after-observer has run. When one of them fails, the caller's promise rejects and the operation's automatic transitions stop; discarding the held events keeps the chain from continuing past a transition the caller was told failed. The transition itself stays committed, as after-observer errors never roll back.

### Properties

| Property    | Type                          | Description                                                                 |
| ----------- | ----------------------------- | --------------------------------------------------------------------------- |
| `code`      | `"chainedOperationDiscarded"` | Discriminator                                                               |
| `eventName` | `string`                      | The discarded event                                                         |
| `cause`     | `unknown`                     | The after-observer error (an `AggregateError` when several observers threw) |
| `name`      | `string`                      | `'ChainedOperationDiscardedError'`                                          |

---

## MissingStateError

**Import:** `import { MissingStateError } from '@camcima/finita'`

Thrown by `Factory.createStatemachine()` when the factory was created with `onMissingState: "throw"` and its state-name detector returned `null`, `undefined` or an empty string for the subject. Treat it as a data-integrity signal: the subject should have a persisted state but has none. With the default `onMissingState: "initial"`, the machine starts in the initial state instead. See [Missing persisted state](factory.md#missing-persisted-state).

### Properties

| Property      | Type             | Description                           |
| ------------- | ---------------- | ------------------------------------- |
| `code`        | `"missingState"` | Discriminator                         |
| `processName` | `string`         | The process the subject was routed to |
| `name`        | `string`         | `'MissingStateError'`                 |

---

## ReentrancyError

**Import:** `import { ReentrancyError } from '@camcima/finita'`

Rejects the promise returned by `triggerEvent()` / `checkTransitions()` / `whenIdle()` when any of them is called from inside an observer, condition, or transition selector of the **same** `Statemachine` — before the callback's first `await`. Awaiting such a call would deadlock permanently: the machine runs one operation at a time, and the runner is blocked waiting for your callback to finish. (`whenIdle()` is guarded for the same reason: the machine cannot reach idle while the runner is blocked on that very callback.)

**Detection scope:** only the _synchronous portion_ of a callback is guarded. A re-entrant call made **after** a prior `await` inside the callback cannot be detected (that would require Node-only `AsyncLocalStorage`) and will still deadlock silently. Keep re-entrant calls out of callbacks entirely.

**Note:** the error surfaces as a promise _rejection_, not a synchronous throw. A fire-and-forget `void sm.triggerEvent(...)` from inside a synchronous callback therefore becomes an **unhandled promise rejection** — see the alternatives below.

**Alternatives:**

- In an after-observer, use the `EnqueueContext` passed to `notify()` to chain events safely.
- In other callbacks (before-observers, conditions, selectors), defer the call out of the synchronous path: `queueMicrotask(() => void sm.triggerEvent("next"))`.

### Properties

| Property  | Type           | Description                                            |
| --------- | -------------- | ------------------------------------------------------ |
| `code`    | `"reentrancy"` | Discriminator                                          |
| `message` | `string`       | Names the offending call and explains the alternatives |
| `name`    | `string`       | `'ReentrancyError'`                                    |
