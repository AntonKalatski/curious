// Every request to the local server. Used as:  import * as api from './api.js';  api.tree()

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
    return get('/api/tree');
}

/** One node in full, by its path in .curious. */
export function node(nodePath)
{
    return get(`/api/node?p=${encodeURIComponent(nodePath)}`);
}

/** What the asset scan found: packages, assemblies, files by type. Null before the first scan. */
export function project()
{
    return get('/api/project');
}

export function config()
{
    return get('/api/config');
}

/** Paths of the nodes whose code changed after the scan. */
export function stale()
{
    return get('/api/stale');
}

/** Lines of a project file: { from, lines }. */
export function source(file, from, to)
{
    return get(`/api/source?p=${encodeURIComponent(file)}&from=${from}&to=${to}`);
}

/** Asks the server to open a file in the editor (mode "editor") or show it in its folder ("reveal"). */
export async function open(file, line, mode)
{
    const response = await fetch('/api/open', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: file, line, mode }),
    });
    return response.ok;
}
