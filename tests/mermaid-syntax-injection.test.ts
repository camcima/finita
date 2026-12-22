import { describe, it, expect } from 'vitest';
import { GraphBuilder, ProcessBuilder } from '../src/index.js';

const mermaid = (state: string, event: string) => {
  const process = new ProcessBuilder('p')
    .addState('a', { initial: true })
    .addState(state)
    .addTransition('a', state, { event })
    .build();
  const builder = new GraphBuilder();
  builder.addStateCollection(process);
  return builder.toMermaid();
};

describe('Mermaid syntax in names', () => {
  it('a semicolon cannot end the statement and add an edge', () => {
    expect(mermaid('b', 'go; s_a --> evil')).toContain(': E: go#59; s_a --> evil / W: 1');
  });

  it('a directive in a state name cannot change the configuration', () => {
    const out = mermaid("x%%{init: {'theme':'forest'}}%%", 'go');
    expect(out).not.toContain('%%');
    expect(out).toContain('#37;#37;{init');
  });

  it('consecutive colons are escaped, because they break the parser', () => {
    expect(mermaid('b', 'Order::approve')).toContain(': E: Order#58;#58;approve / W: 1');
  });

  it('a single colon stays readable', () => {
    expect(mermaid('b', 'order:approve')).toContain(': E: order:approve / W: 1');
  });
});
