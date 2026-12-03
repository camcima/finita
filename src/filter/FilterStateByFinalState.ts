import type { StateInterface } from "../interfaces/StateInterface.js";

export class FilterStateByFinalState {
  /**
   * Lazy and re-iterable: nothing is read until the result is iterated, and
   * each iteration re-reads the input (so it is repeatable whenever the input
   * is, e.g. process.getStates()).
   */
  static filter(states: Iterable<StateInterface>): Iterable<StateInterface> {
    return {
      *[Symbol.iterator]() {
        for (const state of states) {
          let count = 0;
          for (const _transition of state.getTransitions()) {
            count++;
            break;
          }
          if (count === 0) {
            yield state;
          }
        }
      },
    };
  }
}
