import type { MaybePromise } from "../MaybePromise.js";

/**
 * An event observer — a command attached to a state's event with
 * event.attach().
 *
 * Error contract: when a Statemachine resolves the event, its observers run
 * one at a time in attach order, BEFORE any guard is evaluated and whether
 * or not a transition then fires. The first observer that throws (or
 * rejects) stops the rest, and the operation rejects with that error before
 * any guard runs. Nothing is rolled back: observers that already ran keep
 * their side effects, and retrying the event runs every observer again.
 * Make commands idempotent, or put side effects that must happen exactly
 * once per committed transition in an AfterTransitionObserver instead.
 */
export interface Observer {
  /**
   * @param args The arguments the notification was invoked with — for
   * Statemachine events, [subject, context]. Passed per-call so shared
   * Event instances carry no per-invocation state.
   */
  update(
    subject: ObservableSubject,
    args?: readonly unknown[],
  ): MaybePromise<void>;
}

export interface ObservableSubject {
  attach(observer: Observer): void;
  detach(observer: Observer): void;
  /** Runs observers in attach order; the first throw stops the rest and rejects. */
  notify(args?: readonly unknown[]): Promise<void>;
  getObservers(): Iterable<Observer>;
}
