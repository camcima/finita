import type { FactoryInterface } from "../interfaces/FactoryInterface.js";
import type { ProcessDetectorInterface } from "../interfaces/ProcessDetectorInterface.js";
import type { StateNameDetectorInterface } from "../interfaces/StateNameDetectorInterface.js";
import type { TransitionSelectorInterface } from "../interfaces/TransitionSelectorInterface.js";
import type { MutexFactoryInterface } from "../interfaces/MutexFactoryInterface.js";
import type { StatemachineInterface } from "../interfaces/StatemachineInterface.js";
import type { BeforeTransitionObserver } from "../interfaces/BeforeTransitionObserverInterface.js";
import type { AfterTransitionObserver } from "../interfaces/AfterTransitionObserverInterface.js";
import type { StatemachineOptions } from "../interfaces/StatemachineOptions.js";
import { Statemachine } from "../Statemachine.js";
import { MissingStateError } from "../error/MissingStateError.js";
import { isPromiseLike } from "../util/index.js";

/**
 * Engine options applied to every machine the factory creates.
 *
 * `initialStateName`, `mutex` and `transitionSelector` are excluded: the
 * factory derives them per subject from the state-name detector, the mutex
 * factory and setTransitionSelector, so a template value could only
 * contradict them.
 *
 * `onMissingState` is factory-only: it decides what happens when the
 * state-name detector returns null or undefined.
 */
export type FactoryStatemachineOptions<TSubject = unknown> = Omit<
  StatemachineOptions<TSubject>,
  "initialStateName" | "mutex" | "transitionSelector"
> & {
  /**
   * What createStatemachine() does when a state-name detector is configured
   * and returns null or undefined for the subject.
   *
   * - `"initial"` (default): start the machine in the process's initial
   *   state. Right when "no state yet" means a brand-new subject.
   * - `"throw"`: reject with MissingStateError. Use it when every subject
   *   should already have a persisted state, so a missing one signals bad
   *   data rather than a new subject; restarting it would let it repeat
   *   transitions it has already taken.
   *
   * Has no effect without a state-name detector.
   */
  onMissingState?: "initial" | "throw";
};

export class Factory<TSubject = unknown> implements FactoryInterface<TSubject> {
  private readonly processDetector: ProcessDetectorInterface<TSubject>;
  private readonly stateNameDetector: StateNameDetectorInterface<TSubject> | null;
  private readonly beforeObservers: Set<BeforeTransitionObserver<TSubject>> =
    new Set();
  private readonly afterObservers: Set<AfterTransitionObserver<TSubject>> =
    new Set();
  private transitionSelector: TransitionSelectorInterface<TSubject> | null =
    null;
  private mutexFactory: MutexFactoryInterface<TSubject> | null = null;
  private readonly options: Omit<
    FactoryStatemachineOptions<TSubject>,
    "onMissingState"
  >;
  private readonly onMissingState: "initial" | "throw";

  /**
   * @param options Engine options applied to every machine this factory
   * creates — back-pressure (maxQueueLength), the automatic-hop bound, lock
   * autorelease, and the onChainedOperationError / onReleaseError diagnostic
   * sinks. Without them, factory-created machines would silently run on
   * defaults, which is precisely where those sinks matter most.
   */
  constructor(
    processDetector: ProcessDetectorInterface<TSubject>,
    stateNameDetector?: StateNameDetectorInterface<TSubject> | null,
    options: FactoryStatemachineOptions<TSubject> = {},
  ) {
    this.processDetector = processDetector;
    this.stateNameDetector = stateNameDetector ?? null;
    const { onMissingState = "initial", ...engineOptions } = options;
    if (onMissingState !== "initial" && onMissingState !== "throw") {
      throw new RangeError(
        `onMissingState must be "initial" or "throw"; got ${JSON.stringify(onMissingState)}`,
      );
    }
    this.onMissingState = onMissingState;
    this.options = engineOptions;
  }

  setMutexFactory(factory: MutexFactoryInterface<TSubject> | null): void {
    this.mutexFactory = factory;
  }

  setTransitionSelector(selector: TransitionSelectorInterface<TSubject>): void {
    this.transitionSelector = selector;
  }

  attachBeforeObserver(observer: BeforeTransitionObserver<TSubject>): void {
    this.beforeObservers.add(observer);
  }

  detachBeforeObserver(observer: BeforeTransitionObserver<TSubject>): void {
    this.beforeObservers.delete(observer);
  }

  attachAfterObserver(observer: AfterTransitionObserver<TSubject>): void {
    this.afterObservers.add(observer);
  }

  detachAfterObserver(observer: AfterTransitionObserver<TSubject>): void {
    this.afterObservers.delete(observer);
  }

  async createStatemachine(
    subject: TSubject,
  ): Promise<StatemachineInterface<TSubject>> {
    const process = this.processDetector.detectProcess(subject);
    const stateName = this.stateNameDetector
      ? this.stateNameDetector.detectCurrentStateName(subject)
      : undefined;
    // The detector contract is synchronous and returns a string or null.
    // A Promise (an async custom detector) or another type would otherwise
    // reach the machine as an unknown state name.
    const detected: unknown = stateName;
    if (detected != null && typeof detected !== "string") {
      throw new TypeError(
        `StateNameDetectorInterface.detectCurrentStateName() must return a string or null synchronously; got ${
          isPromiseLike(detected) ? "a Promise" : `a ${typeof detected}`
        }`,
      );
    }
    // With "throw", an empty string is missing too. With the default it
    // keeps failing as StateNotFoundError: a blank stored state is corrupt
    // data, never a reason to restart the subject.
    if (
      this.stateNameDetector &&
      (stateName == null || stateName === "") &&
      this.onMissingState === "throw"
    ) {
      throw new MissingStateError(process.getName());
    }
    const mutex = this.mutexFactory
      ? await this.mutexFactory.createMutex(subject)
      : undefined;

    const sm = new Statemachine<TSubject>(subject, process, {
      ...this.options,
      initialStateName: stateName ?? undefined,
      transitionSelector: this.transitionSelector ?? undefined,
      mutex: mutex ?? undefined,
    });

    for (const o of this.beforeObservers) sm.attachBefore(o);
    for (const o of this.afterObservers) sm.attachAfter(o);

    return sm;
  }
}
