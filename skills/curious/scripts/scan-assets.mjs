#!/usr/bin/env node
// Project index built without the model: assets, script <-> asset references, shader <-> material
// references, assemblies, packages, types.
// Usage: node scan-assets.mjs [project root]  ->  .curious/assets-index.json
import fs from 'node:fs';
import path from 'node:path';
import {
    walk, findUnityRoot, rel, curiousDir, hideFromGit, isMain, projectRoot, readLines, readJson,
} from './lib.mjs';

// Assets that hold references to other assets as "guid: ..." text.
const REFERENCING_EXTENSIONS = new Set(['.prefab', '.unity', '.asset', '.mat']);
const SHADER_EXTENSIONS = new Set(['.shader', '.shadergraph']);
const MAX_ASSET_BYTES = 50e6;

// ponytail: types are found with a per-line regular expression, not a C# parser.
// Ceiling: a declaration split across lines and nested generic bases may be read imprecisely.
// Upgrade path: Roslyn or tree-sitter when precision matters.
// Matches one line such as:  public sealed class Enemy<T> : PooledObject, IUnit where T : new() {
// Captures: 1 the keyword, 2 the name, 3 the list of bases.
const MODIFIERS = '(?:(?:public|internal|private|protected|static|abstract|sealed|partial|readonly|ref)\\s+)*';
export const TYPE_RE = new RegExp(
    `^\\s*${MODIFIERS}(class|interface|struct|enum)\\s+(\\w+)(?:<[^>]*>)?` + // modifiers, keyword, Name<T>
    '\\s*(?::\\s*([^{]+?))?' +                                               // : Base, IContract
    '\\s*(?:where\\b[^{]*)?(?:\\{[^}]*\\}?)?\\s*$');                         // where ..., optional { } body

/** Adds a value to the list stored under a key, creating the list on first use. */
function addToList(lists, key, value)
{
    if (!Object.hasOwn(lists, key))
    {
        lists[key] = [];
    }
    lists[key].push(value);
}

/** "Base<T, U>, IContract" -> ["Base", "IContract"]. A comma inside <...> does not separate bases. */
function splitBases(text)
{
    const bases = [];
    let depth = 0;
    let current = '';

    for (const char of text)
    {
        if (char === '<')
        {
            depth++;
        }
        if (char === '>')
        {
            depth--;
        }

        const isSeparator = char === ',' && depth === 0;
        if (isSeparator)
        {
            bases.push(current);
            current = '';
        }
        else
        {
            current += char;
        }
    }
    bases.push(current);

    return bases
        .map(base => base.trim().replace(/<.*$/, ''))
        .filter(base => base !== '');
}

/** Finds the types declared in one C# file. */
function indexTypes(file, relPath, classes)
{
    readLines(file).forEach((line, index) =>
    {
        const match = TYPE_RE.exec(line);
        if (!match)
        {
            return;
        }

        const [, keyword, name, baseList] = match;
        addToList(classes, name, {
            path: relPath,
            line: index + 1,
            type: keyword,
            base: baseList ? splitBases(baseList) : [],
        });
    });
}

/** Packages from the manifest, each with the folder where its sources are, when they are on disk. */
function readPackages(root, unityRoot)
{
    const manifest = readJson(path.join(unityRoot, 'Packages', 'manifest.json'));
    const cache = path.join(unityRoot, 'Library', 'PackageCache');
    const cachedFolders = fs.existsSync(cache) ? fs.readdirSync(cache) : [];

    // A local package lies in Packages/; a downloaded one in the cache, as "name" or "name@version".
    function sourceOf(name)
    {
        const localFolder = path.join(unityRoot, 'Packages', name);
        if (fs.existsSync(localFolder))
        {
            return rel(root, localFolder);
        }

        const cachedFolder = cachedFolders.find(folder => folder === name || folder.startsWith(name + '@'));
        return cachedFolder ? rel(root, path.join(cache, cachedFolder)) : null;
    }

    return Object.entries(manifest.dependencies || {}).map(([name, version]) =>
    {
        return { name, version, source: sourceOf(name) };
    });
}

/** First pass: what one file adds to the index. Assets with references are set aside for the second pass. */
function indexFile(root, file, index, assetsWithReferences)
{
    const extension = path.extname(file).toLowerCase();
    const relPath = rel(root, file);

    if (extension === '.meta')
    {
        const match = /^guid: ([0-9a-f]{32})/m.exec(fs.readFileSync(file, 'utf8'));
        if (match)
        {
            const assetPath = relPath.slice(0, -'.meta'.length);
            index.guids[match[1]] = assetPath;
        }
        return;
    }

    const typeKey = extension || '(none)';
    index.types[typeKey] = (index.types[typeKey] || 0) + 1;

    if (extension === '.cs')
    {
        indexTypes(file, relPath, index.classes);
    }
    else if (extension === '.asmdef')
    {
        const assembly = readJson(file);
        index.assemblies.push({ name: assembly.name, path: relPath, references: assembly.references || [] });
    }
    else if (REFERENCING_EXTENSIONS.has(extension))
    {
        assetsWithReferences.push(file);
    }
    else if (extension === '.shader')
    {
        // The name a material or Shader.Find uses:  Shader "Custom/SimpleUnlit"
        const match = /^\s*Shader\s+"([^"]+)"/m.exec(fs.readFileSync(file, 'utf8'));
        if (match)
        {
            index.shaderNames[match[1]] = relPath;
        }
    }
}

/**
 * Second pass: which scripts and shaders one asset refers to.
 * ponytail: references are found by the text "guid: ...", not by parsing YAML. Ceiling: assets in
 * binary serialization are invisible; with Force Text (the Unity default) that does not matter.
 */
function indexReferences(root, file, index)
{
    if (fs.statSync(file).size > MAX_ASSET_BYTES)
    {
        return;
    }

    const referencedGuids = new Set();
    for (const match of fs.readFileSync(file, 'utf8').matchAll(/guid: ([0-9a-f]{32})/g))
    {
        referencedGuids.add(match[1]);
    }

    const assetPath = rel(root, file);
    for (const guid of referencedGuids)
    {
        const target = index.guids[guid];
        if (!target)
        {
            continue;
        }

        const extension = path.extname(target).toLowerCase();
        if (extension === '.cs')
        {
            addToList(index.scripts, target, assetPath);
        }
        else if (SHADER_EXTENSIONS.has(extension))
        {
            addToList(index.shaders, target, assetPath);
        }
    }
}

export function scan(root)
{
    root = path.resolve(root);
    const unityRoot = findUnityRoot(root);
    const index = {
        unityRoot: null,   // the Unity project folder relative to the root; null when there is none
        types: {},         // file extension -> how many files
        assemblies: [],    // .asmdef files with their references
        packages: [],      // packages from the manifest
        classes: {},       // type name -> where it is declared
        scripts: {},       // script path -> assets that refer to it
        shaders: {},       // shader path -> assets that refer to it
        shaderNames: {},   // the name in  Shader "..."  -> shader path
        guids: {},         // GUID -> asset path
    };

    const folders = unityRoot
        ? [path.join(unityRoot, 'Assets'), path.join(unityRoot, 'Packages')]
        : [root];
    const assetsWithReferences = [];

    for (const folder of folders)
    {
        if (!fs.existsSync(folder))
        {
            continue;
        }
        for (const file of walk(folder))
        {
            indexFile(root, file, index, assetsWithReferences);
        }
    }

    // References are resolved after every GUID is known.
    for (const file of assetsWithReferences)
    {
        indexReferences(root, file, index);
    }

    if (unityRoot)
    {
        index.unityRoot = rel(root, unityRoot) || '.';
        index.packages = readPackages(root, unityRoot);
    }
    return index;
}

function countKeys(object)
{
    return Object.keys(object).length;
}

function main()
{
    const root = projectRoot(process.argv[2]);
    const index = scan(root);

    fs.mkdirSync(curiousDir(root), { recursive: true });
    const outputFile = path.join(curiousDir(root), 'assets-index.json');
    fs.writeFileSync(outputFile, JSON.stringify(index, null, 1));

    const summary = [
        `types: ${countKeys(index.classes)}`,
        `scripts referenced by assets: ${countKeys(index.scripts)}`,
        `shaders: ${countKeys(index.shaderNames)}`,
        `assets with a GUID: ${countKeys(index.guids)}`,
        `assemblies: ${index.assemblies.length}`,
        `packages: ${index.packages.length}`,
    ];

    console.log(index.unityRoot ? `Unity project: ${index.unityRoot}` : 'No Unity project found, indexing code only');
    console.log(summary.join(', '));
    console.log(`written: ${outputFile}`);
    if (hideFromGit(root))
    {
        console.log('.curious/ is now hidden from git on this machine (.git/info/exclude)');
    }
}

if (isMain(import.meta.url))
{
    main();
}
