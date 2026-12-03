# Upgrading from v4 to v5

v5 has three breaking changes, listed first. The behavior changes after them do not
change any signature, but they can surface in code that relied on the old behavior —
usually as an error that used to be silent. New opt-in features come last.

---

## Breaking changes

### 1. Node.js 22 or later is required

**What changed:** `engines.node` is now `>=22.0.0`. Node.js 20 reached end of life and
is no longer tested.

**Migration:** Run on Node.js 22 or 24.

### 2. `TransitionLogger` logs names, not live graph objects

**What changed:** The context object passed to `LoggerInterface.log()` holds names and
scalars only:

```ts
// v4
{ fromState: State, toState: State, event: Event | null, transition: Transition, machineName }

// v5
{
  fromState: string,
  toState: string,
  event: string | null,
  condition: string | null,
  weight: number,
  machineName: string | null,
}
```

The log message itself is unchanged.

**Why:** A structured logger that serializes its context (the documented pino adapter
spreads it) walked into the transition's host-supplied condition instance and logged
its own fields — API tokens included — on every transition.

**Migration:** Code that read properties of the old objects from the log context
(`context.toState.getName()`, `context.transition.getWeight()`, …) should read the
new fields instead (`context.toState`, `context.weight`). To log the subject or other
details, attach your own `AfterTransitionObserver`.

### 3. Names may not contain control characters or line breaks

**What changed:** `ProcessBuilder` rejects state, event and condition names that
contain C0 control characters (tab, `\n`, `\r`, NUL, …), DEL, C1 control characters
(including NEL, U+0085), U+2028 or U+2029. It throws `GraphValidationError` with the
existing codes `invalidStateName`, `invalidEventName` and `invalidConditionName`.
Interior spaces, punctuation and non-ASCII letters are still accepted.

**Why:** Names flow into Mermaid and DOT output, error messages and log lines, where a
line break can forge content and a NUL can truncate it.

**Migration:** Rename any such state, event or condition. Names built from data should
be normalized before they reach `ProcessBuilder`.

---

## Behavior changes

### 4. Operations chained by after-observers are limited to 100 links

**What changed:** Every operation enqueued with `EnqueueContext.enqueue()` (including
the ones `OnEnterObserver` enqueues) is one link deeper than the operation whose
transition fired the observer. A link deeper than `maxChainDepth` (default `100`) is
rejected with `ChainDepthExceededError`, reported through `onChainedOperationError`.

**Why:** Observers that enqueue each other in a cycle — two states whose `onEnter`
transitions lead back to each other — looped forever and starved the event loop.
Neither `maxAutomaticHops` nor `maxQueueLength` could stop them.

**Migration:** Nothing, unless you deliberately chain more than 100 operations; then
raise `maxChainDepth`.

### 5. `onEnter` fires once per entry

**What changed:** A state left and re-entered several times within one operation (a
retry loop through automatic transitions) fires `onEnter` once, for the entry the
machine comes to rest in. v4 fired it once per pass.

**Migration:** If you counted on one `onEnter` per pass, trigger that work from an
`AfterTransitionObserver`, which still runs for every committed transition.

### 6. An async `setCurrentStateName` is awaited

**What changed:** `StatefulInterface.setCurrentStateName` now returns
`MaybePromise<void>`, and `StatefulStatusChanger` returns its promise to the engine.
`await sm.triggerEvent(...)` therefore waits for an async write, and the lock is held
until it finishes. A rejected write now rejects the caller's promise, like any
after-observer error; the transition stays committed. v4 dropped the promise, so the
write could land after the lock was released.

**Migration:** Nothing for synchronous setters. Existing implementations still compile.

### 7. Stricter validation that used to fail silently

Each of these now throws where v4 accepted bad input and misbehaved quietly:

| API                                       | v5 behavior                                                                                                                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `new Timeout(timeoutMs)`                  | `RangeError` unless `timeoutMs` is a non-negative finite number (v4: a negative value passed immediately, `NaN` never passed)                                               |
| `Timeout` evaluation                      | `InvalidSubjectError` when `getLastStateHasChangedDate()` returns anything but a valid `Date` (v4: an Invalid Date disabled the guard forever)                              |
| `AbstractNamedProcessDetector.addProcess` | `DuplicateProcessError` when a different process is already registered under the name (v4: silently replaced it). Re-registering the same instance is still a no-op         |
| `MutexInterface.isAcquired()`             | Must return a boolean synchronously; anything else makes the operation reject with `TypeError` (v4: a Promise was truthy, so locking was silently skipped)                  |
| `StatefulStateNameDetector`               | `InvalidSubjectError` when `getCurrentStateName()` returns a non-string other than `null`/`undefined`, or when the subject is not an object; the error now says what it got |
| Re-entrant `whenIdle()`                   | Returns a rejected promise instead of throwing synchronously, matching `triggerEvent()`                                                                                     |

### 8. Smaller observable changes

- **`getStates()` returns an array snapshot** instead of a one-shot iterator, and the
  filters' results can be iterated more than once. The declared type is still
  `Iterable<StateInterface>`.
- **Mermaid output** folds every line break in labels to `/` and writes `#` as
  `#35;`. Snapshot tests of `toMermaid()` output may need updating.
- **Overlapping lock releases share one release.** Two overlapping `releaseLock()`
  calls (or a manual call racing an operation's automatic release) no longer leave the
  machine stuck with `LockOwnershipUncertainError`.
- **A mutex whose `isAcquired()` throws during a release** is treated as still holding
  the lock, so later operations reject with `LockOwnershipUncertainError` until a
  release succeeds.
- **`StatefulStateNameDetector` returns `null`** (not `undefined`) when the subject has
  no stored state.

---

## New, opt-in

- **`maxChainDepth`** (`StatemachineOptions`) and **`ChainDepthExceededError`** — see 4.
- **`EnqueueOptions.ifSameEntry`** — pass `{ ifSameEntry: true }` as the fourth
  argument of `EnqueueContext.enqueue()` to skip the op if the machine has committed
  any transition since the one that enqueued it.
- **`onMissingState: "throw"`** (`FactoryStatemachineOptions`) and
  **`MissingStateError`** — reject subjects whose state-name detector returns `null`
  or `undefined`, instead of starting them in the initial state. The default,
  `"initial"`, keeps the v4 behavior.
- **`DuplicateProcessError`** — see 7.
- **`InvalidSubjectError`** accepts an optional third `detail` argument for members
  that exist but return the wrong thing.

## Unchanged, now documented

- The operation context `Map` passed to `triggerEvent()`/`checkTransitions()` is still
  passed by reference and read when the operation runs. Do not mutate or reuse it
  while the operation is queued.
- Event observers (commands attached with `event.attach()`) run before any guard; the
  first one that throws stops the rest and rejects the operation, and a retry runs
  them all again. See [Timing and errors](../observers.md#timing-and-errors).
