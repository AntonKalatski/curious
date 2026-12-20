// Every request to the local server, or to the embedded snapshot in standalone HTML exports.
// Used as:  import * as api from './api.js';  api.tree()

function snapshot()
{
    return globalThis.__CURIOUS_SNAPSHOT__ || null;
}

export function isStatic()
{
    return Boolean(snapshot());
}

/** The server explains a refusal as { error: "..." }. */
async function errorText(response)
{
    try
    {
        const body = await response.json();
        return body.error || response.statusText;
    }
    catch
    {
        return response.statusText;
    }
}

async function get(url)
{
    const response = await fetch(url);
    if (!response.ok)
    {
        throw new Error(await errorText(response));
    }
    return response.json();
}

/** Every node of every map, in short: { project, nodes, errors }. */
export function tree()
{
    const embedded = snapshot();
    if (embedded)
    {
        return Promise.resolve(embedded.tree);
    }
    return get('/api/tree');
}

/** One node in full, by its path in .curious. */
export function node(nodePath)
{
    const embedded = snapshot();
    if (embedded)
    {
        const nodes = embedded.nodes || {};
        if (!Object.hasOwn(nodes, nodePath))
        {
            return Promise.reject(new Error(`node not found: ${nodePath}`));
        }
        return Promise.resolve(nodes[nodePath]);
    }
    return get(`/api/node?p=${encodeURIComponent(nodePath)}`);
}

/** What the asset scan found: packages, assemblies, files by type. Null before the first scan. */
export function project()
{
    const embedded = snapshot();
    if (embedded)
    {
        return Promise.resolve(embedded.project ?? null);
    }
    return get('/api/project');
}

export function config()
{
    const embedded = snapshot();
    if (embedded)
    {
        return Promise.resolve(embedded.config || {});
    }
    return get('/api/config');
}

/** Paths of the nodes whose code changed after the scan. */
export function stale()
{
    if (snapshot())
    {
        return Promise.resolve([]);
    }
    return get('/api/stale');
}

/** Lines of a project file: { from, lines }. */
export function source(file, from, to)
{
    const embedded = snapshot();
    if (embedded)
    {
        const sources = embedded.sources || {};
        if (!Object.hasOwn(sources, file))
        {
            return Promise.reject(new Error(`source not bundled: ${file}`));
        }
        const raw = sources[file];
        const intervals = Array.isArray(raw) ? raw : [raw];
        const match = intervals.find(item =>
        {
            const intervalEnd = item.from + item.lines.length - 1;
            return from <= intervalEnd && to >= item.from;
        });
        if (!match)
        {
            return Promise.reject(new Error(`source range [${from}, ${to}] not bundled: ${file}`));
        }
        const start = Math.max(match.from, from);
        const end = Math.min(match.from + match.lines.length - 1, to);
        const sliced = end >= start ? match.lines.slice(start - match.from, end - match.from + 1) : [];
        return Promise.resolve({ from: start, lines: sliced, hasMore: false, nextFrom: null });
    }
    return get(`/api/source?p=${encodeURIComponent(file)}&from=${from}&to=${to}`);
}

/** Asks the server to open a file in the editor (mode "editor") or show it in its folder ("reveal"). */
export async function open(file, line, mode)
{
    if (snapshot())
    {
        return false;
    }
    const response = await fetch('/api/open', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: file, line, mode }),
    });
    return response.ok;
}
