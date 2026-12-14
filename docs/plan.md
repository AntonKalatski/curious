# Curious: plan

Based on the [design](design.md).

## Done

| Step | What | How it was checked |
| --- | --- | --- |
| 1 | Skill folder `skills/curious/`: `SKILL.md`, `references/`, `scripts/`, `assets/` | `install.mjs` links it into the tools; scripts run through the link |
| 2 | `scan-assets.mjs`: GUIDs, script <-> asset references, assemblies, packages, type index | run on sample projects and large Unity repositories (thousands of types, under a second) |
| 3 | Node format, `validate.mjs`, `index.json` | a sample map passes; each error kind was triggered once by hand |
| 4 | `serve.mjs` and `editor.mjs` | paths outside the project are refused; commands checked for each editor family on macOS and, by simulation, on Windows |
| 5 | Viewer: all four diagram kinds, the "diagram / code" switch, node breakdown, breadcrumbs, links | looked at in a browser on a sample map kept outside the repository |
| 6 | "Code changed" mark, live update, interface in eight languages | a node file was edited and the page redrew without a reload |
| 7 | `export.mjs`, cache-first rules and size estimate in `SKILL.md` | export run on a sample map |
| 8 | Real runs of `/curious` on large Unity projects: a class with its neighbors, a package, a gameplay loop, a whole-project overview | the maps open, links open VS Code and Rider at the line, the validator reports no errors |
| 9 | Project overview: a `stack` root, parts that are named but not explained with a "Want to know more?" button, `deps.mjs`, dependency arrows laid out by `link-layout.js` | 45 layouts checked by a script for merged lines, arrows under cards and clashing labels; looked at in a browser |
| 10 | Code style in `docs/code-style.md` with an ESLint check; concise README and docs | `npm run lint` reports nothing; all links resolve |
| 11 | Google Antigravity native plugin (`plugin.json`), `query-index.mjs`, Windows path/launcher fixes, responsive viewer grid, wide mode, `⌘K`/`Ctrl+K` search, SVG/PNG export, demo map (`examples/crafting-demo`) | Verified end-to-end on Windows + Antigravity; `npm test` and 3-OS GitHub Actions CI pass |
| 12 | MIT License, `CONTRIBUTING.md`, GitHub repository and CI | `LICENSE` in root, CI checks Node 18 & 22 on Linux, macOS, and Windows |

## Next

| Step | What | Done when |
| --- | --- | --- |
| 13 | Real Unity Editor click-to-open verification on Windows and Linux | a click opens the chosen IDE at the exact line on a real Unity machine |
| 14 | End-to-end runs in Cursor and Grok Build | `/curious` runs in each and produces a valid map |
| 15 | A fresh agent follows `SKILL.md` end to end with no other help, including "deeper <address>" on an overview | the map passes the validator and the page updates in place |
| 16 | Viewer UI translations (beyond English and Russian) reviewed by native speakers | corrections applied |

## Later, if needed

- More diagram kinds for games: "frame", "data", "assemblies".
- Reading the editor from Unity's settings on Linux.
- A window inside Unity that shows a node next to the asset.
