import type { StateInterface } from './StateInterface.js';

export interface StateCollectionInterface {
  /** Returns a snapshot of all states that can be iterated any number of times. */
  getStates(): Iterable<StateInterface>;
  getState(name: string): StateInterface;
  hasState(name: string): boolean;
}
