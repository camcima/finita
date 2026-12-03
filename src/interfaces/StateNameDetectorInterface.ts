export interface StateNameDetectorInterface<TSubject = unknown> {
  /**
   * Returns the subject's persisted state name, or null when it has none.
   * By default the Factory starts a subject with no state in the process's
   * initial state (a new subject); construct the Factory with
   * `onMissingState: "throw"` to reject it with MissingStateError instead.
   */
  detectCurrentStateName(subject: TSubject): string | null;
}
