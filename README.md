# Curious

An AI coding agent skill that builds readable architecture diagrams and line-linked code walkthroughs in a local browser viewer. Made for Unity projects (C#, shaders, UI Toolkit, prefabs, packages) and works on any codebase.

The agent draws the map; you walk it yourself — no black boxes.

![Curious viewer showing a crafting walkthrough in dark Amethyst theme](docs/images/demo-crafting.png)

![Curious sequence diagram with focal highlight in light Paper theme](docs/images/demo-sequence-paper.png)

Try the included demo right now (no AI agent needed):

```bash
node skills/curious/scripts/serve.mjs examples/crafting-demo
```

## Quick Start

Requires **Node.js 18+**. Zero runtime dependencies, no build step.

**Option 1 — let your AI agent install it (easiest):** open Claude Code, OpenAI Codex, or Google Antigravity and paste:

```text
Install the Curious skill from https://github.com/AntonKalatski/curious
```

**Option 2 — from a terminal (2 commands, macOS / Linux / Windows):**

```bash
git clone https://github.com/AntonKalatski/curious.git curious
node curious/install.mjs
```

The installer connects Curious automatically to **Claude Code**, **OpenAI Codex** (`~/.agents/skills`), and **Google Antigravity** (native plugin).

- **Other tools (Cursor, Grok Build, etc.):** `node curious/install.mjs --dir <skills-folder>`
- **No `git`:** download the ZIP from [Releases](https://github.com/AntonKalatski/curious/releases), unzip, and run `node install.mjs` (or ask your agent to install it from that folder)
- **Update:** `git -C curious pull && node curious/install.mjs`

## Examples

Open your project in Claude Code, Codex, or Antigravity and ask in any language:

### 1. Understand a class and its neighbors

```text
/curious CraftingBench and Inventory
```

Produces a **step-by-step flow** starting from the entry point (`Called by: CraftingScreen.OnCraftClick`), every line of the method explained in plain words, live examples, `Why it is built this way`, `What breaks if`, and linked Unity assets.

### 2. Trace how a feature works

```text
/curious how damage calculation works
```

Finds the relevant classes across the repo, traces control flow across files, and lets you flip between **diagram** and **code** view with syntax highlighting (C#, ShaderLab, HLSL, UXML, USS, JS, JSON, YAML).

### 3. Review your current branch

```text
/curious
```

With no arguments, maps what changed on your current branch against `main`/`master` (or builds a whole-project overview if you are on the default branch).

### 4. Map a folder or the whole project

```text
/curious overview Assets/Scripts/Gameplay
```

Builds a cheap level-1 architecture map: subsystems as cards, dependency arrows calculated by script (`deps.mjs`), and a **"Want to know more?"** button on every card so you only spend tokens on the parts you care about.

### 5. Drill deeper into a subsystem or Unity package

```text
/curious deeper ObjectPool
```

Expands a closed package or upgrades an existing node in place from overview → system → under the hood. The open browser page live-reloads automatically.

### 6. Export a map for a PR, ticket, or colleague

Markdown:

```bash
node curious/skills/curious/scripts/export.mjs crafting path/to/project crafting.md
```

Or one self-contained offline HTML file (opens by double-clicking, no server needed):

```bash
node curious/skills/curious/scripts/export-html.mjs crafting path/to/project crafting.html
```

## Viewer Highlights

- **5 diagram kinds:** step-by-step `flow`, lifeline `sequence`, module `parts` with dependency arrows, `events` (publishers → signal → listeners), and `states` with routed transition arrows.
- **Editorial clarity:** flat 4px-grid cards without drop shadows, `focal` highlighting for 1–2 key nodes per diagram, and soft complexity budgets in `validate.mjs`.
- **Clean navigation:** click a card to pin its incoming (green) and outgoing (blue) arrows, toggle **wide diagram mode**, or jump anywhere with **`⌘K` / `Ctrl+K` / `/`**.
- **One-click IDE jump:** clicking any `File.cs:42` link opens your Unity script editor (Rider, VS Code, Cursor, Windsurf, Visual Studio, Zed, Sublime Text) at that exact line.
- **Export & themes:** 4 dark themes + light editorial **Paper** theme (WCAG-checked), 8 UI languages, and one-click **SVG / PNG / standalone HTML** export right from the header.

## Advanced & FAQ

<details>
<summary>Custom editor command (if not using Unity's setting, or on Linux)</summary>

By default Curious reads Unity's External Script Editor on macOS and Windows. To override it (or configure an editor on Linux), create `~/.curious/config.json`:

```json
{ "editor": ["code", "-g", "{path}:{line}"] }
```

For security, `editor` commands inside a cloned repository's `.curious/config.json` are ignored.

</details>

<details>
<summary>Open saved maps without an agent</summary>

Maps are stored in `<your-project>/.curious/`. Reopen them anytime without spending tokens:

```bash
node curious/skills/curious/scripts/serve.mjs path/to/project
```

</details>

<details>
<summary>Privacy, Git, and limitations</summary>

- **Local only:** Curious's scripts and viewer bind to `127.0.0.1` only and make zero external network requests. How your AI agent processes source code depends on the tool you use.
- **Kept out of Git by default:** `.curious/` is added to `.git/info/exclude` (local only). To commit maps, set `"hideFromGit": false` in `.curious/config.json` and re-run `scan-assets.mjs`.
- **Heuristics:** Type counts and folder dependencies (`scan-assets.mjs`, `deps.mjs`) use fast text heuristics rather than a full C# compiler.

</details>

<details>
<summary>Repository layout & developer docs</summary>

- Architecture & design: [docs/design.md](docs/design.md)
- Roadmap: [docs/plan.md](docs/plan.md)
- Code style & ESLint: [docs/code-style.md](docs/code-style.md)
- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md)

```text
plugin.json          Google Antigravity plugin manifest
install.mjs          Connects Curious to Claude Code, Codex, Antigravity (--dry-run, --dir)
examples/            Ready-to-open Unity crafting demo
test/                Cross-platform smoke tests (npm test)
skills/curious/      Skill instructions (SKILL.md), scripts/, references/, browser viewer
```

</details>

## License

[MIT](LICENSE). Syntax highlighting uses bundled [highlight.js](https://highlightjs.org) (BSD-3-Clause).
