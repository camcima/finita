import type { ConditionInterface } from '../interfaces/ConditionInterface.js';

/**
 * Implemented by conditions that hold other conditions. ProcessBuilder calls
 * it on build(): the graph is shared by every machine using the process, so a
 * guard must not gain children afterwards.
 */
export const SEAL_CONDITION: unique symbol = Symbol.for('@camcima/finita.sealCondition');

export function sealCondition<TSubject>(condition: ConditionInterface<TSubject>): void {
  (condition as { [SEAL_CONDITION]?: () => void })[SEAL_CONDITION]?.();
}
