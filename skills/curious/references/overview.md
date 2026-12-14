# Project overview

Read this when the target is the whole project.

Write one map at level 1 with a `stack` root marked `"overview": true`. Order the diagrams from the heart of the project outward:

1. **How it starts** (`flow`): from the first scene or entry point to the main loop. What starts first, which startup steps run, when the player gets control. If the start is driven by a signal or event, put its `events` diagram right after this one.
2. **Layers and dependencies** (`parts` with `links`): the top-level areas of the code as cards, each a `ref` to its frame below. Take the arrows from `node "<skill-dir>/scripts/deps.mjs" "<project>" <folder> <folder> ...`; never work them out by reading.
3. **What it is made of** (`parts`), one frame per top-level area, from the core of the project to its edges. Show at most seven cards per frame, the ones the rest depend on; put the others into one group card with `group.all` listing every name. Put a signal or event diagram right after the area that owns it.
4. **Packages**, last: first the project's own local packages, then the packages from the manifest grouped by origin (the team's own, the engine's, third-party), every package node closed.

Rules:

- Read documentation before code. Take each subsystem's role from `GEMINI.md`, `AGENTS.md`, `CLAUDE.md` or `README` in its folder. Read code only for the entry point and for a subsystem with no description.
- Write each subsystem card as a placeholder: `name`, `role`, `summary`, `kind`, `level: 1`, `path` to its folder, and `facts` with the file and type counts that `deps.mjs` prints. Do not go inside. The viewer marks it "not explained yet" and gives the reader a button with the request to explain it.
- Run `deps.mjs` on the subsystems shown in a frame and write the result as that frame's `links`, strongest first.
- Write a subsystem that already has its own map as a `ref` to that map's root.
- Stay within about 30 files. An overview that needs more is going too deep.
