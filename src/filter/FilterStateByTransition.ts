import type { StateInterface } from "../interfaces/StateInterface.js";

/**
 * Filters states that have at least one automatic transition (no event name).
 */
export class FilterStateByTransition {
  /**
   * Lazy and re-iterable: nothing is read until the result is iterated, and
   * each iteration re-reads the input (so it is repeatable whenever the input
   * is, e.g. process.getStates()).
   */
  static filter(states: Iterable<StateInterface>): Iterable<StateInterface> {
    return {
      *[Symbol.iterator]() {
        for (const state of states) {
          for (const transition of state.getTransitions()) {
            if (transition.getEventName() == null) {
              yield state;
              break;
            }
          }
        }
      },
    };
  }
}
