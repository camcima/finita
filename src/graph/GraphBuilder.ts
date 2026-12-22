import type { StateInterface } from '../interfaces/StateInterface.js';
import type { TransitionInterface } from '../interfaces/TransitionInterface.js';
import type { StateCollectionInterface } from '../interfaces/StateCollectionInterface.js';
import { nameOrString } from '../util/index.js';

export interface GraphNode {
  id: string;
  label: string;
  metadata: Record<string, unknown>;
}

export interface GraphEdge {
  source: string;
  target: string;
  label: string;
  metadata: Record<string, unknown>;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** Every line break: CRLF, CR, LF, and the Unicode line/paragraph separators. */
const DOT_LINE_BREAK = new RegExp(`\\r\\n|[\\r\\n${String.fromCharCode(0x2028, 0x2029)}]`, 'g');
/** Remaining C0 controls, DEL and the C1 controls (including NEL). */
const DOT_CONTROL = new RegExp(
  `[${String.fromCharCode(0)}-${String.fromCharCode(0x1f)}${String.fromCharCode(0x7f)}-${String.fromCharCode(0x9f)}]`,
  'g',
);

/**
 * Escape a string for a DOT quoted string. Backslashes and quotes first;
 * then every line break becomes DOT's own `\n` escape, the form docs/graph.md
 * documents (Graphviz renders a raw newline in a label the same way, but the
 * escape keeps each statement on one source line); then any other control
 * character becomes a space. The order matters: the `\n` escapes must not be
 * doubled by the backslash pass.
 */
function escapeDotString(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(DOT_LINE_BREAK, '\\n')
    .replace(DOT_CONTROL, ' ');
}

function toMermaidId(name: string): string {
  return (
    's_' +
    name.replace(/[^a-zA-Z0-9]/g, (ch) => `_${ch.charCodeAt(0).toString(16).padStart(4, '0')}`)
  );
}

/**
 * Mermaid source is line-oriented, so every line terminator (including the
 * \r, \u2028 and \u2029 that JavaScript treats as one) is folded to " / "
 * — otherwise a name could end the statement and inject arbitrary Mermaid.
 * `#` is escaped too so the entity mapping stays injective: a name that
 * literally contains "#quot;" must not render as a quote.
 *
 * `;` also ends a statement, `%%{` starts a directive that changes the
 * diagram's configuration, and `::` is a parse error in a label. A single
 * `:` is harmless and stays as written, so ordinary labels remain readable.
 */
function escapeMermaidLabel(str: string): string {
  return str
    .replace(/\r\n|[\r\n\u2028\u2029]/g, ' / ')
    .replace(/[#\\";%]|:(?=:)|(?<=:):/g, (ch) => (ch === '"' ? '#quot;' : `#${ch.charCodeAt(0)};`));
}

export type GraphDirection = 'TB' | 'BT' | 'LR' | 'RL';

const VALID_DIRECTIONS: ReadonlySet<string> = new Set(['TB', 'BT', 'LR', 'RL']);

function assertDirection(value: string, optionName: string): void {
  if (!VALID_DIRECTIONS.has(value)) {
    throw new RangeError(
      `${optionName} must be one of "TB", "BT", "LR", "RL"; got ${JSON.stringify(value)}`,
    );
  }
}

export interface DotOptions {
  rankdir?: GraphDirection;
}

export interface MermaidOptions {
  direction?: GraphDirection;
}

export class GraphBuilder {
  private readonly nodes: Map<string, GraphNode> = new Map();
  private readonly edges: GraphEdge[] = [];
  private readonly statesWithEdges: Set<string> = new Set();

  private getOrCreateNode(state: StateInterface): GraphNode {
    const name = state.getName();
    let node = this.nodes.get(name);
    if (!node) {
      node = { id: name, label: name, metadata: state.getMetadata() };
      this.nodes.set(name, node);
    }
    return node;
  }

  protected getTransitionLabel(state: StateInterface, transition: TransitionInterface): string {
    const parts: string[] = [];
    const eventName = transition.getEventName();
    if (eventName) {
      parts.push(`E: ${eventName}`);
      if (state.hasEvent(eventName)) {
        const event = state.getEvent(eventName);
        const observerNames: string[] = [];
        for (const observer of event.getObservers()) {
          observerNames.push(nameOrString(observer));
        }
        if (observerNames.length > 0) {
          parts.push(`C: ${observerNames.join(', ')}`);
        }
      }
    }
    const conditionName = transition.getConditionName();
    if (conditionName) {
      parts.push(`IF: ${conditionName}`);
    }
    parts.push(`W: ${transition.getWeight()}`);
    return parts.join('\n');
  }

  addState(state: StateInterface): void {
    this.getOrCreateNode(state);
    const name = state.getName();
    if (this.statesWithEdges.has(name)) return;
    this.statesWithEdges.add(name);
    for (const transition of state.getTransitions()) {
      const sourceNode = this.getOrCreateNode(state);
      const targetNode = this.getOrCreateNode(transition.getTargetState());
      const label = this.getTransitionLabel(state, transition);
      const metadata: Record<string, unknown> = {};
      const eventName = transition.getEventName();
      if (eventName && state.hasEvent(eventName)) {
        // defineProperty, not Object.assign: assigning a "__proto__" key
        // would invoke the setter and replace the object's prototype.
        for (const [key, value] of Object.entries(state.getEvent(eventName).getMetadata())) {
          Object.defineProperty(metadata, key, {
            value,
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      }
      this.edges.push({
        source: sourceNode.id,
        target: targetNode.id,
        label,
        metadata,
      });
    }
  }

  addStates(states: Iterable<StateInterface>): void {
    for (const state of states) {
      this.addState(state);
    }
  }

  addStateCollection(stateCollection: StateCollectionInterface): void {
    this.addStates(stateCollection.getStates());
  }

  getGraph(): Graph {
    return {
      nodes: Array.from(this.nodes.values()),
      edges: [...this.edges],
    };
  }

  toDot(options?: DotOptions): string {
    const graph = this.getGraph();
    const rankdir = options?.rankdir ?? 'LR';
    assertDirection(rankdir, 'rankdir');
    const lines: string[] = [];
    lines.push('digraph {');
    lines.push(`  rankdir=${rankdir};`);
    for (const node of graph.nodes) {
      const label = escapeDotString(node.label);
      lines.push(`  "${label}" [label="${label}"];`);
    }
    for (const edge of graph.edges) {
      const source = escapeDotString(edge.source);
      const target = escapeDotString(edge.target);
      const label = escapeDotString(edge.label);
      lines.push(`  "${source}" -> "${target}" [label="${label}"];`);
    }
    lines.push('}');
    return lines.join('\n');
  }

  toMermaid(options?: MermaidOptions): string {
    const graph = this.getGraph();
    const direction = options?.direction ?? 'LR';
    assertDirection(direction, 'direction');
    const lines: string[] = [];
    lines.push(`stateDiagram-v2`);
    lines.push(`  direction ${direction}`);
    const declared = new Set<string>();
    for (const node of graph.nodes) {
      const id = toMermaidId(node.id);
      if (!declared.has(id)) {
        declared.add(id);
        const label = escapeMermaidLabel(node.label);
        lines.push(`  ${id} : "${label}"`);
      }
    }
    for (const edge of graph.edges) {
      const source = toMermaidId(edge.source);
      const target = toMermaidId(edge.target);
      const label = escapeMermaidLabel(edge.label);
      lines.push(`  ${source} --> ${target} : ${label}`);
    }
    return lines.join('\n');
  }
}
