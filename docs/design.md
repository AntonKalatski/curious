# Curious: design

## Why

A Unity developer, at any moment and for any piece of a project, gets a readable diagram with an explanation: what it is, why it exists, how it works under the hood, which assets it involves. Every node leads to the code or the asset. The aim is that no black boxes remain in the project, and that the knowledge is built in the developer's head, not in the AI's.

The rules of explanation come from a practical method of reading unfamiliar code with an AI agent.

## Goals

- One command, `/curious`, with no required arguments.
- Three levels of depth; at the third, the developer understands enough to write the system themselves.
- Explanations in plain language, in the language of the request; names from the code and the project glossary.
- Script <-> asset links are read from project files, not guessed by the model.
- The diagram is readable: cards, a decent font, flex layout, minimal decoration.
- A click opens the file in the developer's editor or reveals it in the file manager.
- The viewer's code is small single-purpose files with no build step.
- Scanning is cheap: cache first, scripts for mechanical work, depth on demand.

## Not doing

- Cloud and sharing by link.
- A window inside Unity (possibly later).
- Web search for articles and theory: one line, "known as", instead.
- Generic web/server diagram catalogs: this tool focuses on diagram kinds useful for game and application code.
- Questions to the developer before a scan, except when several targets fit equally.

## Must not happen

- Descriptions without line links: "the manager manages the logic" is the same black box.
- Invented asset links.
- A diagram where arrows mean different things: a call and an order in time mixed together.
- Steps skipped silently: a line of the method missing from the steps is a mistake.
- Anything from the project sent outside: no CDN, no external requests.

## Approaches

| Approach | What it is | Why yes or no |
| --- | --- | --- |
| A. Mermaid-text diagrams | generate `.mmd` files and render them | Mermaid text cannot carry structured level-3 walkthroughs, line checks, or Unity asset links cleanly |
| **B. JSON-per-node + browser viewer** | a skill, an asset scanner, JSON storage, a browser viewer | **chosen**: structured data fits validation, code views, and assets with zero build step |
| C. Viewer inside Unity | the same, but an editor window | needs a package in every project and Unity running; graph layout costs more |

## How it is built

One skill folder, `skills/curious/`, in the common Agent Skills format: `SKILL.md` with the workflow, `references/` read on demand, `scripts/`, `assets/`, plus a root `plugin.json` for Google Antigravity. `install.mjs` connects it to the supported tools found on the machine (Claude Code, OpenAI Codex / `~/.agents/skills`, Google Antigravity); any other tool gets it through `--dir`. Node 18+, no npm runtime dependencies, no build.

### The `/curious` command

The target is read from the free text after the command:

| Input | What gets explained |
| --- | --- |
| nothing | the branch's changes against the main branch; on main, a project overview |
| a path or a class name | the folder, or the class with its neighbors |
| a phrase | the code found by meaning |
| a ticket id | the task's branch; the ticket gives the "why" |
| "deeper ..." | an existing node gets the sections it lacks; a package is expanded |

Default depth: a narrow target gets level 3, a wide one level 1. Before the scan the agent states the target, the depth and the size in one line.

### Levels and sections

| Section | 1: overview | 2: system | 3: under the hood |
| --- | --- | --- | --- |
| What and why, what it is called | yes | yes | yes |
| Steps as phrases, assets | | yes | yes |
| A step on a live example, data, context | | | yes |
| Why it is built this way, what breaks if | | | yes |

A section the level does not have is not written. Personal sections do not depend on the level and are switched in `.curious/config.json`: "where to dig" (on by default) and "for your notes" (off by default).

### Diagram kinds

They are not mixed within one diagram; a caption above each says how to read it.

| Kind | Question | How it is drawn |
| --- | --- | --- |
| In order (`flow`) | what happens step by step | a frame for whoever drives it, a "called by" line, numbered steps top to bottom, each linked to its line; a "diagram / code" switch with syntax colors |
| What it is made of (`parts`) | what sits inside | nested cards; with `links` in the node, arrows that mean "uses", laid out by `link-layout.js` |
| Events (`events`) | who publishes and who listens | the signal in the middle, publishers left, listeners right in call order |
| States (`states`) | from which to which, on what occasion | a card per state with its outgoing transitions |
| `stack` | none | the root of a map: the children's diagrams one under another |

A node is a card with two lines: the name from the code and the role in plain words. A stripe or border tells the kind: project code, asset, closed package.

Candidates for later, for games: "frame" (what runs every tick, in what order), "data" (config to runtime to save), "assemblies" (the asmdef graph).

### Rules of explanation

A map starts from the entry point: who creates the object, who calls it and when. The rules are in [SKILL.md](../skills/curious/SKILL.md), Step 5. The main ones: names only from the code; steps as phrases with line numbers; every line of the method lands in a step; code is quoted verbatim; "why" and "what breaks if" at level 3; packages are closed until asked; large sets are grouped; oddities go to "for later" without touching the code.

### Storage: `.curious/`

A folder at the project root. By default the scan hides it from git locally (`.git/info/exclude`); committing it is the developer's decision. It exists so that nothing is scanned twice, nodes can be deepened one at a time, and other agents can read finished explanations. The format is in [references/format.md](../skills/curious/references/format.md).

### Scripts

| Script | Job |
| --- | --- |
| `scan-assets.mjs` | project index: GUID to path, script <-> asset references, assemblies, packages, types with inheritance |
| `query-index.mjs` | cross-platform compact lookup over `assets-index.json` (classes, base types, paths, shaders, packages) |
| `deps.mjs` | heuristic folder-to-folder dependency counts for `parts` diagram links |
| `validate.mjs` | checks the maps (types, paths, line ranges, callers, exact quoted code) and builds `index.json` |
| `serve.mjs` | local server on `127.0.0.1`: viewer UI, node tree, file lines, multi-file "code changed" marks, live update, open in editor |
| `editor.mjs` | picks the command for the developer's editor (macOS, Windows, Linux) |
| `export.mjs` | a map as one Markdown file |

Simplifications with a known ceiling: types and asset references are found as text, without parsing C# or YAML.

### Opening files

The editor is, in order: the `editor` command from personal `~/.curious/config.json` (project `.curious/config.json` is never trusted for editor commands); the editor chosen in Unity (read on macOS and Windows); the system default application. Go-to-line works for JetBrains IDEs, the VS Code family, Visual Studio, Zed and Sublime Text; any other editor opens the file without a line.

The server opens and reads only paths inside the project, runs programs without a shell, and rejects requests from another host or origin.

### Viewer

A page of small ES modules, loaded by the browser directly. The diagrams are on the left, the breakdown of the selected node beside them. System fonts, thin borders, two colors with a meaning (code, asset) and a dashed border for a package; every size and color is a CSS variable in one place. Four dark themes (Amethyst, Graphite, Indigo, Dusk); the switch is in the header. Interface strings live in `lang/`, one file per language, eight so far; the interface follows the language the open map was written in.

The viewer shows the sections present in the node's data, remembers which are folded, marks a node "code changed" when any of its referenced files changed after the scan commit, and redraws when the agent writes a node. It adapts grid columns to keep cards readable, supports wide diagram mode, pins incoming/outgoing arrows on click, provides quick search (`⌘K` / `Ctrl+K` / `/`), and exports standalone SVG/PNG diagrams. The "where to dig" and "expand package" buttons copy a ready request: the viewer does not start the agent.

## Saving tokens

1. **Cache first.** Before a scan the skill reads `index.json`. A target explained at the needed level with unchanged files is not scanned.
2. **Refresh only what is stale.** If some files changed, only their nodes are rescanned.
3. **Scripts do the mechanics.** Finding a class, counting heirs, linking assets.
4. **Depth on demand.** Sections by level; packages closed; a node from another map is a reference.
5. **An estimate before the scan.** The agent names the number of files and lines and, on a large target, stops and suggests narrowing it.

## Decisions made by the builder

- JSON per node instead of Mermaid text.
- No graph library: every kind is laid out with plain CSS. A free graph with arrows in all directions is not supported.
- System fonts, not a bundled font file.
- Includes a ready-to-open demo (`examples/crafting-demo`) and zero-dependency cross-platform smoke tests (`test/smoke.mjs`).
- "For later" is one `later.md` per project, not a field on each node.
- Outside a git repository the "code changed" mark is not computed.
