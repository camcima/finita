# Graph Visualization

The graph module builds a plain data structure representing the state machine as a directed graph, with built-in methods to export DOT (GraphViz) and Mermaid formats. The raw graph data is also available for custom rendering with D3.js or any other visualization tool.

## Table of Contents

- [GraphBuilder](#graphbuilder)
- [Data Types](#data-types)
- [Rendering with GraphViz](#rendering-with-graphviz)
- [Rendering with Mermaid](#rendering-with-mermaid)

---

## GraphBuilder

**Import:** `import { GraphBuilder } from '@camcima/finita'`

Builds a `Graph` data structure from states and their transitions.

### What It Does

Iterates over states and their transitions to produce:

- **Nodes:** One per unique state, with the state name as both `id` and `label`
- **Edges:** One per transition, with a label describing the event, commands, condition, and weight

### Constructor

```typescript
new GraphBuilder();
```

### Methods

| Method                           | Return Type | Description                                                             |
| -------------------------------- | ----------- | ----------------------------------------------------------------------- |
| `addState(state)`                | `void`      | Adds a state and all its transitions to the graph                       |
| `addStates(states)`              | `void`      | Adds multiple states                                                    |
| `addStateCollection(collection)` | `void`      | Adds all states from a `StateCollectionInterface` (including `Process`) |
| `getGraph()`                     | `Graph`     | Returns the built graph data structure                                  |
| `toDot(options?)`                | `string`    | Returns the graph as a DOT (GraphViz) string                            |
| `toMermaid(options?)`            | `string`    | Returns the graph as a Mermaid stateDiagram string                      |

### Edge Labels

Each edge label includes relevant transition metadata:

```
E: eventName        (if the transition has an event)
C: observer1, ...   (if the event has observers/commands)
IF: conditionName   (if the transition has a condition)
W: weight           (always included)
```

### Example

```typescript
import { ProcessBuilder, GraphBuilder, CallbackCondition } from '@camcima/finita';

const isComplete = new CallbackCondition('isComplete', () => true);

const process = new ProcessBuilder('workflow')
  .addState('draft', { initial: true })
  .addState('review')
  .addState('published')
  .addTransition('draft', 'review', { event: 'submit' })
  .addTransition('review', 'published', {
    event: 'approve',
    condition: isComplete,
  })
  .addTransition('review', 'draft', { event: 'reject' })
  .build();

const builder = new GraphBuilder();
builder.addState(process.getState('draft'));
builder.addState(process.getState('review'));
builder.addState(process.getState('published'));

const graph = builder.getGraph();

console.log(
  'Nodes:',
  graph.nodes.map((n) => n.id),
);
// ['draft', 'review', 'published']

for (const edge of graph.edges) {
  console.log(`${edge.source} -> ${edge.target}: ${edge.label}`);
}
// draft -> review: E: submit\nW: 1
// review -> published: E: approve\nIF: isComplete\nW: 1
// review -> draft: E: reject\nW: 1
```

### Using with a Process

```typescript
const builder = new GraphBuilder();
builder.addStateCollection(process);
const graph = builder.getGraph();
```

### Duplicate Prevention

Adding the same state twice (by name) does not create duplicate nodes or edges.

---

## Data Types

### `Graph`

```typescript
interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}
```

### `GraphNode`

```typescript
interface GraphNode {
  id: string; // State name
  label: string; // Display label (same as id by default)
  metadata: Record<string, unknown>; // State metadata
}
```

### `GraphEdge`

```typescript
interface GraphEdge {
  source: string; // Source state name
  target: string; // Target state name
  label: string; // Formatted label with event/condition/weight info
  metadata: Record<string, unknown>; // Event metadata (if the transition has an event)
}
```

**Import types:** `import type { Graph, GraphNode, GraphEdge } from '@camcima/finita'`

---

## Rendering with GraphViz (DOT)

Use the built-in `toDot()` method to produce DOT format output:

```typescript
const builder = new GraphBuilder();
builder.addStateCollection(process);

const dot = builder.toDot();
// Save to file and render: dot -Tsvg workflow.dot -o workflow.svg
```

Labels are written as DOT quoted strings: `\` and `"` are escaped, every line break (including the multi-part edge label's own) becomes DOT's `\n` escape, and any other control character becomes a space.

### DotOptions

| Option    | Type                           | Default | Description                                                                                              |
| --------- | ------------------------------ | ------- | -------------------------------------------------------------------------------------------------------- |
| `rankdir` | `"TB" \| "BT" \| "LR" \| "RL"` | `'LR'`  | Graph direction: `'LR'` (left-to-right), `'TB'` (top-to-bottom), etc. Invalid values throw `RangeError`. |

```typescript
// Top-to-bottom layout
const dot = builder.toDot({ rankdir: 'TB' });
```

Example output:

```dot
digraph {
  rankdir=LR;
  "draft" [label="draft"];
  "review" [label="review"];
  "published" [label="published"];
  "draft" -> "review" [label="E: submit\nW: 1"];
  "review" -> "published" [label="E: approve\nIF: isComplete\nW: 1"];
  "review" -> "draft" [label="E: reject\nW: 1"];
}
```

**Import types:** `import type { DotOptions } from '@camcima/finita'`

---

## Rendering with Mermaid

Use the built-in `toMermaid()` method to produce Mermaid stateDiagram syntax:

```typescript
const builder = new GraphBuilder();
builder.addStateCollection(process);

const mermaid = builder.toMermaid();
```

### MermaidOptions

| Option      | Type                           | Default | Description                                                                           |
| ----------- | ------------------------------ | ------- | ------------------------------------------------------------------------------------- |
| `direction` | `"TB" \| "BT" \| "LR" \| "RL"` | `'LR'`  | Diagram direction: `'LR'`, `'TB'`, `'RL'`, `'BT'`. Invalid values throw `RangeError`. |

```typescript
// Top-to-bottom layout
const mermaid = builder.toMermaid({ direction: 'TB' });
```

Multiline edge labels (event, condition, weight) are joined with `/` for single-line display.

Mermaid source is line-oriented, so every line break inside a state, event, condition or command name — `\n`, `\r`, `\u2028`, `\u2029` — is folded to `/` as well, in node and edge labels alike. A name therefore cannot end its statement and inject Mermaid of its own. `\`, `"` and `#` are written as the Mermaid entity codes `#92;`, `#quot;` and `#35;`. So are `;` (`#59;`), which also ends a statement, `%` (`#37;`), which can start a configuration directive, and consecutive colons (`#58;#58;`), which Mermaid cannot parse in a label.

Example output:

```mermaid
stateDiagram-v2
  direction LR
  s_draft : "draft"
  s_review : "review"
  s_published : "published"
  s_draft --> s_review : E: submit / W: 1
  s_review --> s_published : E: approve / IF: isComplete / W: 1
  s_review --> s_draft : E: reject / W: 1
```

**Import types:** `import type { MermaidOptions } from '@camcima/finita'`

---

## Custom Rendering

For other visualization tools (D3.js, Cytoscape, etc.), use `getGraph()` to access the raw data:

```typescript
const graph = builder.getGraph();

for (const node of graph.nodes) {
  // node.id, node.label, node.metadata
}

for (const edge of graph.edges) {
  // edge.source, edge.target, edge.label, edge.metadata
}
```
