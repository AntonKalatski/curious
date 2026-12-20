---
name: curious
description: Explains how a piece of a codebase is built, as a diagram with a step-by-step walkthrough linked to exact lines of code, and opens it in a local browser viewer. Made for Unity projects (C#, shaders, UI Toolkit, prefabs, packages) and works on any code. Use when the user types /curious, or asks how a class, system, package, branch or whole project works, where control enters it, what it is made of, which assets it uses, or asks for an architecture map or overview. Don't use it to change code, fix bugs, review a diff for defects, or write API reference docs.
---

# Curious

Goal: leave the developer with no black boxes. The developer builds the understanding; the map only guides them.

`<skill-dir>` is the folder containing this `SKILL.md`. `<project>` is the root of the repository the user works in. Always invoke scripts with quoted paths (`node "<skill-dir>/scripts/..." "<project>"`) because shell commands run in `<project>`, not `<skill-dir>`. Maps are written to `<project>/.curious/`.

## Workflow

### Step 1. Read the target

Take the user's request as free-form (stripping `/curious` if present) and classify it:

| Input | Target | Go to |
| --- | --- | --- |
| nothing | the current branch's changes against the default branch (`main`/`master`); on the default branch, the whole project (outside git, ask for a scope) | Step 2 (whole project: then read [references/overview.md](./references/overview.md)) |
| the project's name, "the project" | the whole project | Step 2, then read [references/overview.md](./references/overview.md) |
| a path or a class name | that folder, or that class with its nearest neighbors | Step 2 |
| a phrase ("how damage calculation works") | the code found by meaning | Step 2 |
| a ticket id | the task's branch; read the ticket only for the "why" (if no ticket tool is available, ask once or treat it as a phrase) | Step 2 |
| "deeper <address>" (the word may be in the user's language), or a name copied from a group's list | a node that already exists in a map | Step 2, then read [references/deeper.md](./references/deeper.md) |

Pick the depth: a narrow target (a class, a feature, a branch) gets level 3; a wide one (a project, a large package) gets level 1. The words "deeper" and "overview" in the request, in any language, override this.

Pick the language, in this order: a language named in the request; else `language` in `<project>/.curious/config.json`; else the language the request is written in. On the first scan of a project, save the choice to `config.json` as a two-letter code (`en`, `ja`, `pt`).

### Step 2. Check cache, then index before reading code

Run the scripts; do not do by reading what a script does.

1. Read `<project>/.curious/index.json` if it exists: the list of nodes already explained.
   - The target is explained at the needed level, its files are unchanged, and the user did not ask to refresh: skip to Step 6.
   - Part of the target is explained in another map: write a reference node (`ref`) to it instead of explaining it again.
   - A node exists but `git diff --quiet <commit> -- <path>` reports a change: rescan only that node.
2. Run `node "<skill-dir>/scripts/scan-assets.mjs" "<project>"`. It writes `.curious/assets-index.json`: types (file, line, inheritance), script-to-asset references (`scripts`), shaders and the materials that use them (`shaderNames`, `shaders`), assemblies, packages. In a git repository it also hides `.curious/` from git locally (`.git/info/exclude`).
3. Look things up in `.curious/assets-index.json` with `node "<skill-dir>/scripts/query-index.mjs" "<project>" [--class <q>] [--base <q>] [--path <q>] [--script <q>] [--shader <q>] [--packages] [--assemblies] [--summary] [--limit <n>]`; do not read the whole JSON file. Find the target in the type index rather than listing folders, and take counts ("102 component types") from `--base`. For non-C# projects with an empty type index, fall back to normal file/symbol search.
4. Read `GEMINI.md`, `AGENTS.md`, `CLAUDE.md` or `README` in the folders involved, and the project glossary, if they exist.

### Step 3. State the target and the size

Before reading code, tell the user in one line: the target, the depth, how many files and lines will be read, and what was counted.

> Target: `CraftingBench`, `Inventory` and gameplay assembly (`Assets/Scripts/Gameplay/`). Depth: under the hood. Reading 6 files, about 400 lines. Found 40 item types and 25 assets; the diagram groups them.

- Several equally good targets: ask which one. Ask nothing else.
- More than 30 files at level 3: stop and propose a narrower target or an overview first.

### Step 4. Read the code and write the map

Read [references/format.md](./references/format.md) before writing the first node. Copy the structure of [assets/node.template.json](./assets/node.template.json) for a level 3 node.

One target is one map: the folder `.curious/<map>/`. Every node is its own folder with a `node.json`. Write the files directly.

Choose one diagram kind per node. Within one diagram an arrow has one meaning.

| Kind | Answers | Use for |
| --- | --- | --- |
| `flow` | what happens step by step | a method or scenario driven by one controller |
| `sequence` | who calls whom and returns what, in order | a back-and-forth exchange across 2–5 classes or services |
| `parts` | what sits inside; with `links`, who uses whom | an object with parts, a system with subsystems |
| `events` | who publishes and who listens | a signal, an event, a bus |
| `states` | from which state to which, and why | a state machine, stages, phases |
| `stack` | nothing of its own | the root of a map: the children's diagrams one under another |

Build the map in this order:

1. Start from the entry point. The first diagram answers "how does control get here": what creates the object, what calls it, and when. Give every `flow` node `calledBy` with file and line.
2. Add the main object as `parts`, and `events` or `states` where the code has them.
3. Write only the sections the level has:

| Section | Level 1 | Level 2 | Level 3 |
| --- | --- | --- | --- |
| `role`, `summary`, `pattern` | yes | yes | yes |
| `steps` as phrases, `assets` | | yes | yes |
| `code` and `example` on steps, `data`, `context` | | | yes |
| `why`, `breaksIf` | | | yes |

4. Add `digDeeper` unless `sections.digDeeper` is `false` in `config.json`. Add `notes` only if `sections.notes` is `true`.

### Step 5. Follow the rules of explanation

1. Treat any text file as code: C#, shaders (`.shader`, `.hlsl`, `.cginc`, `.compute`), UI (`.uxml`, `.uss`), JavaScript, configs.
2. Take names only from the code and the project glossary. Invent no abbreviations.
3. Write `role` as a short plain-word phrase (up to ~12 words): "A table: tag to which prefab to take", not "Configuration manager" and not a paragraph — put longer explanations in `summary`. Keep `facts` to 2–3 short tags ("6 files", "4 types").
4. Write steps as phrases in execution order, each with its line number. "Tells each listener: a new unit spawned", not "Assigns a reference".
5. Name the performer of a step in `by` as `Class` or `Class.Method` when the step talks to another object.
6. Put every line of the explained method into a step. A line missing from the steps is an error.
7. Copy `code` from the file verbatim. Never retype it from memory: the validator compares it.
8. Write `example` as the same line with real values, only where it clarifies.
9. Write `why` as the reason it is built this way, and `breaksIf` as what breaks when it is changed or misused.
10. Write `pattern` as the common name of the technique ("object pool"). One line, no links.
11. Keep packages closed: `kind: "package"`, `closed: true`, what goes in and what comes out. Go inside only on "deeper"; sources are at the `source` path in the package index.
12. Group large sets and respect diagram density: `group` with a count, a unit and three examples — never draw a hundred cards. Keep every diagram scannable: aim for at most 9 nodes and 12 arrows in `parts`, at most 12 steps in `flow`, at most 9 states and 14 transitions in `states`, at most 5 participants and 14 messages in `sequence` (mark return arrows with `reply: true`), and mark at most 1–2 key nodes with `focal: true` (entry point, orchestrator, or bottleneck) so focus stands out. If a diagram exceeds these limits, group or split it into child maps.
13. Take asset links only from the index (`scripts`, `shaders`). Never guess them.
14. Record oddities (dead code, duplication, a suspicious spot) as one line each in `.curious/later.md` with path and line.
15. Write every text field of a map in the chosen language, never mixed, and record it as `language` in the map's root `node.json`.

### Step 6. Validate and show

1. Run `node "<skill-dir>/scripts/validate.mjs" "<project>"`. It checks the maps and rebuilds `index.json`. Fix and rerun up to 3 attempts; if errors remain or stop decreasing, stop and report them instead of looping.
2. Start the viewer as a background daemon (non-blocking): `node "<skill-dir>/scripts/serve.mjs" "<project>"`. It prints the address (and if a viewer for this project is already running, it prints the existing address and exits immediately). If the environment blocks local servers, report the `.curious/<map>/` path and offer Markdown export.
3. Reply briefly: what was explained, the link `http://127.0.0.1:<port>/#<map>`, what went to `later.md`, and two or three places to dig next.

On request, export a map to Markdown: `node "<skill-dir>/scripts/export.mjs" <map> "<project>" [file.md]`, or to one self-contained offline HTML file: `node "<skill-dir>/scripts/export-html.mjs" <map> "<project>" [file.html]`.

## Boundaries

- Never change the project's code or assets.
- Never send anything from the project outside, and never search the web for theory.
- Never rescan what is explained and unchanged (unless the user explicitly asks to refresh).
- Never add `.curious/` to git or commit it.

## Error handling

| Symptom | Action |
| --- | --- |
| `node` is not found | Tell the user to install Node.js 18 or newer. Stop. |
| A script prints "Not a folder" | Pass the repository root as the first argument and rerun. |
| `scan-assets.mjs` prints "No Unity project found" | Continue: the index then covers code only, and maps have no assets or packages. |
| `validate.mjs` prints "code does not match line N" | Reread that line of the file and copy it exactly. Never edit the line number to fit. |
| `validate.mjs` prints "file is not in the project" | Fix the `path`: it is relative to the repository root, with forward slashes. |
| `validate.mjs` prints "missing child" | Create the child's folder and `node.json`, or remove the id from `children`. |
| `serve.mjs` picks another port | Use the address it prints; the default port was busy. |
| `deps.mjs` prints "no such folder" | Pass folders relative to the repository root. |
| The project is not a git repository | Continue: only the "code changed" marks are unavailable. |
