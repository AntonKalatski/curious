#!/usr/bin/env node
// Exports a Curious map as one self-contained HTML file that opens by double-clicking with no server.
// Usage: node export-html.mjs <map> [project root] [file.html]   (no file: prints to stdout)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { curiousDir, inside, readJson, readLines, isMain, projectRoot } from './lib.mjs';
import { validateProject } from './validate.mjs';

const VIEWER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'viewer');
const SAFE_MAP_NAME = /^[\w.-]+$/;
const SAFE_LANG = /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/;

const VIEWER_MODULES = [
    'lang/en.mjs',
    'lang/es.mjs',
    'lang/ru.mjs',
    'lang/zh.mjs',
    'lang/ja.mjs',
    'lang/ko.mjs',
    'lang/de.mjs',
    'lang/pt.mjs',
    'lang/index.mjs',
    'dom.js',
    'i18n.js',
    'api.js',
    'live.js',
    'theme.js',
    'shader-grammar.js',
    'highlight.js',
    'open.js',
    'link-layout.js',
    'links.js',
    'cards.js',
    'export-image.js',
    'search.js',
    'nav.js',
    'flow.js',
    'parts.js',
    'events.js',
    'states.js',
    'sequence.js',
    'view.js',
    'panel.js',
    'home.js',
    'main.js',
];

function escapeHtml(text)
{
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function safeJsonScript(value)
{
    return JSON.stringify(value)
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}

function safeInlineCode(code)
{
    return code
        .replace(/<\/script/gi, '<\\/script')
        .replace(/<!--/g, '<\\!--');
}

function resolveModuleId(fromModule, specifier)
{
    const baseDir = path.posix.dirname(fromModule);
    const joined = baseDir === '.' ? specifier : path.posix.join(baseDir, specifier);
    return path.posix.normalize(joined);
}

/** Verifies realpath containment so symlinks inside a repo cannot pull external files into shareable HTML. */
function isInsideRealDir(realBase, candidatePath)
{
    if (!candidatePath || !fs.existsSync(candidatePath))
    {
        return false;
    }
    try
    {
        const realCandidate = fs.realpathSync(candidatePath);
        return inside(realBase, path.relative(realBase, realCandidate)) !== null;
    }
    catch
    {
        return false;
    }
}

/** Rewrites the viewer's restricted ES module subset into a CommonJS factory so it runs under file:// without CORS. */
function transformViewerModule(moduleId, source)
{
    const exportedNames = [];
    const lines = source.split(/\r?\n/);
    const output = [];

    for (const line of lines)
    {
        const starImport = line.match(/^import\s+\*\s+as\s+(\w+)\s+from\s+['"]([^'"]+)['"];?\s*$/);
        if (starImport)
        {
            const target = resolveModuleId(moduleId, starImport[2]);
            output.push(`const ${starImport[1]} = require(${JSON.stringify(target)});`);
            continue;
        }

        const defaultImport = line.match(/^import\s+(\w+)\s+from\s+['"]([^'"]+)['"];?\s*$/);
        if (defaultImport)
        {
            const target = resolveModuleId(moduleId, defaultImport[2]);
            output.push(`const ${defaultImport[1]} = require(${JSON.stringify(target)}).default;`);
            continue;
        }

        const namedImport = line.match(/^import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?\s*$/);
        if (namedImport)
        {
            const target = resolveModuleId(moduleId, namedImport[2]);
            const bindings = namedImport[1].replace(/\b(\w+)\s+as\s+(\w+)\b/g, '$1: $2');
            output.push(`const {${bindings}} = require(${JSON.stringify(target)});`);
            continue;
        }

        if (/^export\s+default\s+/.test(line))
        {
            output.push(line.replace(/^export\s+default\s+/, 'exports.default = '));
            continue;
        }

        const constExport = line.match(/^export\s+const\s+(\w+)\s*=\s*(.*)$/);
        if (constExport)
        {
            output.push(`const ${constExport[1]} = ${constExport[2]}`);
            exportedNames.push(constExport[1]);
            continue;
        }

        const fnExport = line.match(/^export\s+(async\s+)?function\s+(\w+)\s*\((.*)$/);
        if (fnExport)
        {
            const asyncPrefix = fnExport[1] || '';
            output.push(`${asyncPrefix}function ${fnExport[2]}(${fnExport[3]}`);
            exportedNames.push(fnExport[2]);
            continue;
        }

        if (/^\s*(import|export)\b/.test(line))
        {
            throw new Error(`Unsupported ESM syntax in ${moduleId}: ${line.trim()}`);
        }

        output.push(line);
    }

    for (const name of exportedNames)
    {
        output.push(`exports.${name} = ${name};`);
    }

    return output.join('\n');
}

function buildModuleBundle()
{
    const entries = VIEWER_MODULES.map(moduleId =>
    {
        const fullPath = path.join(VIEWER, ...moduleId.split('/'));
        const transformed = transformViewerModule(moduleId, fs.readFileSync(fullPath, 'utf8'));
        return `${JSON.stringify(moduleId)}: function(require, exports)\n{\n${transformed}\n}`;
    });

    return [
        '(function()',
        '{',
        'const modules = {',
        entries.join(',\n'),
        '};',
        'const cache = Object.create(null);',
        'function require(id)',
        '{',
        '    if (Object.hasOwn(cache, id)) { return cache[id]; }',
        '    if (!Object.hasOwn(modules, id)) { throw new Error("Missing bundled module: " + id); }',
        '    const exports = {};',
        '    cache[id] = exports;',
        '    modules[id](require, exports);',
        '    return exports;',
        '}',
        'require("main.js");',
        '})();',
    ].join('\n');
}

function readOptionalJson(file)
{
    if (!fs.existsSync(file))
    {
        return null;
    }
    try
    {
        return readJson(file);
    }
    catch
    {
        return null;
    }
}

/** Collects a map's nodes and any referenced target nodes into one flat path -> node object. */
function collectNodes(dir, realDir, startPath, nodes, visited)
{
    if (visited.has(startPath))
    {
        return;
    }
    const file = inside(dir, path.join(startPath, 'node.json'));
    if (!file || !isInsideRealDir(realDir, file))
    {
        return;
    }

    visited.add(startPath);
    const node = readJson(file);
    nodes[startPath] = node;

    if (node.ref)
    {
        collectNodes(dir, realDir, node.ref, nodes, visited);
    }
    for (const childId of node.children || [])
    {
        collectNodes(dir, realDir, `${startPath}/${childId}`, nodes, visited);
    }
}

/** Merges overlapping or adjacent [from, to] ranges while keeping distant ranges disjoint. */
function mergeIntervals(rawRanges)
{
    const sorted = rawRanges
        .slice()
        .sort((first, second) => first.from - second.from);
    const merged = [];
    for (const range of sorted)
    {
        const previous = merged[merged.length - 1];
        if (previous && range.from <= previous.to + 1)
        {
            previous.to = Math.max(previous.to, range.to);
        }
        else
        {
            merged.push({ from: range.from, to: range.to });
        }
    }
    return merged;
}

/** Bundles only the disjoint source intervals used by flow nodes so "diagram / code" works offline without over-sharing. */
function collectSources(root, nodes)
{
    const realRoot = fs.realpathSync(root);
    const rangesByFile = new Map();

    function includeRange(relPath, from, to)
    {
        const isNumbers = Number.isInteger(from) && Number.isInteger(to);
        if (!relPath || !isNumbers || from < 1 || to < from)
        {
            return;
        }
        const list = rangesByFile.get(relPath) || [];
        list.push({ from, to });
        rangesByFile.set(relPath, list);
    }

    for (const node of Object.values(nodes))
    {
        if (node.view !== 'flow' || !node.path)
        {
            continue;
        }
        const hasExplicit = Array.isArray(node.codeRange) && node.codeRange.length === 2;
        if (hasExplicit)
        {
            includeRange(node.path, node.codeRange[0], node.codeRange[1]);
            continue;
        }
        const stepLines = (node.steps || [])
            .filter(step =>
            {
                const isOwnFile = !step.path || step.path === node.path;
                return isOwnFile && Number.isInteger(step.line);
            })
            .map(step => step.line);
        if (stepLines.length > 0)
        {
            includeRange(node.path, Math.min(...stepLines), Math.max(...stepLines));
        }
    }

    const sources = {};
    for (const [relPath, rawRanges] of rangesByFile)
    {
        const fullPath = inside(root, relPath);
        if (!fullPath || !isInsideRealDir(realRoot, fullPath))
        {
            continue;
        }
        const allLines = readLines(fullPath);
        const intervals = [];
        for (const range of mergeIntervals(rawRanges))
        {
            const from = Math.max(1, range.from);
            const to = Math.min(allLines.length, range.to);
            if (to >= from)
            {
                intervals.push({ from, lines: allLines.slice(from - 1, to) });
            }
        }
        if (intervals.length > 0)
        {
            sources[relPath] = intervals;
        }
    }
    return sources;
}

/** Builds a standalone HTML string containing the interactive Curious viewer and map snapshot. */
export function exportHtml(root, map, options = {})
{
    if (typeof map !== 'string' || !SAFE_MAP_NAME.test(map))
    {
        throw new Error(`Invalid map name: "${map}"`);
    }

    const absoluteRoot = path.resolve(root);
    const dir = curiousDir(absoluteRoot);
    const mapFile = inside(dir, path.join(map, 'node.json'));
    if (!mapFile || !fs.existsSync(mapFile))
    {
        throw new Error(`No map "${map}" in ${dir}`);
    }

    const realDir = fs.realpathSync(dir);
    if (!isInsideRealDir(realDir, mapFile))
    {
        throw new Error(`Map "${map}" escapes ${dir}`);
    }

    const { errors, index } = validateProject(absoluteRoot, dir);
    const nodes = {};
    collectNodes(dir, realDir, map, nodes, new Set());
    const includedPaths = new Set(Object.keys(nodes));
    const filteredIndex = index.filter(entry => includedPaths.has(entry.p));
    const filteredErrors = errors.filter(error => includedPaths.has(error.p));

    const projectIndex = readOptionalJson(path.join(dir, 'assets-index.json'));
    const projectSummary = projectIndex
        ? {
            unityRoot: projectIndex.unityRoot,
            types: projectIndex.types,
            assemblies: projectIndex.assemblies,
            packages: projectIndex.packages,
        }
        : null;
    const config = readOptionalJson(path.join(dir, 'config.json')) || {};
    const projectName = path.basename(absoluteRoot);
    const initialHash = options.initialHash && includedPaths.has(options.initialHash)
        ? options.initialHash
        : map;
    const rawLang = nodes[map]?.language || config.language || 'en';
    const htmlLang = SAFE_LANG.test(rawLang) ? rawLang : 'en';

    const snapshot = {
        tree: { project: projectName, nodes: filteredIndex, errors: filteredErrors },
        nodes,
        project: projectSummary,
        config: { language: config.language || '' },
        sources: collectSources(absoluteRoot, nodes),
        initialHash,
        theme: options.theme || '',
    };

    const styles = fs.readFileSync(path.join(VIEWER, 'styles.css'), 'utf8');
    const hljs = fs.readFileSync(path.join(VIEWER, 'vendor', 'highlight.js', 'highlight.min.js'), 'utf8');
    const bundle = buildModuleBundle();
    const mapTitle = nodes[map]?.title || nodes[map]?.name || map;

    return [
        '<!doctype html>',
        `<html lang="${escapeHtml(htmlLang)}">`,
        '<head>',
        '  <meta charset="utf-8">',
        '  <meta name="viewport" content="width=device-width, initial-scale=1">',
        `  <title>${escapeHtml(mapTitle)} — ${escapeHtml(projectName)} (Curious)</title>`,
        '  <style>',
        styles,
        '  </style>',
        '</head>',
        '<body>',
        '  <header id="nav"></header>',
        '  <div id="banner"></div>',
        '  <main id="schema"></main>',
        '  <section id="panel"></section>',
        '  <footer id="foot"></footer>',
        '  <div id="toast" role="status"></div>',
        `  <script>window.__CURIOUS_SNAPSHOT__ = ${safeJsonScript(snapshot)};</script>`,
        `  <script>${safeInlineCode(hljs)}</script>`,
        `  <script>${safeInlineCode(bundle)}</script>`,
        '</body>',
        '</html>',
        '',
    ].join('\n');
}

function main()
{
    const [map, rootArgument, outputFile] = process.argv.slice(2);
    if (!map)
    {
        console.error('Usage: node export-html.mjs <map> [project root] [file.html]');
        process.exit(1);
    }

    const root = projectRoot(rootArgument);
    const html = exportHtml(root, map);
    if (outputFile)
    {
        fs.writeFileSync(outputFile, html);
        console.log(`written: ${outputFile}`);
    }
    else
    {
        process.stdout.write(html);
    }
}

if (isMain(import.meta.url))
{
    main();
}
