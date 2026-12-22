# Changelog

## [5.2.0](https://github.com/camcima/finita/compare/v5.1.0...v5.2.0) (2026-12-22)

Fixes from an architecture review of 5.1.0 ([#112](https://github.com/camcima/finita/pull/112)).

If you copied the Redis or PostgreSQL lock adapter from the docs, update your copy: the old examples could leave a lock held after a failed acquire. See [the mutex guide](https://github.com/camcima/finita/blob/main/docs/mutex.md).

### Behavior changes

No API is removed, but these can surface in code that relied on the old behavior:

* an operation rejects with `LockCanNotBeReleasedError` if its lock was released or lost while it ran, including a lock you hold manually; transitions it already committed are not rolled back ([691dd96](https://github.com/camcima/finita/commit/691dd961a918d4bac0800f370f112f699a0b2499))
* `ProcessBuilder` rejects invalid process names with the new `invalidProcessName` code: empty, padded with whitespace, or containing control characters or line breaks ([691dd96](https://github.com/camcima/finita/commit/691dd961a918d4bac0800f370f112f699a0b2499))
* `triggerEvent()`, `checkTransitions()` and `enqueue()` reject a context that is not a `Map`, and `enqueue()` rejects a non-string event name, before anything runs ([691dd96](https://github.com/camcima/finita/commit/691dd961a918d4bac0800f370f112f699a0b2499))
* `addAnd()` and `addOr()` throw on a condition that is already part of a built process ([691dd96](https://github.com/camcima/finita/commit/691dd961a918d4bac0800f370f112f699a0b2499))
* error messages escape bidirectional control characters in names ([691dd96](https://github.com/camcima/finita/commit/691dd961a918d4bac0800f370f112f699a0b2499))

### Features

* add the opt-in `strictSelfTransitions` build option, which rejects automatic self-transitions with the new `automaticSelfTransition` code ([691dd96](https://github.com/camcima/finita/commit/691dd961a918d4bac0800f370f112f699a0b2499))

### Bug Fixes

* keep a lock taken with `acquireLock()` while an operation is running; the operation used to release it when it ended ([691dd96](https://github.com/camcima/finita/commit/691dd961a918d4bac0800f370f112f699a0b2499))
* escape Mermaid syntax in names, so a name can no longer inject transitions, change the diagram's configuration or break parsing; ordinary labels are unchanged ([691dd96](https://github.com/camcima/finita/commit/691dd961a918d4bac0800f370f112f699a0b2499))
* re-check condition names in `build()`, so a composite extended after `addTransition()` cannot carry an invalid name into the process ([691dd96](https://github.com/camcima/finita/commit/691dd961a918d4bac0800f370f112f699a0b2499))

### Documentation

* correct the Redis and PostgreSQL lock adapter examples, and require in the `LockAdapterInterface` contract that a throwing `acquireLock()` does not leave the lock held ([691dd96](https://github.com/camcima/finita/commit/691dd961a918d4bac0800f370f112f699a0b2499))
* explain that a machine must be discarded and reloaded after a failed persist ([691dd96](https://github.com/camcima/finita/commit/691dd961a918d4bac0800f370f112f699a0b2499))

## [5.1.0](https://github.com/camcima/finita/compare/v5.0.0...v5.1.0) (2026-12-04)

Remediation of the second deepsec scan, run on 5.0.0 ([#100](https://github.com/camcima/finita/pull/100), [#102](https://github.com/camcima/finita/pull/102)), plus CI hardening ([#101](https://github.com/camcima/finita/pull/101)).

### Behavior changes

No API is removed, but these can surface in code that relied on the old behavior:

* events enqueued by after-observers are held until the transition's after-phase finishes, and are discarded (reported as `ChainedOperationDiscardedError`) if any after-observer failed, including when `enqueue()` itself throws at a limit ([ad77bab](https://github.com/camcima/finita/commit/ad77bab430d67212ba58f6a8ba35a5b6f8010089))
* `maxChainedOperations` defaults to 1000, so a chain of more than 1000 observer-enqueued operations from one call is cut off ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* `triggerEvent()`, `FilterTransitionByEvent.filter()` and `Factory` state-name detection reject non-string names with `TypeError` ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509)) ([ad77bab](https://github.com/camcima/finita/commit/ad77bab430d67212ba58f6a8ba35a5b6f8010089))
* error messages escape control characters and line breaks in names; messages for ordinary names are unchanged ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* `TransitionLogger` awaits an async logger, so a rejected log call fails the operation instead of becoming an unhandled rejection ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))

### Features

* add `maxChainedOperations` and `ChainedOperationsExceededError`, bounding the total size of a chain of observer-enqueued operations, which `maxChainDepth` alone could not when observers enqueue several events per transition ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* add `ChainedOperationDiscardedError` for events dropped because their transition's after-phase failed ([ad77bab](https://github.com/camcima/finita/commit/ad77bab430d67212ba58f6a8ba35a5b6f8010089))
* recognize errors across the ESM and CommonJS builds: `instanceof FinitaError` uses a shared brand, and the new `isFinitaError()` type guard works for either copy ([ad77bab](https://github.com/camcima/finita/commit/ad77bab430d67212ba58f6a8ba35a5b6f8010089))

### Bug Fixes

* normalize lock adapter replies (a Redis-style `"OK"`/`null` no longer wedges the machine and orphans the lock) and always attempt the release when `isAcquired()` throws ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* never overlap lock acquires and releases: `LockAdapterMutex` waits for an in-flight release or acquire, and an operation waits for the engine's own pending release before acquiring ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* decide the automatic release when the lock is acquired, so `setAutoreleaseLock(false)` from a callback no longer strands the lock ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* report a lock lost mid-operation (released by a callback, or an expired lease) with a clear `LockCanNotBeReleasedError`, without blocking the machine ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* escape names in every error and log message, render functions by name and never by source, and write DOT line breaks as `\n` ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* apply `onMissingState: "throw"` to an empty stored state, and reject non-string state-name detector results ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* copy event metadata into graph edges without invoking `__proto__`, snapshot composite conditions before evaluating them, and treat only a `null` event name as automatic in `FilterStateByTransition` ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* freeze array values in `GraphValidationError.details` ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* make the duplicate state and transition error messages accurate ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))
* end release-notes sections at any level-2 heading ([90c9632](https://github.com/camcima/finita/commit/90c96323b3615f2d8f4b7be384273916ec897509))

### Documentation

* state the lock adapter exclusion rules, and replace the PostgreSQL example with one that holds a dedicated connection per lock ([ad77bab](https://github.com/camcima/finita/commit/ad77bab430d67212ba58f6a8ba35a5b6f8010089))
* fix the curated-release command in CONTRIBUTING ([f6b1731](https://github.com/camcima/finita/commit/f6b1731bc9b54f46b929bfc118d6cb6a63bc9fc1))

## [5.0.0](https://github.com/camcima/finita/compare/v4.3.0...v5.0.0) (2026-12-03)

Remediation of the 2026-12 deepsec scan ([#97](https://github.com/camcima/finita/pull/97)), plus dropping Node.js 20 ([#89](https://github.com/camcima/finita/pull/89)). Upgrade notes: [v4 to v5 migration guide](https://github.com/camcima/finita/blob/main/docs/migration/v4-to-v5.md).

### ⚠ BREAKING CHANGES

* Node.js 20 is no longer supported; the minimum is now Node.js 22 ([dc7018d](https://github.com/camcima/finita/commit/dc7018d515b4fe315e2cfddeeecd919dd200c616))
* `TransitionLogger`'s log context holds names and scalars only — `{ fromState, toState, event, condition, weight, machineName }` — instead of the live state, event and transition objects, which leaked host condition internals into structured logs ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* `ProcessBuilder` rejects state, event and condition names containing control characters or line breaks (tab, `\n`, `\r`, NUL, DEL, NEL, U+2028, U+2029) ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))

### Features

* add `maxChainDepth` and `ChainDepthExceededError`: operations chained by after-observers (such as `onEnter` cycles) are cut off after 100 links instead of looping forever ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* add `EnqueueOptions.ifSameEntry` to skip a chained operation once the machine has committed another transition ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* add opt-in `onMissingState: "throw"` to `Factory`, rejecting subjects with no stored state with the new `MissingStateError` ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* add `DuplicateProcessError`: `addProcess` rejects a different process registered under a taken name ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))

### Bug Fixes

* fire `onEnter` once per entry, not once per pass through a re-entered state ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* share overlapping lock releases, so a racing second release no longer leaves the machine stuck with `LockOwnershipUncertainError` ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* settle the caller's promise, keep draining the queue and avoid an unhandled rejection when a mutex's `isAcquired()` throws during release ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* await an async `setCurrentStateName` inside the lock window, so a database write cannot land after the lock is released ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* fail closed when `MutexInterface.isAcquired()` does not return a boolean, instead of silently skipping the lock ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* reject a re-entrant `whenIdle()` instead of throwing synchronously ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* return a re-iterable snapshot from `getStates()`, and make filter results re-iterable ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* validate `Timeout`'s duration and the subject's last-change date instead of failing silently ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* fold every line break in Mermaid labels and escape `#`, so names cannot inject Mermaid statements ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* decide `WeightTransition` on the weight it validated ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* keep function source code out of diagram labels and log messages ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))
* report what is actually wrong with a subject `StatefulStateNameDetector` rejects, including a non-string stored state ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))

### Documentation

* add the [v4 to v5 migration guide](https://github.com/camcima/finita/blob/main/docs/migration/v4-to-v5.md)
* document the error contract for event observers, and that the operation context `Map` is passed by reference ([42295da](https://github.com/camcima/finita/commit/42295da6483179f62e5a829871df3e0389faa77e))

## [4.3.0](https://github.com/camcima/finita/compare/v4.2.0...v4.3.0) (2026-09-27)

Remediation of the 2026-09 principal architecture review ([#74](https://github.com/camcima/finita/pull/74), [#76](https://github.com/camcima/finita/pull/76)). Full notes: [v4.3.0 release](https://github.com/camcima/finita/releases/tag/v4.3.0).

### Features

* add `LockOwnershipUncertainError`: after a failed release of a held lock, later operations reject instead of running under a lock another worker may now hold ([c7a8ca4](https://github.com/camcima/finita/commit/c7a8ca48dd8a1ec1010821591c612e2e30d71718))

### Bug Fixes

* retry the adapter in `LockAdapterMutex` after an acquire that threw synchronously ([c7a8ca4](https://github.com/camcima/finita/commit/c7a8ca48dd8a1ec1010821591c612e2e30d71718))
* keep synchronous composite conditions inside the re-entrancy check, so a re-entrant later child throws `ReentrancyError` instead of deadlocking ([c7a8ca4](https://github.com/camcima/finita/commit/c7a8ca48dd8a1ec1010821591c612e2e30d71718))
* return a snapshot from `State.getTransitions()`, so callers cannot rewrite the shared graph ([c7a8ca4](https://github.com/camcima/finita/commit/c7a8ca48dd8a1ec1010821591c612e2e30d71718))
* encode transition identity as a JSON tuple, so names containing NUL no longer collide ([c7a8ca4](https://github.com/camcima/finita/commit/c7a8ca48dd8a1ec1010821591c612e2e30d71718))
* contain rejections from async `onReleaseError` and `onChainedOperationError` hooks ([c7a8ca4](https://github.com/camcima/finita/commit/c7a8ca48dd8a1ec1010821591c612e2e30d71718))

### Performance

* dequeue operations in constant time; draining 100k queued operations drops from about 1.3s to about 5ms ([c7a8ca4](https://github.com/camcima/finita/commit/c7a8ca48dd8a1ec1010821591c612e2e30d71718)), closes [#63](https://github.com/camcima/finita/issues/63)

### Documentation

* document persisted-state ownership and the real operation flow ([#76](https://github.com/camcima/finita/issues/76)) ([d9ab220](https://github.com/camcima/finita/commit/d9ab220ae90cf6f8a5a32904c88f858e786c4217))

## [4.2.0](https://github.com/camcima/finita/compare/v4.1.0...v4.2.0) (2026-08-19)

Remediation of the 2026-08 architecture review ([#52](https://github.com/camcima/finita/pull/52)). Full notes: [v4.2.0 release](https://github.com/camcima/finita/releases/tag/v4.2.0).

### Features

* `Factory` accepts a `FactoryStatemachineOptions` template, forwarding engine options to every machine it creates ([f67bb12](https://github.com/camcima/finita/commit/f67bb127134e2f710cc3d9640705c8b2f3108a0c))
* add `LockCanNotBeReleasedError` for a release that fails by returning `false` ([f67bb12](https://github.com/camcima/finita/commit/f67bb127134e2f710cc3d9640705c8b2f3108a0c))
* add `AmbiguousTransitionError.candidates` carrying the competing transitions ([f67bb12](https://github.com/camcima/finita/commit/f67bb127134e2f710cc3d9640705c8b2f3108a0c))

### Bug Fixes

* surface a failed lock release instead of resolving as if the lock were freed ([f67bb12](https://github.com/camcima/finita/commit/f67bb127134e2f710cc3d9640705c8b2f3108a0c))
* guard `whenIdle()` against re-entrant calls that deadlocked the machine ([f67bb12](https://github.com/camcima/finita/commit/f67bb127134e2f710cc3d9640705c8b2f3108a0c))
* share one in-flight acquire in `LockAdapterMutex` ([f67bb12](https://github.com/camcima/finita/commit/f67bb127134e2f710cc3d9640705c8b2f3108a0c))
* return observer snapshots from the accessor methods ([f67bb12](https://github.com/camcima/finita/commit/f67bb127134e2f710cc3d9640705c8b2f3108a0c))

## [4.1.0](https://github.com/camcima/finita/compare/v4.0.0...v4.1.0) (2026-07-10)

### Features

* add maxQueueLength back-pressure option ([83a425b](https://github.com/camcima/finita/commit/83a425b3a18f422e1e6dabdf952e9a5efe153d21))
* add onChainedOperationError sink and document completion boundary ([0d94ddf](https://github.com/camcima/finita/commit/0d94ddf161b1ca195f473574c81116c559508e91))
* add onReleaseError diagnostic hook for lock release failures ([f6058bc](https://github.com/camcima/finita/commit/f6058bcc3bf580022d50ee49cbf08bdfbdc504a9))
* add Statemachine.whenIdle() to await full queue drain ([14d601b](https://github.com/camcima/finita/commit/14d601b46984fd97e307e310478c93646ce2af48))

### Bug Fixes

* freeze State and Transition to match documented immutability ([d466c7d](https://github.com/camcima/finita/commit/d466c7d0a1b27c11e9708e884549cfd6a2a8f489))
* keep ProcessBuilder reusable after a failed build ([457da0c](https://github.com/camcima/finita/commit/457da0c7f4b10c2056dd346684c595d290363965))
* make Statemachine observer attach idempotent ([aeba9db](https://github.com/camcima/finita/commit/aeba9db1f2f5415242f2c3493f229a06cd9e96fd))
* restrict graph rankdir/direction options to valid values ([6607d81](https://github.com/camcima/finita/commit/6607d819954d5e2a1b594ecef5a2538d6911b9c2))
* validate transition weights and WeightTransition epsilon ([98b07b2](https://github.com/camcima/finita/commit/98b07b20f3c39a6e05d61a35ee170c09c6ed1fe2))

## [4.0.0](https://github.com/camcima/finita/compare/v3.0.1...v4.0.0) (2026-06-23)

### Features

* **observer:** expose subject on TransitionFrame; share one frame per transition ([44ae06c](https://github.com/camcima/finita/commit/44ae06c38d9f924fce507064d8938939c40134bc))

### Bug Fixes

* **builder:** detect conflicting weights on duplicate transitions, unify identity key ([fbd571d](https://github.com/camcima/finita/commit/fbd571d7dad7e61fabf03819fcc2e2bd6888baec))
* **builder:** validate state names; unify name rule across state/event/condition ([ac7b38d](https://github.com/camcima/finita/commit/ac7b38d08004444bd467c51a2dbbe17c55d266d8))
* **condition:** timeout throws InvalidSubjectError; allocation-free time check ([4ab8a8e](https://github.com/camcima/finita/commit/4ab8a8ecfc8d84d49e1e2df9dbbd49a397a4b344))
* **event:** pass invoke args to observers; drop racy invokeArgs field; inline Dispatcher ([8bb6581](https://github.com/camcima/finita/commit/8bb6581410c617b94ed7b2ad83725b4d51029c2d))
* **graph:** escape backslashes in DOT/mermaid output; guard event lookup in labels ([2f3fd72](https://github.com/camcima/finita/commit/2f3fd7209244b1aa151b4f44349ebf54c46dbe15))
* **observer:** onEnter fires only for rest states via enqueue ifStateName guard ([726024a](https://github.com/camcima/finita/commit/726024a79a2292757bee3e832fa1d386c3323f9b))
* **observer:** statefulStatusChanger writes to frame.subject; correct factory docs ([d72ce2b](https://github.com/camcima/finita/commit/d72ce2bc7993868b5f2898d837326c8e449b99fd))
* **selector:** make WeightTransition epsilon ties order-independent ([44f30d2](https://github.com/camcima/finita/commit/44f30d2fa01841d2137b3ce3998a93ef4f8ecece))
* **statemachine:** bound automatic loops with maxAutomaticHops instead of first-revisit detection ([16cc1b5](https://github.com/camcima/finita/commit/16cc1b5fbe08c17d78bd3a472c00cc478b94eb29))
* **statemachine:** guard every event observer and transition condition against re-entrancy ([cb80489](https://github.com/camcima/finita/commit/cb80489702d00e57a9adcb381bb4159bd95e06de)), closes [#29](https://github.com/camcima/finita/issues/29)
* **statemachine:** kick runner from EnqueueContext.enqueue; single enqueue path ([7e84451](https://github.com/camcima/finita/commit/7e8445106ab37cfdc476ccbf6dec29f714d91e94))
* **statemachine:** reject (not throw) on re-entrancy; broaden re-entrancy tests ([5ad2514](https://github.com/camcima/finita/commit/5ad251432fe33625f022b4990182619499925d08))
* **statemachine:** reject empty initialStateName instead of silently restarting ([36272aa](https://github.com/camcima/finita/commit/36272aa9375df186e1aca4fa3f2d741349e5d694))
* **statemachine:** settle caller promise only after mutex release completes ([7501123](https://github.com/camcima/finita/commit/7501123521ee53158380589c1fb2c904e4cc4e4c))
* **statemachine:** snapshot observer lists before notifying ([eed53a7](https://github.com/camcima/finita/commit/eed53a75cd6a24b3fca96e8ebe988ce90fd61aa6))
* **statemachine:** surface lock-release failures; guard selector; restore zero-arg callback ([129280b](https://github.com/camcima/finita/commit/129280bbfce9ae87dedbb539a663c3e96e4941c1))
* **statemachine:** throw ReentrancyError on re-entrant trigger instead of deadlocking ([3655026](https://github.com/camcima/finita/commit/3655026be68c485fcd3d5a71b19721451d23403f))
* **statemachine:** validate maxAutomaticHops is a positive integer ([e9a4001](https://github.com/camcima/finita/commit/e9a400180492c63bc36382b4c7ed103444a71bbc))

## [3.0.1](https://github.com/camcima/finita/compare/v3.0.0...v3.0.1) (2026-05-30)

### Features

* **builder:** introduce ProcessBuilder and freeze graph ([d9a9209](https://github.com/camcima/finita/commit/d9a920937371ecf2afb0982f065f9e6c074cda06)), closes [#3](https://github.com/camcima/finita/issues/3) [#5](https://github.com/camcima/finita/issues/5) [#6](https://github.com/camcima/finita/issues/6)
* **builder:** reject empty/whitespace condition names ([0de6159](https://github.com/camcima/finita/commit/0de615935b6b09efc7e0bc2ddc855fe86817803c))
* **builder:** reject whitespace-padded event names; rename code to invalidEventName ([8dbd3a7](https://github.com/camcima/finita/commit/8dbd3a7e0f42e5c5b5aaa496ce8f254438b65439))
* **error:** add AmbiguousTransitionError and retrofit OneOrNoneActiveTransition ([e7028db](https://github.com/camcima/finita/commit/e7028dbd97f9bed58022f0beebad2feb8da04efa))
* **error:** add AutomaticTransitionCycleError and retrofit Statemachine ([821156b](https://github.com/camcima/finita/commit/821156b9b6b76b5853c753488a82494bdee9bb17))
* **error:** add DuplicateTransitionError ([905fc72](https://github.com/camcima/finita/commit/905fc72f5ffc304a35193e5287c28e54b5792caa))
* **error:** add GraphValidationError with typed code ([5027b73](https://github.com/camcima/finita/commit/5027b73194f812eea864b4743f0eb1b1211a1d9f))
* **error:** add InvalidSubjectError and retrofit StatefulStateNameDetector ([2dd9a89](https://github.com/camcima/finita/commit/2dd9a89d9b9729e1f44c04757ab6cccb25df8cad))
* **error:** add ProcessFinalizedError ([e8b82a2](https://github.com/camcima/finita/commit/e8b82a2f788ba6cd25c614de2cae9fb62179dc37))
* **error:** add ProcessNotFoundError and retrofit AbstractNamedProcessDetector ([10e5fd0](https://github.com/camcima/finita/commit/10e5fd017c5591d606a3b1b7142c0fdf63a1a0ff))
* **error:** add StateEventNotFoundError and retrofit State.getEvent ([6db3b6d](https://github.com/camcima/finita/commit/6db3b6d3a065eb7825e3230cf55f912c2075da4d))
* **error:** add StateNotFoundError and retrofit StateCollection.getState ([1a2ac20](https://github.com/camcima/finita/commit/1a2ac20a7186426963b646c510710184e3d03f16))
* **error:** export FinitaError and new error classes from package entry ([84a6c80](https://github.com/camcima/finita/commit/84a6c807181ef621760a5739bed4c5151aaac0cc))
* **error:** introduce FinitaError base; retrofit existing classes with code discriminant ([527be3d](https://github.com/camcima/finita/commit/527be3d15e2d7778a2950a8cc8e6b54ba8e2ab9b))
* **interfaces:** add BeforeTransitionObserver and AfterTransitionObserver ([66a920c](https://github.com/camcima/finita/commit/66a920c83fbab10c888f10d4aa49b116cd659ac6))
* **interfaces:** add StatemachineOptions type ([8c415f9](https://github.com/camcima/finita/commit/8c415f915c141486967e53bdb791f9cd4a703eca))
* **interfaces:** add TransitionFrame and ProposedTransitionFrame ([ab5f8d2](https://github.com/camcima/finita/commit/ab5f8d2c818332fb9bbdf2a5a4796c3b59b1cb69))
* **internal:** add construction key symbol for graph classes ([aa17a1c](https://github.com/camcima/finita/commit/aa17a1c5b0f67acc51e2b8f969c8bb22b22603e8))
* **internal:** add OperationQueue for FIFO Statemachine operations ([7dbb4aa](https://github.com/camcima/finita/commit/7dbb4aad81ebd30f4f95e2b2361ce6a177cc2be5))
* migrate Factory and remove SetupHelper/StateCollectionMerger ([19cdd59](https://github.com/camcima/finita/commit/19cdd59c0e217d57f1fbb8ec6418324614c5596d))
* **observer:** migrate TransitionLogger, StatefulStatusChanger, CallbackObserver to v3 ([af9d082](https://github.com/camcima/finita/commit/af9d0826b3bae76a68d1d65ed922d4d46b16772f))
* **observer:** reborn OnEnterObserver as queueing after-observer ([a76e88a](https://github.com/camcima/finita/commit/a76e88ae13297d4856a6eb2ea6fd46bf9d89e018))
* **statemachine:** rewrite execution engine ([283404b](https://github.com/camcima/finita/commit/283404b14dfa394c5fb8abae2b2da5d448638d5e)), closes [#1](https://github.com/camcima/finita/issues/1) [#4](https://github.com/camcima/finita/issues/4)

### Bug Fixes

* **builder:** correct transition target identity under cycles ([7fbbf90](https://github.com/camcima/finita/commit/7fbbf907f9e70562619bf77d5c2e04ba4bb6b1f4))
* **builder:** point transitions at final State instances ([8444883](https://github.com/camcima/finita/commit/8444883fd69d6b9c5611a26a30ac36248d45ea29))
* **builder:** treat different condition instances as conflicts regardless of name ([8a36af0](https://github.com/camcima/finita/commit/8a36af0d2a03356401e6cf6ae7c77df267337c23)), closes [#6](https://github.com/camcima/finita/issues/6)
* **ci:** pin pnpm to 9.15.0 and ignore basic-ftp dev-only advisory ([7472321](https://github.com/camcima/finita/commit/7472321953889518b95b2a32670639d530256841))
* **graph:** make GraphBuilder.addState idempotent (closes [#14](https://github.com/camcima/finita/issues/14)) ([95800db](https://github.com/camcima/finita/commit/95800dbcafaf0ce9164fad97b714855b6e73843b))
* **mutex:** runoperation honors an already-held mutex ([4d28dad](https://github.com/camcima/finita/commit/4d28dad101edb6abdc69187fc1702398c9491513))
* **security:** override undici to resolve OSV-Scanner vulnerabilities ([7aba9c1](https://github.com/camcima/finita/commit/7aba9c110ae69b0ed81d12a8323faa5df5532b76))
* **statemachine:** event observers fire on event resolution ([5757c23](https://github.com/camcima/finita/commit/5757c23e40cd1ffddc10d6effe7e7b3f1fa54946))

## [2.2.0](https://github.com/camcima/finita/compare/v2.1.0...v2.2.0) (2026-04-06)

### Bug Fixes

* **build:** add ignoreDeprecations for tsup baseUrl TS6 compat ([e5f66dd](https://github.com/camcima/finita/commit/e5f66ddcb5453622b17a172326ba11b403d184dd))
* **deps:** resolve known vulnerabilities in dev dependencies ([fb394d3](https://github.com/camcima/finita/commit/fb394d3011c031ba1088c7334f923dc4e67d7abd))
* drop Node.js 18 from CI matrix ([b6ce0f2](https://github.com/camcima/finita/commit/b6ce0f21c50ffcb1cd14c564154095c6ba1050c3))

### Reverts

* restore vitest v3 and Node.js 18 support ([da591ec](https://github.com/camcima/finita/commit/da591ec05a7e2862f8fe70601bc16dc4440d35b5))

## [2.1.0](https://github.com/camcima/finita/compare/v2.0.0...v2.1.0) (2026-04-04)

### Features

* add dual ESM/CJS build with tsup ([2f390ba](https://github.com/camcima/finita/commit/2f390bace6ca21c1537d3e74a9234abbd8ae7ba5))

### Bug Fixes

* add @types/node for setTimeout in test tsconfig ([e7f174c](https://github.com/camcima/finita/commit/e7f174c5b757eac699d2f36feb3c53489581d82d))

## [2.0.0](https://github.com/camcima/finita/compare/v1.0.0...v2.0.0) (2026-03-25)

### Features

* add TSubject generic parameter for type-safe subject access ([d3ffc3c](https://github.com/camcima/finita/commit/d3ffc3c9bff30d1df6d85c22741d780bccf038be))

## 1.0.0 (2026-03-25)
