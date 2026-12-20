// The "states" diagram: each state as a card, with routed transition arrows between states.
import { create } from './dom.js';
import { frameHead, frameClass } from './cards.js';
import { lineLink } from './open.js';
import { withLinks } from './links.js';

const MIN_CARD_WIDTH = 220;
const COLUMN_GAP = 48;
const FRAME_PADDING = 40;
const MAX_COLUMNS = 4;
const IDLE_TRANSITION_LIMIT = 14;

function balancedColumns(count, availableWidth)
{
    if (count <= 1)
    {
        return 1;
    }
    const fitCount = Math.floor((availableWidth + COLUMN_GAP) / (MIN_CARD_WIDTH + COLUMN_GAP));
    const maxColumns = Math.max(1, Math.min(count, MAX_COLUMNS, fitCount));
    const rows = Math.ceil(count / maxColumns);
    return Math.ceil(count / rows);
}

function observeColumns(container, row, count, initialColumns)
{
    if (typeof ResizeObserver !== 'function')
    {
        return;
    }

    let current = initialColumns;
    let observer = null;

    function update()
    {
        if (!container.isConnected)
        {
            if (observer)
            {
                observer.disconnect();
            }
            return;
        }
        const width = container.getBoundingClientRect().width;
        if (width <= 0)
        {
            return;
        }
        const next = balancedColumns(count, width);
        if (next === current)
        {
            return;
        }
        current = next;
        setTimeout(() =>
        {
            if (row.isConnected)
            {
                row.style.setProperty('--cols', String(next));
            }
        }, 0);
    }

    observer = new ResizeObserver(update);
    observer.observe(container);
    update();
}

/** "→ Dead: health reached zero  :42" */
function transitionRow(transition)
{
    const isSelf = transition.from === transition.to;
    const prefix = isSelf ? '↻ ' : `→ ${transition.to}: `;
    return create('div', { class: isSelf ? 'state-self' : 'trans' },
        create('span', {}, `${prefix}${transition.on}`),
        lineLink(transition.path, transition.line));
}

function stateCard(state, transitions)
{
    const outgoing = transitions.filter(transition => transition.from === state.name);
    const classes = state.focal ? 'card kind-code focal' : 'card kind-code';
    return create('div', { class: classes },
        create('div', { class: 'name' }, state.name),
        state.role ? create('div', { class: 'role' }, state.role) : null,
        outgoing.map(transitionRow));
}

/** Groups multiple transitions between the same pair of states onto one arrow label. */
function transitionLinks(transitions)
{
    const grouped = new Map();
    for (const transition of transitions)
    {
        const isValid = Boolean(transition.from) && Boolean(transition.to);
        if (!isValid || transition.from === transition.to)
        {
            continue;
        }
        const key = `${transition.from}\0${transition.to}`;
        const existing = grouped.get(key);
        if (existing)
        {
            existing.labels.push(transition.on);
        }
        else
        {
            grouped.set(key, { from: transition.from, to: transition.to, labels: [transition.on] });
        }
    }

    return Array.from(grouped.values()).map(item =>
    {
        return {
            from: item.from,
            to: item.to,
            label: item.labels.filter(Boolean).join(' / '),
        };
    });
}

export function states(node, nodePath, ctx)
{
    const validStates = Array.isArray(node.states)
        ? node.states.filter(item => Boolean(item) && Boolean(item.name))
        : [];
    const stateNames = new Set(validStates.map(state => state.name));
    const transitions = Array.isArray(node.transitions)
        ? node.transitions.filter(item =>
        {
            const hasKnownStates = Boolean(item) && stateNames.has(item.from);
            return hasKnownStates && stateNames.has(item.to);
        })
        : [];

    const cards = new Map();
    for (const state of validStates)
    {
        cards.set(state.name, stateCard(state, transitions));
    }

    const count = cards.size;
    const schemaWidth = document.getElementById('schema')?.getBoundingClientRect().width || 0;
    const guessedWidth = Math.max(0, schemaWidth - FRAME_PADDING);
    const initialColumns = guessedWidth > 0 ? balancedColumns(count, guessedWidth) : Math.min(count || 1, 3);
    const row = create('div', { class: 'row parts-grid', style: `--cols:${initialColumns}` }, Array.from(cards.values()));

    const links = transitionLinks(transitions);
    const content = links.length > 0
        ? withLinks(row, cards, links, { idleLimit: IDLE_TRANSITION_LIMIT, showIdleLabels: true })
        : row;
    observeColumns(content, row, count, initialColumns);

    return create('section', { class: frameClass(nodePath, ctx), 'data-node': nodePath },
        frameHead(node, nodePath, ctx),
        content);
}
