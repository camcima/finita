import type { AfterTransitionObserver } from "../interfaces/AfterTransitionObserverInterface.js";
import type { TransitionFrame } from "../interfaces/TransitionFrameInterface.js";
import type { LoggerInterface } from "../interfaces/LoggerInterface.js";
import { nameOrString } from "../util/index.js";

export class TransitionLogger<
  TSubject = unknown,
> implements AfterTransitionObserver<TSubject> {
  private readonly logger: LoggerInterface;
  private readonly loggerLevel: string;

  constructor(logger: LoggerInterface, loggerLevel = "info") {
    this.logger = logger;
    this.loggerLevel = loggerLevel;
  }

  notify(frame: TransitionFrame<TSubject>): void {
    let message = "Transition";

    message += ` from "${nameOrString(frame.fromState)}" to "${nameOrString(frame.toState)}"`;

    const eventName = frame.event ? frame.event.getName() : null;
    const conditionName = frame.condition ? frame.condition.getName() : null;
    if (eventName || conditionName) {
      message += " with";
      if (eventName) message += ` event "${eventName}"`;
      if (conditionName) message += ` condition "${conditionName}"`;
    }

    // Names and scalars only. frame.subject is omitted (callers who need
    // subject identity attach a custom observer that closes over it), and
    // live graph objects are too: a structured logger serializing them walks
    // into host-supplied condition instances and logs their fields — API
    // tokens included.
    this.logger.log(this.loggerLevel, message, {
      fromState: nameOrString(frame.fromState),
      toState: nameOrString(frame.toState),
      event: eventName,
      condition: conditionName,
      weight: frame.transition.getWeight(),
      machineName: frame.machineName,
    });
  }
}
