// Startup and wiring: page state, routing by the address after #, redraw.
// Every other module only builds elements; this one decides what is on the page.
import * as api from './api.js';
import { create } from './dom.js';
import { renderView, legend } from './view.js';
import { panel } from './panel.js';
import { crumbs, applyWideMode } from './nav.js';
import { applyTheme } from './theme.js';
import { home, projectSummary } from './home.js';
import { onChange } from './live.js';
import { t, setLanguage } from './i18n.js';
import { installSearchShortcut } from './search.js';

// A node is addressed by its path in .curious: "map/node/node".
const state = {
    project: '',          // project folder name, for the title
    language: '',         // fallback interface language, from .curious/config.json
    byPath: new Map(),    // node path -> its short entry from the index
    errors: [],           // validation errors of the maps
    stale: new Set(),     // paths of the nodes whose file changed after the scan
    cur: '',              // the node whose page is open; '' on the home page
    sel: '',              // the node whose breakdown is shown: a card clicked on that page
};

// Every draw gets a number. A draw that waited for data checks that it is still the latest one.
let lastDraw = 0;
let lastSelect = 0;

/** What the diagram modules may ask the page, and what they may tell it. */
class PageContext
{
    /** The short entry of a node, or undefined. */
    entry(nodePath)
    {
        return state.byPath.get(nodePath);
    }

    all()
    {
        return Array.from(state.byPath.values());
    }

    /** A reference node (ref) shows and opens the node it points to. */
    resolve(nodePath)
    {
        return state.byPath.get(nodePath)?.ref || nodePath;
    }

    get sel()
    {
        return state.sel;
    }

    get stale()
    {
        return state.stale;
    }

    /** Shows the breakdown of a node without leaving the page or rebuilding the diagram. */
    select(nodePath)
    {
        state.sel = nodePath;
        drawSelection();
    }

    /** Opens the page of a node. */
    drill(nodePath)
    {
        location.hash = encodeURIComponent(nodePath);
    }

    /** Jumps to a leaf node inside its parent diagram and highlights it. */
    jump(nodePath)
    {
        const parts = nodePath.split('/');
        const parent = parts.length > 1 ? parts.slice(0, -1).join('/') : nodePath;
        if (state.cur === parent)
        {
            this.select(nodePath);
            byId('schema').querySelector(`[data-node="${nodePath}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            return;
        }
        state.cur = parent;
        state.sel = nodePath;
        window.history.replaceState(null, '', `#${encodeURIComponent(parent)}`);
        draw();
    }
}

const ctx = new PageContext();

function byId(id)
{
    return document.getElementById(id);
}

/** Replaces a block's content. A null child (a section missing from the data) is skipped. */
function fill(id, ...children)
{
    const present = children.flat(Infinity).filter(child => child != null && child !== false);
    byId(id).replaceChildren(...present);
}

/** The node path in the page address, after "#". */
function addressFromHash()
{
    return decodeURIComponent(location.hash.slice(1));
}

/** The map (root node) that the open page belongs to. */
function currentMap()
{
    return state.byPath.get(state.cur.split('/')[0]);
}

/** The language most maps of the project are written in, or '' when no map names one. */
function commonMapLanguage()
{
    const counts = new Map(); // language -> how many maps
    let common = '';

    for (const node of ctx.all())
    {
        const isMap = !node.p.includes('/');
        if (!isMap || !node.language)
        {
            continue;
        }

        const count = (counts.get(node.language) || 0) + 1;
        counts.set(node.language, count);
        if (count > (counts.get(common) || 0))
        {
            common = node.language;
        }
    }
    return common;
}

/**
 * The interface speaks the language the open map was written in. A page outside a map (the home page)
 * takes the language from the config, else the one the maps are written in, so the page is never mixed.
 */
function pageLanguage()
{
    const mapLanguage = currentMap()?.language;
    if (mapLanguage)
    {
        return mapLanguage;
    }
    return state.language || commonMapLanguage();
}

async function readConfig()
{
    try
    {
        return await api.config();
    }
    catch
    {
        return {};
    }
}

async function readProject()
{
    try
    {
        return await api.project();
    }
    catch
    {
        return null;
    }
}

/** "Code changed" marks need git and arrive later: the page does not wait for them. */
async function loadStaleMarks()
{
    try
    {
        const stale = await api.stale();
        state.stale = new Set(stale);
        if (stale.length > 0)
        {
            draw();
        }
    }
    catch
    {
        // No git, no marks: the page works without them.
    }
}

/** Reads the maps from the server. Called at startup and every time .curious changes on disk. */
async function load()
{
    const [tree, config] = await Promise.all([api.tree(), readConfig()]);
    state.language = config.language;
    state.project = tree.project;
    state.errors = tree.errors;
    state.byPath = new Map(tree.nodes.map(node => [node.p, node]));
    loadStaleMarks();

    // On a live update the open page and the selected node stay as they are.
    const isSamePage = state.cur === addressFromHash();
    if (isSamePage && state.byPath.has(state.sel))
    {
        draw();
    }
    else
    {
        route();
    }
}

/** The address changed: open that page and select its own node. */
function route()
{
    state.cur = addressFromHash();
    state.sel = state.cur;
    draw();
}

async function draw()
{
    lastDraw++;
    const drawNumber = lastDraw;

    setLanguage(pageLanguage());
    document.title = `${state.project} — Curious`;
    fill('nav', crumbs(state.project, state.cur, ctx));
    fill('banner', state.errors.map(error => create('div', {}, t('error.map', error.p, error.msg))));

    const isNodePage = state.cur !== '' && state.byPath.has(state.cur);
    if (isNodePage)
    {
        await drawNode(drawNumber);
    }
    else
    {
        await drawHome(drawNumber);
    }
}

async function drawHome(drawNumber)
{
    const maps = ctx.all().filter(node => !node.p.includes('/'));
    const project = await readProject();
    if (drawNumber !== lastDraw)
    {
        return; // a newer draw has started while this one waited
    }

    fill('schema', home(maps, ctx));
    fill('panel', projectSummary(project));
    fill('foot');
}

async function drawNode(drawNumber)
{
    try
    {
        const node = await api.node(state.cur);
        const blocks = await renderView(node, state.cur, ctx);
        const selected = state.sel === state.cur ? node : await api.node(state.sel);
        if (drawNumber !== lastDraw)
        {
            return; // a newer draw has started while this one waited
        }

        // An overview names the parts without going inside. Say so, and say how to get more.
        const overviewNote = currentMap()?.overview
            ? create('div', { class: 'callout', style: 'margin-top:0' }, t('overview.note'))
            : null;

        fill('schema', overviewNote, blocks, legend());
        fill('panel', panel(selected, state.sel, ctx));
        fill('foot', footText(selected));
    }
    catch (problem)
    {
        if (drawNumber !== lastDraw)
        {
            return;
        }
        fill('schema');
        fill('panel');
        fill('foot');
        fill('banner', create('div', {}, t('error.map', state.cur, problem.message)));
    }
}

/** Updates only the selected outline and side breakdown panel, keeping diagram DOM and layout untouched. */
async function drawSelection()
{
    lastSelect++;
    const selectNumber = lastSelect;
    const schema = byId('schema');

    for (const element of schema.querySelectorAll('[data-node]'))
    {
        element.classList.toggle('selected', element.dataset.node === state.sel);
    }
    for (const linked of schema.querySelectorAll('.linked'))
    {
        linked.dispatchEvent(new globalThis.CustomEvent('curious:select'));
    }

    if (!state.sel || !state.byPath.has(state.sel))
    {
        return;
    }

    const selected = await api.node(state.sel);
    if (selectNumber !== lastSelect)
    {
        return;
    }
    fill('panel', panel(selected, state.sel, ctx));
    fill('foot', footText(selected));
}

/** "Scanned 2026-12-01 · commit 1a2b3c4 · code changed after the scan" */
function footText(node)
{
    const parts = [];
    if (node.scannedAt)
    {
        parts.push(t('foot.scanned', node.scannedAt));
    }
    if (node.commit)
    {
        parts.push(t('foot.commit', node.commit.slice(0, 7)));
    }
    if (state.stale.has(state.sel))
    {
        parts.push(t('foot.stale'));
    }
    return parts.join(' · ');
}

async function start()
{
    const embedded = globalThis.__CURIOUS_SNAPSHOT__;
    applyTheme(embedded?.theme || undefined);
    applyWideMode();
    installSearchShortcut(ctx);
    if (embedded?.initialHash && !location.hash)
    {
        window.history.replaceState(null, '', `#${encodeURIComponent(embedded.initialHash)}`);
    }
    window.addEventListener('hashchange', route);
    onChange(load);

    try
    {
        await load();
    }
    catch (problem)
    {
        byId('banner').textContent = t('error.load', problem.message);
    }
}

start();
