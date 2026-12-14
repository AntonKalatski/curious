#!/usr/bin/env node
// Who uses whom: dependencies between folders of code, counted by a script instead of by reading.
// Usage: node deps.mjs <project root> <folder> <folder> [...]   (folders relative to the project root)
// Prints JSON: { modules: [{ path, files, types }], links: [{ from, to, types, examples }] }
// A link from A to B means: files in A mention types declared in B. `types` is how many different ones.
//
// ponytail: a "use" is a capitalized word in the file that equals a type name declared in another
// folder. Ceiling: a property or namespace with the same name as a type counts as a use, and a
// name declared in several of the folders is skipped as ambiguous. Good for "who leans on whom",
// not for an exact count. Upgrade path: a real C# parser (Roslyn).
import fs from 'node:fs';
import path from 'node:path';
import { walk, inside, rel, isMain, projectRoot, readLines } from './lib.mjs';
import { TYPE_RE } from './scan-assets.mjs';

const MAX_EXAMPLES = 5;

/** One folder as a module: the text of its C# files and the names of the types they declare. */
function readModule(root, folder)
{
    const absolute = inside(root, folder);
    if (!absolute || !fs.existsSync(absolute))
    {
        throw new Error(`no such folder in the project: ${folder}`);
    }

    const texts = [];
    const types = new Set();
    for (const file of walk(absolute))
    {
        if (!file.endsWith('.cs'))
        {
            continue;
        }

        const lines = readLines(file);
        texts.push(lines.join('\n'));
        for (const line of lines)
        {
            const match = TYPE_RE.exec(line);
            if (match)
            {
                types.add(match[2]);
            }
        }
    }
    return { path: rel(root, absolute), texts, types };
}

/** Type name -> index of the only module that declares it. A name declared in several modules is left out. */
function typeOwners(modules)
{
    const owners = new Map();
    const ambiguous = new Set();

    modules.forEach((module, index) =>
    {
        for (const type of module.types)
        {
            if (owners.has(type))
            {
                ambiguous.add(type);
            }
            owners.set(type, index);
        }
    });

    for (const type of ambiguous)
    {
        owners.delete(type);
    }
    return owners;
}

/** A name in a comment is not a use. */
function withoutComments(code)
{
    return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

export function dependencies(root, folders)
{
    root = path.resolve(root);
    const modules = folders.map(folder => readModule(root, folder));
    const owners = typeOwners(modules);
    const links = [];

    modules.forEach((module, index) =>
    {
        // usedFrom[n] collects the types of module n that this module mentions.
        const usedFrom = modules.map(() => new Set());
        for (const text of module.texts)
        {
            const words = new Set(withoutComments(text).match(/\b[A-Z]\w+\b/g) || []);
            for (const word of words)
            {
                const owner = owners.get(word);
                const isForeignType = owner !== undefined && owner !== index;
                if (isForeignType)
                {
                    usedFrom[owner].add(word);
                }
            }
        }

        usedFrom.forEach((types, ownerIndex) =>
        {
            if (types.size === 0)
            {
                return;
            }
            links.push({
                from: module.path,
                to: modules[ownerIndex].path,
                types: types.size,
                examples: Array.from(types).sort().slice(0, MAX_EXAMPLES),
            });
        });
    });

    links.sort((first, second) => second.types - first.types); // the strongest link first

    const summary = modules.map(module =>
    {
        return { path: module.path, files: module.texts.length, types: module.types.size };
    });
    return { modules: summary, links };
}

function main()
{
    const [root, ...folders] = process.argv.slice(2);
    if (folders.length < 2)
    {
        console.error('Usage: node deps.mjs <project root> <folder> <folder> [...]');
        process.exit(1);
    }

    try
    {
        const result = dependencies(projectRoot(root), folders);
        console.log(JSON.stringify(result, null, 1));
    }
    catch (problem)
    {
        console.error(problem.message);
        process.exit(1);
    }
}

if (isMain(import.meta.url))
{
    main();
}
