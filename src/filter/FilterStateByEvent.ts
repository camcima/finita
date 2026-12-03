import type { StateInterface } from "../interfaces/StateInterface.js";

export class FilterStateByEvent {
  /**
   * Lazy and re-iterable: nothing is read until the result is iterated, and
   * each iteration re-reads the input (so it is repeatable whenever the input
   * is, e.g. process.getStates()).
   */
  static filter(
    states: Iterable<StateInterface>,
    eventName: string,
  ): Iterable<StateInterface> {
    return {
      *[Symbol.iterator]() {
        for (const state of states) {
          if (state.hasEvent(eventName)) {
            yield state;
          }
        }
      },
    };
  }
}
