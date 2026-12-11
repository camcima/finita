import type { ProcessDetectorInterface } from '../interfaces/ProcessDetectorInterface.js';
import type { ProcessInterface } from '../interfaces/ProcessInterface.js';
import { ProcessNotFoundError } from '../error/ProcessNotFoundError.js';
import { DuplicateProcessError } from '../error/DuplicateProcessError.js';

export abstract class AbstractNamedProcessDetector<
  TSubject = unknown,
> implements ProcessDetectorInterface<TSubject> {
  private readonly processes: Map<string, ProcessInterface> = new Map();

  protected abstract detectProcessName(subject: TSubject): string;

  /**
   * Registers a process under process.getName(). Re-registering the same
   * instance is a no-op; registering a different process under a name that
   * is already taken throws DuplicateProcessError.
   */
  addProcess(process: ProcessInterface): void {
    const name = process.getName();
    const existing = this.processes.get(name);
    if (existing !== undefined && existing !== process) {
      throw new DuplicateProcessError(name);
    }
    this.processes.set(name, process);
  }

  hasProcess(name: string): boolean {
    return this.processes.has(name);
  }

  detectProcess(subject: TSubject): ProcessInterface {
    const name = this.detectProcessName(subject);
    const process = this.processes.get(name);
    if (!process) {
      throw new ProcessNotFoundError(name, this.processes.keys());
    }
    return process;
  }
}
