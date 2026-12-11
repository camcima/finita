import { describe, it, expect } from 'vitest';
import {
  AbstractNamedProcessDetector,
  DuplicateProcessError,
  FinitaError,
  ProcessBuilder,
} from '../src/index.js';

class Detector extends AbstractNamedProcessDetector<{ type: string }> {
  protected detectProcessName(subject: { type: string }): string {
    return subject.type;
  }
}

const proc = (name: string, initial = 'a') =>
  new ProcessBuilder(name).addState(initial, { initial: true }).build();

describe('AbstractNamedProcessDetector.addProcess', () => {
  it('throws DuplicateProcessError for a different process under a registered name', () => {
    const detector = new Detector();
    const original = proc('orders');
    detector.addProcess(original);

    let caught: unknown;
    try {
      detector.addProcess(proc('orders', 'other'));
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(DuplicateProcessError);
    expect(caught).toBeInstanceOf(FinitaError);
    const err = caught as DuplicateProcessError;
    expect(err.code).toBe('duplicateProcess');
    expect(err.processName).toBe('orders');
    // The original registration is kept.
    expect(detector.detectProcess({ type: 'orders' })).toBe(original);
  });

  it('silently accepts re-registering the same instance', () => {
    const detector = new Detector();
    const p = proc('orders');
    detector.addProcess(p);
    expect(() => detector.addProcess(p)).not.toThrow();
    expect(detector.detectProcess({ type: 'orders' })).toBe(p);
  });

  it('still registers processes with different names', () => {
    const detector = new Detector();
    detector.addProcess(proc('a'));
    detector.addProcess(proc('b'));
    expect(detector.hasProcess('a')).toBe(true);
    expect(detector.hasProcess('b')).toBe(true);
  });
});
