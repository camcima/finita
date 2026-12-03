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
