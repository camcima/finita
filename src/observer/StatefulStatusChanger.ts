import type { AfterTransitionObserver } from "../interfaces/AfterTransitionObserverInterface.js";
import type { TransitionFrame } from "../interfaces/TransitionFrameInterface.js";
import type { StatefulInterface } from "../interfaces/StatefulInterface.js";
import type { MaybePromise } from "../MaybePromise.js";

export class StatefulStatusChanger<
  TSubject extends StatefulInterface,
> implements AfterTransitionObserver<TSubject> {
  private readonly subject: TSubject | null;

  /**
   * @param subject Optional explicit subject to write to. When omitted
   * (recommended), the observer writes to frame.subject — the subject of
   * whichever machine fired the transition — so a single instance can be
   * shared safely across every machine a Factory creates.
   */
  constructor(subject?: TSubject) {
    // null sentinel lets `?? frame.subject` in notify() distinguish
    // "no subject pinned" from any valid subject value.
    this.subject = subject ?? null;
  }

  /**
   * Returns the setter's result so an async setCurrentStateName() (a
   * database write) is awaited by the engine inside the lock window, before
   * `await sm.triggerEvent(...)` resolves.
   */
  notify(frame: TransitionFrame<TSubject>): MaybePromise<void> {
    return (this.subject ?? frame.subject).setCurrentStateName(
      frame.toState.getName(),
    );
  }
}
