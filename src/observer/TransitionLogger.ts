import type { AfterTransitionObserver } from "../interfaces/AfterTransitionObserverInterface.js";
import type { TransitionFrame } from "../interfaces/TransitionFrameInterface.js";
import type { LoggerInterface } from "../interfaces/LoggerInterface.js";
import type { MaybePromise } from "../MaybePromise.js";
import { formatName, isPromiseLike, nameOrString } from "../util/index.js";

export class TransitionLogger<
  TSubject = unknown,
> implements AfterTransitionObserver<TSubject> {
  private readonly logger: LoggerInterface;
  private readonly loggerLevel: string;

  constructor(logger: LoggerInterface, loggerLevel = "info") {
    this.logger = logger;
    this.loggerLevel = loggerLevel;
  }

  /**
   * A logger may be async even though LoggerInterface.log is typed void. Its
   * promise is returned so the engine awaits it: a rejected log call then
   * fails the operation like a synchronous throw would (the after-observer
   * contract), instead of escaping as an unhandled rejection that
   * terminates the process.
   */
  notify(frame: TransitionFrame<TSubject>): MaybePromise<void> {
    let message = "Transition";

    message += ` from ${formatName(nameOrString(frame.fromState))} to ${formatName(nameOrString(frame.toState))}`;

    const eventName = frame.event ? frame.event.getName() : null;
    const conditionName = frame.condition ? frame.condition.getName() : null;
    if (eventName || conditionName) {
      message += " with";
      if (eventName) message += ` event ${formatName(eventName)}`;
      if (conditionName) message += ` condition ${formatName(conditionName)}`;
    }

    // Names and scalars only. frame.subject is omitted (callers who need
    // subject identity attach a custom observer that closes over it), and
    // live graph objects are too: a structured logger serializing them walks
    // into host-supplied condition instances and logs their fields — API
    // tokens included.
    const result: unknown = this.logger.log(this.loggerLevel, message, {
      fromState: nameOrString(frame.fromState),
      toState: nameOrString(frame.toState),
      event: eventName,
      condition: conditionName,
      weight: frame.transition.getWeight(),
      machineName: frame.machineName,
    });
    if (isPromiseLike<void>(result)) return Promise.resolve(result);
  }
}
