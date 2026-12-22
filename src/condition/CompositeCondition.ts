import type { ConditionInterface } from '../interfaces/ConditionInterface.js';
import type { MaybePromise } from '../MaybePromise.js';
import { formatName, isPromiseLike } from '../util/index.js';
import { SEAL_CONDITION, sealCondition } from '../internal/SealCondition.js';

export abstract class CompositeCondition<
  TSubject = unknown,
> implements ConditionInterface<TSubject> {
  protected readonly conditions: ConditionInterface<TSubject>[] = [];
  private readonly joinWord: string;
  private sealed = false;

  constructor(joinWord: string, condition: ConditionInterface<TSubject>) {
    this.joinWord = joinWord;
    this.conditions.push(condition);
  }

  protected addCondition(condition: ConditionInterface<TSubject>): this {
    if (this.sealed) {
      throw new Error(
        `Cannot extend condition ${formatName(this.getName())}: it is already part of a built process, which every machine using that process shares. Compose the condition before calling build().`,
      );
    }
    this.conditions.push(condition);
    return this;
  }

  /** Internal: called by ProcessBuilder.build(). */
  [SEAL_CONDITION](): void {
    this.sealed = true;
    for (const condition of this.conditions) sealCondition(condition);
  }

  getName(): string {
    const names = this.conditions.map((c) => c.getName());
    return `(${names.join(` ${this.joinWord} `)})`;
  }

  abstract checkCondition(subject: TSubject, context: Map<string, unknown>): MaybePromise<boolean>;

  /**
   * Evaluates children in order, stopping at the first whose result equals
   * `shortCircuitOn`. A child that returns a plain boolean is consumed
   * synchronously; only a returned promise is awaited. Awaiting plain values
   * would yield between children and end the machine's synchronous
   * re-entrancy guard, so a re-entrant later child would deadlock instead of
   * throwing ReentrancyError. For the same reason the composite itself
   * returns a plain boolean when every child it evaluated did.
   */
  protected evaluate(
    subject: TSubject,
    context: Map<string, unknown>,
    shortCircuitOn: boolean,
  ): MaybePromise<boolean> {
    // Snapshot: addAnd()/addOr() are public, and an async child yields
    // mid-evaluation, so the live array could change under this loop.
    const conditions = [...this.conditions];
    const from = (start: number): MaybePromise<boolean> => {
      for (let i = start; i < conditions.length; i++) {
        const result = conditions[i].checkCondition(subject, context);
        if (isPromiseLike<boolean>(result)) {
          return Promise.resolve(result).then((value) =>
            Boolean(value) === shortCircuitOn ? shortCircuitOn : from(i + 1),
          );
        }
        if (Boolean(result) === shortCircuitOn) return shortCircuitOn;
      }
      return !shortCircuitOn;
    };
    return from(0);
  }
}
