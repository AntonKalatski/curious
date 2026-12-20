# The `.curious/` format

Read this before writing a node. A complete level 3 node to copy is in `assets/node.template.json`.

## Contents

- [Folder layout](#folder-layout)
- [`config.json`](#configjson)
- [`node.json`](#nodejson): every field, by level
- [A step](#a-step)
- [The `flow` view](#the-flow-view), [`sequence`](#the-sequence-view), [`parts`](#the-parts-view), [`events`](#the-events-view), [`states`](#the-states-view), [`stack`](#the-stack-view)
- [What the validator checks](#what-the-validator-checks)

## Folder layout

```
.curious/
├── config.json          settings (written by a person)
├── later.md             "for later": oddities noticed during scans
├── assets-index.json    project index (written by scan-assets.mjs)
├── index.json           short list of nodes (written by validate.mjs)
└── <map>/               one explained target
    ├── node.json
    └── <node>/node.json folder nesting is diagram nesting
```

Map and node folder names use Latin letters, digits and hyphens: `crafting`, `inventory`.

## `config.json`

```json
{
  "language": "en",
  "editor": null,
  "sections": { "digDeeper": true, "notes": false }
}
```

- `language`: the user's standing choice of language for new maps, and the interface language of pages that are not inside a map. A map carries its own language (see `language` below). The viewer's interface is translated into `en`, `es`, `ru`, `zh`, `ja`, `ko`, `de` and `pt` (files in `assets/viewer/lang/`); a map in any other language is shown with the interface in the browser's language, or in English.
- `editor`: set this in personal `~/.curious/config.json` (not in a project's `.curious/config.json`, which is ignored for security): `"code -g {path}:{line}"`, or as an array `["rider", "--line", "{line}", "{path}"]`.
- `sections`: personal sections the scan writes.
- `hideFromGit`: set to `false` to allow committing `.curious/`. By default the scan adds the folder to `.git/info/exclude`, which is local to the machine.

## `node.json`

Paths (`path`) are relative to the repository root, with `/`.

| Field | Level | Meaning |
| --- | --- | --- |
| `id` | always | equals the folder name |
| `overview` | project overview root | `true` on the root of the project overview map: the viewer's home page leads with it |
| `language` | map root | the language the map is written in, as a two-letter code: `en`, `ru`, `ja`, ...; the viewer's interface follows it |
| `name` | always | the name as in the code: `CraftingBench.Craft(id)`, `Inventory` |
| `title` | recommended | a headline in plain words: "What the pool does when asked for a unit" |
| `role` | always | one short line (up to ~12 words): what it means to a person; put details in `summary` |
| `summary` | always | two or three sentences: what and why |
| `kind` | always | `code`, `asset` or `package` |
| `level` | always | `1`, `2` or `3`: the level it is explained at |
| `path`, `line` | if any | where it lives |
| `pattern` | if any | what the technique is called |
| `view` | with children or a diagram | `flow`, `sequence`, `parts`, `events`, `states`, `stack` |
| `focal` | optional | `true` on 1–2 key nodes per diagram (entry point, main orchestrator, bottleneck) to give them editorial accent |
| `children` | with children | child ids in order; each has its own folder |
| `steps` | 2+ | steps in order, see below |
| `assets` | 2+ | `[{ "path", "role" }]` |
| `calledBy` | `flow` nodes | `[{ "name", "role", "path", "line" }]`: who calls this and when; shown on the diagram above the steps |
| `context` | 3 | what goes in, what comes out, anything else needed before reading the steps |
| `data` | 3 | `[{ "name", "type", "why" }]`: where the state lives and why that way |
| `why` | 3, with steps | why it is built this way |
| `breaksIf` | 3, with steps | a list: what breaks if... |
| `digDeeper` | by setting | a list of topics; each becomes a button with the request `/curious deeper: <topic>` |
| `notes` | by setting | `[{ "name", "role" }]`: the 5 to 7 main classes, for handwritten notes |
| `links` | `parts` nodes | `[{ "from", "to", "label" }]`: dependency arrows between children, `from` uses `to`; ids must be in `children`; list the strongest links first, the diagram shows the first eight at rest |
| `facts` | if known | short measured facts shown on the card: `["38 files", "52 types"]` |
| `group` | for sets | `{ "count": 102, "unit": "types", "examples": ["A", "B", "C"] }`; optional `"all": [...]` lists every member, shown in the breakdown |
| `closed` | for packages | `true` until the package is expanded |
| `ref` | for references | path to a node explained elsewhere, e.g. `crafting/bench/inventory`; then only `id`, `name`, `ref` are needed |
| `commit` | in a git project | `git rev-parse HEAD` at scan time; "code changed" is computed from it |
| `hashes` | optional | `{ "path/to/File.cs": "<sha256>" }`: exact file fingerprints at scan time; when set, staleness compares against these hashes even for untracked or uncommitted files |
| `ignoredLines` | optional | list of line numbers inside `codeRange` intentionally omitted from `steps` |
| `scannedAt` | always | scan date, `YYYY-MM-DD` |

### A step

```json
{ "text": "Finds the recipe by id", "line": 12,
  "code": "var recipe = _recipes.Find(id);",
  "example": "_recipes.Find(\"health_potion\") -> HealthPotion.asset",
  "by": "RecipeBook",
  "child": "recipe-book" }
```

- `text` is required. `line` is a line of the node's `path`; if the step is in another file, give the step its own `path`.
- `code` is the file's line, verbatim (the indent may be dropped). The validator checks that it is on line `line`.
- `by` names who performs the step, when it is another object: a class, an interface, a service. It is shown on the step's card.
- `child` is a child id, when the step goes into another node: the step's card shows that node's name and opens it on click. With `child` set, `by` is not needed.

### The `flow` view

Needs `steps`. The node is whoever drives the process; it is drawn as a frame, the steps as cards top to bottom. `codeRange: [10, 17]` sets which lines the "code" view shows; without it the range runs from the first step to the last.

### The `sequence` view

Needs `participants` and `messages`. Use when 2–5 classes or services exchange calls back and forth.

```json
"participants": [
  { "id": "ui", "name": "CraftingScreen", "role": "Handles click", "kind": "code", "focal": true },
  { "id": "bench", "name": "CraftingBench", "role": "Runs crafting", "kind": "code" },
  { "id": "inv", "name": "Inventory", "role": "Stores items", "kind": "code" }
],
"messages": [
  { "from": "ui", "to": "bench", "text": "Craft(recipeId)", "path": "Assets/Scripts/CraftingScreen.cs", "line": 14 },
  { "from": "bench", "to": "inv", "text": "HasAll(recipe.cost)", "path": "Assets/Scripts/CraftingBench.cs", "line": 10 },
  { "from": "inv", "to": "bench", "text": "true / false", "reply": true }
]
```

Set `"reply": true` on return/response arrows to draw them dashed. Aim for at most 5 participants and 14 messages.

### The `parts` view

Needs `children`. The node is drawn as a frame, the children as cards inside it.

### The `events` view

```json
"events": {
  "signal": "ItemCraftedSignal",
  "publishers": [{ "name": "CraftingBench.Craft", "role": "when", "path": "...", "line": 15 }],
  "listeners":  [{ "name": "HudController.OnCrafted", "role": "what it does", "path": "...", "line": 19 }]
}
```

Set `"ordered": true` inside `events` when the listeners are called in a defined order and are listed in it; the diagram then numbers them.

### The `states` view

```json
"states": [{ "name": "Build", "role": "The player places units", "focal": true }],
"transitions": [{ "from": "Build", "to": "Fight", "on": "StartFight() is called", "path": "...", "line": 9 }]
```

Transitions between distinct states are drawn as routed SVG arrows with trigger labels; self-transitions (`from === to`) render as a loop badge inside the state card.

### The `stack` view

Needs `children`. It has no diagram of its own: the children's diagrams are shown one under another. Handy for the root of a map.

## What the validator checks

- `node.json` parses, `id` equals the folder name, the required fields are present;
- every child has a folder, `ref` points to an existing node;
- every `path` exists inside the project, `line` is not past the end of the file;
- a step's `code` is on the given line, verbatim;
- the view has its data (`steps`, `participants`/`messages`, `events`, `states`, `children`);
- at level 3 a node with steps has `why` and `breaksIf`;
- non-fatal density warnings when a diagram exceeds editorial limits (> 9 `parts` children, > 12 `links` or `flow` steps, > 5 `sequence` participants, or > 2 `focal` nodes).
