# Going deeper in place

Read this when the request is "deeper <address>" or a name copied from a group's list. The viewer copies the word "deeper" in the map's language ("глубже", "tiefer", "詳しく"); an address is a node path such as `project/gameplay/crafting`.

The address is a node path inside `.curious`, for example `project/gameplay/combat`. The viewer's "Want to know more?" button copies exactly this. Explain that node where it stands:

1. Keep the node's folder, its `id` and its place in the parent. Rewrite its `node.json` at the new level and add its children as subfolders. Never start a separate map.
2. Take a placeholder from level 1 to level 2: its main classes, how they connect (`links` from `scripts/deps.mjs`), its entry point (`calledBy`), its assets.
3. Go to level 3 only on the next "deeper", for one scenario or class at a time.
4. Touch nothing else in the map. The page the user has open redraws by itself when the files change.
5. Apply the size estimate and the 30-file limit to this one node.

A name copied from a group's list (`/curious com.unity.timeline`) has no node yet. Add it as a new child of the node that holds the group, `kind: "package"` for a package, so it appears on the same page next to the group.
