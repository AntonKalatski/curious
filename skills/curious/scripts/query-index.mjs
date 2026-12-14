#!/usr/bin/env node
// Queries .curious/assets-index.json without reading the whole file or relying on shell tools like grep/jq.
// Usage: node query-index.mjs <project root> [--class <q>] [--base <q>] [--path <q>] [--script <q>] [--shader <q>]
//        [--packages] [--assemblies] [--summary] [--limit <n>]
import fs from 'node:fs';
import path from 'node:path';
import { curiousDir, readJson, isMain, projectRoot } from './lib.mjs';

const DEFAULT_LIMIT = 25;
const VALUE_FLAGS = new Set(['--class', '--base', '--path', '--script', '--shader', '--limit']);

function flagValue(args, flag)
{
    const index = args.indexOf(flag);
    const hasValue = index >= 0 && index + 1 < args.length;
    return hasValue ? args[index + 1] : null;
}

function findRootArgument(args)
{
    for (let index = 0; index < args.length; index++)
    {
        const argument = args[index];
        if (VALUE_FLAGS.has(argument))
        {
            index++;
            continue;
        }
        if (!argument.startsWith('--'))
        {
            return argument;
        }
    }
    return undefined;
}

function matches(text, needle)
{
    return String(text || '').toLowerCase().includes(needle.toLowerCase());
}

function sliceResult(items, limit)
{
    return {
        total: items.length,
        items: items.slice(0, limit),
    };
}

function findClasses(classes, needle, limit)
{
    const hits = [];
    for (const [name, declarations] of Object.entries(classes || {}))
    {
        if (!matches(name, needle))
        {
            continue;
        }
        for (const declaration of declarations)
        {
            hits.push({ name, ...declaration });
        }
    }
    return sliceResult(hits, limit);
}

function findByBase(classes, baseName, limit)
{
    const hits = [];
    for (const [name, declarations] of Object.entries(classes || {}))
    {
        for (const declaration of declarations)
        {
            const hasBase = (declaration.base || []).some(base => matches(base, baseName));
            if (hasBase)
            {
                hits.push({ name, ...declaration });
            }
        }
    }
    return sliceResult(hits, limit);
}

function findByPath(index, pathPart, limit)
{
    const hits = [];
    for (const [name, declarations] of Object.entries(index.classes || {}))
    {
        for (const declaration of declarations)
        {
            if (matches(declaration.path, pathPart))
            {
                hits.push({ name, ...declaration });
            }
        }
    }
    return sliceResult(hits, limit);
}

function findScriptRefs(scripts, needle, limit)
{
    const hits = [];
    for (const [scriptPath, assets] of Object.entries(scripts || {}))
    {
        if (matches(scriptPath, needle))
        {
            hits.push({ script: scriptPath, count: assets.length, assets: assets.slice(0, limit) });
        }
    }
    return sliceResult(hits, limit);
}

function splitShaderAssets(assets, limit)
{
    const materials = [];
    const otherReferences = [];
    for (const asset of assets)
    {
        const isMaterial = path.extname(asset).toLowerCase() === '.mat';
        if (isMaterial)
        {
            materials.push(asset);
        }
        else
        {
            otherReferences.push(asset);
        }
    }
    const entry = {
        materialsCount: materials.length,
        materials: materials.slice(0, limit),
    };
    if (otherReferences.length > 0)
    {
        entry.otherReferencesCount = otherReferences.length;
        entry.otherReferences = otherReferences.slice(0, limit);
    }
    return entry;
}

function findShaders(index, needle, limit)
{
    const hits = [];
    const seenPaths = new Set();

    for (const [shaderName, shaderPath] of Object.entries(index.shaderNames || {}))
    {
        seenPaths.add(shaderPath);
        const isMatch = matches(shaderName, needle) || matches(shaderPath, needle);
        if (!isMatch)
        {
            continue;
        }
        const assets = index.shaders?.[shaderPath] || [];
        hits.push({
            name: shaderName,
            path: shaderPath,
            ...splitShaderAssets(assets, limit),
        });
    }

    // Include Shader Graph assets and unnamed shaders that only appear in index.shaders.
    for (const [shaderPath, assets] of Object.entries(index.shaders || {}))
    {
        if (seenPaths.has(shaderPath) || !matches(shaderPath, needle))
        {
            continue;
        }
        hits.push({
            name: path.basename(shaderPath),
            path: shaderPath,
            ...splitShaderAssets(assets, limit),
        });
    }
    return sliceResult(hits, limit);
}

function buildSummary(index)
{
    return {
        unityRoot: index.unityRoot,
        types: index.types,
        classes: Object.keys(index.classes || {}).length,
        scriptsReferenced: Object.keys(index.scripts || {}).length,
        shaders: Object.keys(index.shaderNames || {}).length,
        guids: Object.keys(index.guids || {}).length,
        assemblies: (index.assemblies || []).length,
        packages: (index.packages || []).length,
    };
}

export function queryIndex(index, options = {})
{
    const limit = options.limit > 0 ? options.limit : DEFAULT_LIMIT;
    const result = {};

    if (options.classQuery)
    {
        result.classes = findClasses(index.classes, options.classQuery, limit);
    }
    if (options.baseQuery)
    {
        result.byBase = findByBase(index.classes, options.baseQuery, limit);
    }
    if (options.pathQuery)
    {
        result.byPath = findByPath(index, options.pathQuery, limit);
    }
    if (options.scriptQuery)
    {
        result.scripts = findScriptRefs(index.scripts, options.scriptQuery, limit);
    }
    if (options.shaderQuery)
    {
        result.shaders = findShaders(index, options.shaderQuery, limit);
    }
    if (options.packages)
    {
        result.packages = sliceResult(index.packages || [], limit);
    }
    if (options.assemblies)
    {
        result.assemblies = sliceResult(index.assemblies || [], limit);
    }
    if (options.summary || Object.keys(result).length === 0)
    {
        result.summary = buildSummary(index);
    }
    return result;
}

function main()
{
    const args = process.argv.slice(2);
    const rootArgument = findRootArgument(args);
    const root = projectRoot(rootArgument);
    const indexFile = path.join(curiousDir(root), 'assets-index.json');
    if (!fs.existsSync(indexFile))
    {
        console.error(`No assets index at ${indexFile}. Run scan-assets.mjs first.`);
        process.exit(1);
    }

    const parsedLimit = parseInt(flagValue(args, '--limit'), 10);
    const options = {
        classQuery: flagValue(args, '--class'),
        baseQuery: flagValue(args, '--base'),
        pathQuery: flagValue(args, '--path'),
        scriptQuery: flagValue(args, '--script'),
        shaderQuery: flagValue(args, '--shader'),
        packages: args.includes('--packages'),
        assemblies: args.includes('--assemblies'),
        summary: args.includes('--summary'),
        limit: Number.isInteger(parsedLimit) ? parsedLimit : DEFAULT_LIMIT,
    };

    const result = queryIndex(readJson(indexFile), options);
    console.log(JSON.stringify(result, null, 1));
}

if (isMain(import.meta.url))
{
    main();
}
