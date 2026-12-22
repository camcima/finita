# Mutex / Locking

The mutex system provides concurrency control for the state machine. It prevents concurrent event processing from corrupting state.

All mutexes implement `MutexInterface`:

```typescript
import type { MaybePromise } from '@camcima/finita';
// MaybePromise<T> = T | Promise<T>

interface MutexInterface {
  acquireLock(): MaybePromise<boolean>;
  releaseLock(): MaybePromise<boolean>;
  isAcquired(): boolean;
  isLocked(): MaybePromise<boolean>;
}
```

`isAcquired()` reports whether **this mutex instance** holds the lock and must return a boolean **synchronously**. The engine skips acquisition whenever it is truthy, so an async implementation (a Promise is always truthy) would silently disable locking; instead, a non-boolean result makes the operation reject with a `TypeError` before anything runs. Use `isLocked()` to ask whether anyone holds the lock.

## Table of Contents

- [NullMutex](#nullmutex)
- [LockAdapterMutex](#lockadaptermutex)
- [MutexFactory](#mutexfactory)
- [LockAdapterInterface](#lockadapterinterface)
- [Locks and persisted state](#locks-and-persisted-state)
- [Custom Lock Adapters](#custom-lock-adapters)

---

## NullMutex

**Import:** `import { NullMutex } from '@camcima/finita'`

A no-op mutex that always succeeds. This is the default mutex used by the state machine.

### What It Does

- `acquireLock()` always returns `true` (returns `boolean` directly, which satisfies `MaybePromise<boolean>`)
- `releaseLock()` always returns `true` (returns `boolean` directly)
- `isLocked()` always returns `false` (returns `boolean` directly)
- Tracks acquired state locally (but has no actual locking mechanism)

### Constructor

```typescript
new NullMutex();
```

### When to Use

- Single-threaded environments
- When you don't need concurrency control
- During development and testing

This is the default -- you don't need to specify it:

```typescript
// Both are equivalent:
const sm = new Statemachine(subject, process);
const sm = new Statemachine(subject, process, { mutex: new NullMutex() });
```

---

## LockAdapterMutex

**Import:** `import { LockAdapterMutex } from '@camcima/finita'`

A mutex that delegates to a `LockAdapterInterface` implementation with a named resource. This allows plugging in distributed locking mechanisms (Redis, database locks, etc.).

### What It Does

- Delegates `acquireLock()`, `releaseLock()`, and `isLocked()` to the lock adapter using a resource name
- Tracks local acquired state to prevent redundant lock operations
- Won't re-acquire if already acquired
- Won't release if not acquired

### Constructor

```typescript
new LockAdapterMutex(lockAdapter: LockAdapterInterface, resourceName: string)
```

| Parameter      | Type                   | Description                                       |
| -------------- | ---------------------- | ------------------------------------------------- |
| `lockAdapter`  | `LockAdapterInterface` | The underlying lock mechanism                     |
| `resourceName` | `string`               | A unique identifier for the resource being locked |

### Methods

| Method          | Returns            | Behavior                                                                                                                                                                                                              |
| --------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `acquireLock()` | `Promise<boolean>` | Waits for a release still in flight, then, if not already acquired, delegates to `lockAdapter.acquireLock(resourceName)`. Overlapping calls share one underlying acquire, so a non-idempotent adapter is called once. |
| `releaseLock()` | `Promise<boolean>` | Waits for an acquire still in flight, then, if acquired, delegates to `lockAdapter.releaseLock(resourceName)`. Overlapping calls share one underlying release. If not acquired, returns `false`.                      |
| `isAcquired()`  | `boolean`          | Whether this instance holds the lock and is not in the middle of releasing it                                                                                                                                         |
| `isLocked()`    | `Promise<boolean>` | Delegates to `lockAdapter.isLocked(resourceName)`                                                                                                                                                                     |

### Example

```typescript
import { LockAdapterMutex, Statemachine } from '@camcima/finita';
import type { LockAdapterInterface } from '@camcima/finita';

// Simple in-memory lock adapter
class InMemoryLockAdapter implements LockAdapterInterface {
  private locks = new Set<string>();

  acquireLock(name: string): boolean {
    if (this.locks.has(name)) return false;
    this.locks.add(name);
    return true;
  }

  releaseLock(name: string): boolean {
    return this.locks.delete(name);
  }

  isLocked(name: string): boolean {
    return this.locks.has(name);
  }
}

const adapter = new InMemoryLockAdapter();
const mutex = new LockAdapterMutex(adapter, `order-${order.id}`);
const sm = new Statemachine(order, process, { mutex });

// LockAdapterMutex methods are async:
const acquired = await mutex.acquireLock();
const locked = await mutex.isLocked();
await mutex.releaseLock();
```

---

## MutexFactory

**Import:** `import { MutexFactory } from '@camcima/finita'`

Creates `LockAdapterMutex` instances automatically from subject objects. Used with the `Factory` pattern to provide locking per subject.

### What It Does

Takes a lock adapter and a string converter function. When `createMutex(subject)` is called, it converts the subject to a resource name string and creates a `LockAdapterMutex` with that name.

### Constructor

```typescript
new MutexFactory(lockAdapter: LockAdapterInterface, stringConverter: StringConverter)
```

| Parameter         | Type                           | Description                                  |
| ----------------- | ------------------------------ | -------------------------------------------- |
| `lockAdapter`     | `LockAdapterInterface`         | The shared lock adapter                      |
| `stringConverter` | `(subject: unknown) => string` | Converts a subject to a unique resource name |

### Type: `StringConverter`

```typescript
type StringConverter = (subject: unknown) => string;
```

### Example

```typescript
import { MutexFactory, Factory, SingleProcessDetector } from '@camcima/finita';

const lockAdapter = new RedisLockAdapter(redisClient);
const mutexFactory = new MutexFactory(lockAdapter, (subject) => `order:${(subject as Order).id}`);

const factory = new Factory(new SingleProcessDetector(process));
factory.setMutexFactory(mutexFactory);

// Each state machine gets its own mutex keyed to the subject
const sm = factory.createStatemachine(order);
```

---

## LockAdapterInterface

```typescript
import type { MaybePromise } from '@camcima/finita';
// MaybePromise<T> = T | Promise<T>

interface LockAdapterInterface {
  acquireLock(resourceName: string): MaybePromise<boolean>;
  releaseLock(resourceName: string): MaybePromise<boolean>;
  isLocked(resourceName: string): MaybePromise<boolean>;
}
```

Implement this interface to plug in your own locking mechanism. Methods can return `boolean` directly for synchronous implementations or `Promise<boolean>` for asynchronous ones.

All exclusion comes from the adapter, even between two machines in the same process: `MutexFactory` gives each machine its own `LockAdapterMutex` over the shared adapter. So the adapter must follow two rules:

- **`acquireLock(name)` returns `false` while the lock is held by anyone**, including another caller in the same process, connection or session. It must not be re-entrant or reference-counted. PostgreSQL session advisory locks break this rule unless each held lock gets its own connection; see the [database adapter](#database-lock-adapter) below.
- **`releaseLock(name)` releases only a lock this adapter acquired**, and returns `false` if it could not. It must never release another holder's lock.

`LockAdapterMutex` converts each reply to a boolean by truthiness, so an adapter that passes a client's raw reply through still works: Redis `SET NX` returning `"OK"` or `null` reads as acquired or not, and `DEL` returning `1` or `0` as released or not. Returning a real boolean is still clearer.

---

## One machine per mutex instance

A `MutexInterface` instance carries per-machine state: the engine treats
`isAcquired() === true` as "this machine already holds the lock" and skips
acquisition (this is what makes manual lock management with
`autoreleaseLock: false` possible). If you pass the same mutex instance to
two machines, the second machine silently piggybacks on the first machine's
lock and mutual exclusion is lost.

Always construct one mutex per machine — `MutexFactory` does this correctly.
Cross-machine exclusion comes from sharing the underlying
`LockAdapterInterface` (same resource name), never from sharing a mutex
object.

---

## Locks and persisted state

A lock serializes execution. It does not make a machine's state current.

A machine reads its subject's state once, when it is constructed, and keeps
it in memory. Acquiring the lock later does not reload that state. If two
machines are built from the same persisted record before either runs, both
start in the same state. Each takes the lock in turn, and both commit the
same transition, running its side effects twice. The same happens with a
long-lived machine whose record another worker has since changed.

Pick one ownership model and route every operation on a subject through it:

- **In memory, one owner.** A single long-lived machine owns the subject's
  state, and every operation goes through that machine. The machine's own
  queue serializes the operations, so no mutex is needed.
- **Persisted, loaded inside the lock.** Take the lock before loading the
  record, build the machine from what you loaded, trigger the event, persist
  the new state, and release the lock only after the write commits. The
  machine can use the default `NullMutex`, because the application already
  holds the lock around its whole lifetime.

```typescript
async function approve(orderId: string): Promise<void> {
  const resource = `order:${orderId}`;
  if (!(await locks.acquireLock(resource))) {
    throw new Error('order is busy; retry later');
  }
  try {
    const order = await orders.load(orderId); // fresh, inside the lock
    const sm = await factory.createStatemachine(order);
    await sm.triggerEvent('approve');
    await orders.save(order);
  } finally {
    await locks.releaseLock(resource);
  }
}
```

While the first worker holds the lock, a second `approve` for the same order
fails at once with the busy error. When it retries after the first worker
releases the lock, it loads the already-approved record, and its
`triggerEvent` rejects with `WrongEventForStateError` instead of approving
twice.

Two further safeguards are worth adding:

- **Check a version when persisting.** Write with a condition such as
  `WHERE version = ?`, or inside a transaction, so a stale write fails even
  if the locking is misconfigured or a lock lease expires.
- **Make external side effects idempotent.** After-observers run after the
  transition commits in memory, and nothing rolls them back if persisting
  fails later. Use idempotency keys, or record side effects in a
  transactional outbox that is written with the state.

---

## Custom Lock Adapters

### Redis Lock Adapter

An async adapter that returns `Promise<boolean>`, which satisfies `MaybePromise<boolean>`. Each acquisition gets its own ownership token, and only the lock carrying that token is released (atomic compare-and-delete via a Lua script):

```typescript
import { randomUUID } from 'node:crypto';
import type { LockAdapterInterface } from '@camcima/finita';

const RELEASE_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

class RedisLockAdapter implements LockAdapterInterface {
  /** Token of each lock this adapter holds. */
  private readonly tokens = new Map<string, string>();

  constructor(private client: RedisClient) {}

  async acquireLock(name: string): Promise<boolean> {
    const token = randomUUID();
    let result: string | null;
    try {
      result = await this.client.set(`lock:${name}`, token, 'NX');
    } catch (err) {
      // The reply was lost, so the lock may have been taken. The token belongs
      // to this attempt only, so this cannot free anyone else's lock.
      await this.compareAndDelete(name, token).catch(() => {});
      throw err;
    }
    if (result === null) return false;
    this.tokens.set(name, token);
    return true;
  }

  async releaseLock(name: string): Promise<boolean> {
    const token = this.tokens.get(name);
    if (token === undefined) return false; // not ours to release
    const released = await this.compareAndDelete(name, token);
    // Kept if the call threw, so the release can be retried.
    this.tokens.delete(name);
    return released;
  }

  private async compareAndDelete(name: string, token: string): Promise<boolean> {
    return (await this.client.eval(RELEASE_SCRIPT, 1, `lock:${name}`, token)) === 1;
  }

  async isLocked(name: string): Promise<boolean> {
    return (await this.client.exists(`lock:${name}`)) > 0;
  }
}
```

> **Warning — leases and TTLs:** `LockAdapterInterface` has no ownership
> token, renewal, or fencing support, so a TTL-based (leased) lock cannot be
> implemented safely through it: if an operation outlives the TTL, another
> worker acquires the lock, and an unconditional `DEL` would delete _that
> worker's_ lock, breaking mutual exclusion. The adapter above therefore
> uses a token per acquisition, releases only its own lock, and does **not**
> set a TTL. The trade-off: if a process crashes while holding the lock, the
> lock must be cleared by operational tooling. True leases (TTL + renewal +
> fencing tokens) require a token-aware locking API and are planned for the
> next major version.

> **Failed acquires:** if `acquireLock()` throws, the lock may have been taken
> with its reply lost. The library does not release it for you: with an adapter
> shared by several machines, that could free another machine's lock. The
> adapter has to clean up after its own attempt, as above. If the cleanup also
> fails (Redis is still unreachable), the lock must be cleared by operational
> tooling.

### Database Lock Adapter

An async adapter on PostgreSQL advisory locks, using the `pg` driver's `Pool`. `pg_try_advisory_lock` is non-blocking and returns a boolean, so it fits the `acquireLock` contract. The lock name is passed as a query parameter — never interpolate a name into a SQL string.

Session advisory locks need care, because they belong to a connection:

- **They are re-entrant and counted within a session.** If two machines shared one connection, the second `pg_try_advisory_lock` for the same name would succeed while the first machine holds it, and both would run.
- **They must be released on the connection that took them.** With a pool, `acquireLock` and `releaseLock` could otherwise run on different connections, the unlock would fail, and the lock would stay held.

So the adapter checks out a dedicated pooled connection for each lock it holds, and releases the lock on that same connection:

```typescript
import type { Pool, PoolClient } from 'pg';
import type { LockAdapterInterface } from '@camcima/finita';

class PostgresLockAdapter implements LockAdapterInterface {
  // One dedicated connection per held lock (see above).
  private readonly held = new Map<string, PoolClient>();

  constructor(private readonly pool: Pool) {}

  async acquireLock(name: string): Promise<boolean> {
    // Already held through this adapter: refuse instead of re-entering.
    if (this.held.has(name)) return false;
    const client = await this.pool.connect();
    let locked: boolean;
    try {
      const { rows } = await client.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', [
        name,
      ]);
      locked = rows[0].locked === true;
    } catch (err) {
      // The lock may have been taken with its reply lost. Destroy the
      // connection: ending its session drops any lock it holds.
      client.release(true);
      throw err;
    }
    if (locked) this.held.set(name, client);
    else client.release();
    return locked;
  }

  async releaseLock(name: string): Promise<boolean> {
    const client = this.held.get(name);
    if (!client) return false; // not ours to release
    let released = false;
    try {
      const { rows } = await client.query('SELECT pg_advisory_unlock(hashtext($1)) AS released', [
        name,
      ]);
      released = rows[0].released === true;
    } finally {
      this.held.delete(name);
      // On failure, destroy the connection instead of returning it to the
      // pool: ending its session drops any advisory lock it still holds.
      client.release(!released);
    }
    return released;
  }

  async isLocked(name: string): Promise<boolean> {
    // Whether *anyone* holds the lock needs a pg_locks query, whose columns
    // for advisory keys depend on the one- vs two-argument lock form.
    // Stubbed here; implement it as your operations team requires.
    void name;
    return false;
  }
}
```

A transaction-scoped lock (`pg_try_advisory_xact_lock`) avoids the session issues, but only fits when the whole operation runs inside one database transaction.

---

## Lock Lifecycle

The lock is automatically acquired and released around each `triggerEvent()` or `checkTransitions()` call:

```mermaid
sequenceDiagram
    participant Caller
    participant SM as Statemachine
    participant Mutex

    Caller->>SM: triggerEvent("approve")
    SM->>Mutex: acquireLock()
    Mutex-->>SM: true
    Note over SM: Process event, check transitions,<br/>change state, notify observers
    SM->>Mutex: releaseLock()
    Mutex-->>SM: done
    SM-->>Caller: done

    Note over Caller,Mutex: With autoreleaseLock disabled:
    Caller->>SM: acquireLock()
    SM->>Mutex: acquireLock()
    Mutex-->>SM: true
    Caller->>SM: triggerEvent("step1")
    Caller->>SM: triggerEvent("step2")
    Caller->>SM: releaseLock()
    SM->>Mutex: releaseLock()
```

## Release Error Behavior

A release fails in one of two ways, and the engine treats them identically: the mutex **throws**, or it **returns `false`** — the failure signal this interface defines (a PostgreSQL advisory unlock returning `false`, a Redis `DEL` that removed nothing).

When the automatic release fails:

- `onReleaseError` (in `StatemachineOptions`) is called with the error — a `LockCanNotBeReleasedError` for the `false` case;
- if the operation itself succeeded, the caller's promise **rejects**, because the lock may still be held. Silently resolving would let every later operation piggyback on a stuck lock and never release it (the engine skips acquisition whenever the mutex reports it is already held);
- if the operation itself failed, the caller's rejection carries the **operation** error, and `onReleaseError` is the only place the release failure appears.

`Statemachine.releaseLock()` (manual lock management) reports failures through `onReleaseError` but does not throw, preserving its `Promise<void>` contract; check `isLockAcquired()` to confirm the lock was actually freed.

### Uncertain ownership after a failed release

Reporting the failure is not enough to keep later work safe. A failed release leaves two possibilities the machine cannot tell apart:

- the unlock **never happened**, so the machine still holds the lock;
- the unlock **did happen** remotely but its reply was lost, so another worker may already hold the lock.

Operations used to keep running on the mutex's old "acquired" flag, skipping acquisition, and could therefore execute while another machine held the lock. Now, once releasing a held lock fails, every queued, chained, or later operation on that machine rejects with `LockOwnershipUncertainError` before it touches the mutex or runs any callback. The error's `cause` is the release failure. Chained operations report it through `onChainedOperationError`.

To recover:

1. Call `sm.releaseLock()`. If the release now succeeds, the machine resumes normal operation and the next operation acquires the lock afresh.
2. If it still fails, ownership cannot be confirmed. This is expected when the first unlock actually happened, because an ownership-checked unlock then removes nothing. Discard the machine and build a new one from persisted state, for example with `Factory.createStatemachine()`.

A manual `releaseLock()` of a lock the mutex does not claim to hold is still reported to `onReleaseError`, but it never blocks the machine, so defensive releases in `finally` blocks stay safe.

Overlapping releases — two manual `releaseLock()` calls, or a manual call racing an operation's automatic release — share one underlying release and its outcome, in both `Statemachine` and `LockAdapterMutex`. Without this, the second call would release again, an ownership-checked lock would refuse it (the first call already freed the lock), and the machine would be left blocked although it holds nothing.

Acquires and releases never overlap. An operation that starts while a release is still in flight waits for it, then acquires the lock afresh instead of running on the lock being handed back; `LockAdapterMutex` applies the same rule to direct calls, and a release issued during an in-flight acquire waits for that acquire and then releases. The automatic release is decided when the engine acquires the lock, so `setAutoreleaseLock()` called mid-operation applies from the next operation. If a lock is released or lost while an operation is running on it, that operation rejects with a `LockCanNotBeReleasedError`, even if the lock was taken by hand or has been taken again since. If the lock is no longer held when the automatic release runs — a callback released it with `sm.releaseLock()`, or a lease expired — the operation rejects with a `LockCanNotBeReleasedError` that says so, because part of the operation ran without the lock. The machine is not blocked: the next operation acquires the lock afresh.

A mutex whose `isAcquired()` throws during a release is assumed to hold the lock, and the release is still attempted, so the lock is not orphaned. The `isAcquired()` error is reported as above. Later operations are blocked with `LockOwnershipUncertainError` only if the release itself also fails.

## Manual Lock Management

By default, the state machine acquires and releases the lock automatically around each `triggerEvent()` or `checkTransitions()` call. You can disable this for batch operations:

```typescript
const sm = new Statemachine(subject, process, {
  mutex,
  autoreleaseLock: false,
});

// Manual lock management
await sm.acquireLock();
await sm.triggerEvent('step1');
await sm.triggerEvent('step2');
await sm.triggerEvent('step3');
await sm.releaseLock();
```

Await each step, as above. If the calls overlap an operation:

- `acquireLock()` during an operation that took the lock itself takes that lock over. The operation no longer releases it when it ends; you do, with `releaseLock()`.
- `releaseLock()` while that same operation is still running hands the lock back, and the operation releases it when it ends. Until then `isLockAcquired()` stays `true`.
- Any other `releaseLock()` during an operation frees the lock at once, and the operation rejects, because part of it ran without the lock. Transitions it committed are not rolled back.
