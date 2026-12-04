import { FinitaError } from "./FinitaError.js";
import { formatName } from "../util/index.js";

export class InvalidSubjectError extends FinitaError {
  readonly code = "invalidSubject";
  readonly expectedInterface: string;
  readonly missingMembers: readonly string[];

  /**
   * @param detail When given, describes a member that is present but
   * misbehaves (e.g. returns the wrong type) and replaces the
   * missing-members text in the message; pass an empty missingMembers.
   */
  constructor(
    expectedInterface: string,
    missingMembers: Iterable<string>,
    detail?: string,
  ) {
    const members = Array.from(missingMembers);
    const memberList = members.map((m) => formatName(m)).join(", ");
    super(
      `Subject does not satisfy ${expectedInterface}; ` +
        (detail ?? `missing member(s): ${memberList || "(unknown)"}`),
    );
    this.name = "InvalidSubjectError";
    this.expectedInterface = expectedInterface;
    this.missingMembers = Object.freeze([...members]);
  }
}
