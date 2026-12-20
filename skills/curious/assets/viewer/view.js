// Picks the diagram kind for a node and captions how to read it.
import { create } from './dom.js';
import * as api from './api.js';
import { flow } from './flow.js';
import { parts, leaf } from './parts.js';
import { events } from './events.js';
import { states } from './states.js';
import { sequence } from './sequence.js';
import { t } from './i18n.js';

// Diagram kind -> the function that draws it. "stack" has no drawing of its own, see renderView.
const VIEWS = { flow, parts, events, states, sequence };

async function renderChild(parentPath, id, ctx, trail)
{
    const childPath = ctx.resolve(`${parentPath}/${id}`);
    if (trail.has(childPath))
    {
        return [create('div', { class: 'callout' }, `Reference cycle detected at ${childPath}`)];
    }
    const child = await api.node(childPath);
    return renderView(child, childPath, ctx, trail);
}

/** Returns a list of blocks. The stack view is the children's diagrams one under another. */
export async function renderView(node, nodePath, ctx, trail = new Set())
{
    if (trail.has(nodePath))
    {
        return [create('div', { class: 'callout' }, `Reference cycle detected at ${nodePath}`)];
    }
    if (node.view === 'stack')
    {
        const nextTrail = new Set(trail);
        nextTrail.add(nodePath);
        // All children are requested at once: a page of ten diagrams should not load one by one.
        const blocks = await Promise.all((node.children || []).map(id => renderChild(nodePath, id, ctx, nextTrail)));
        return blocks.flat();
    }

    const drawView = VIEWS[node.view];
    if (!drawView)
    {
        return [create('div', {}, leaf(node, nodePath, ctx))];
    }

    let caption = t(`view.${node.view}`);
    if (node.links?.length > 0)
    {
        caption += `. ${t('view.links')}`;
    }
    return [create('div', {}, create('div', { class: 'caption' }, caption), drawView(node, nodePath, ctx))];
}

function legendItem(mark, text)
{
    return create('span', {}, mark, text);
}

/** What the colors and marks on the cards mean. */
export function legend()
{
    return create('div', { class: 'legend' },
        legendItem(create('i', { style: 'background:var(--code)' }), t('legend.code')),
        legendItem(create('i', { style: 'background:var(--asset)' }), t('legend.asset')),
        legendItem(create('i', { style: 'background:var(--focal)' }), t('legend.focal')),
        legendItem(create('i', { class: 'box' }), t('legend.package')),
        legendItem(create('i', { class: 'box', style: 'border-radius:0' }), t('legend.todo')),
        legendItem(create('i', { class: 'arrow out' }, '→'), t('legend.uses')),
        legendItem(create('i', { class: 'arrow in' }, '←'), t('legend.usedBy')));
}
