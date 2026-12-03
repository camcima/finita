import type { MaybePromise } from "../MaybePromise.js";

export interface StatefulInterface {
  getCurrentStateName(): string;
  /**
   * Records the new state name. May be async: StatefulStatusChanger returns
   * the promise to the engine, which awaits it before the operation releases
   * the lock and settles the caller's promise. A rejection is reported like
   * any after-observer error — the transition stays committed.
   */
  setCurrentStateName(stateName: string): MaybePromise<void>;
}
