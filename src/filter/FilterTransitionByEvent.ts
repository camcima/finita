import type { TransitionInterface } from "../interfaces/TransitionInterface.js";

export class FilterTransitionByEvent {
  /**
   * Lazy and re-iterable: nothing is read until the result is iterated, and
   * each iteration re-reads the input (so it is repeatable whenever the input
   * is, e.g. state.getTransitions()).
   */
  static filter(
    transitions: Iterable<TransitionInterface>,
    eventName: string,
  ): Iterable<TransitionInterface> {
    // null is the engine's marker for an automatic transition, so a null
    // from an untyped caller (a JSON body) would match every automatic
    // transition. Checked here, not lazily, so the error points at the call.
    if (typeof eventName !== "string") {
      throw new TypeError(
        `FilterTransitionByEvent.filter() expects an event name string; got ${eventName === null ? "null" : typeof eventName}`,
      );
    }
    return {
      *[Symbol.iterator]() {
        for (const transition of transitions) {
          if (transition.getEventName() === eventName) {
            yield transition;
          }
        }
      },
    };
  }
}
