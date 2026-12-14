// The "what it is made of" diagram: the parts sit inside the whole.
import { create } from './dom.js';
import { card, frameHead, frameClass, groupLine } from './cards.js';
import { withLinks } from './links.js';

const MIN_CARD_WIDTH = 220;
const LINKED_COLUMN_GAP = 48;
const FRAME_HORIZONTAL_PADDING = 36;
const MAX_COLUMNS = 5;

/**
 * Picks a column count that keeps every card comfortably readable and avoids lone orphan cards.
 * For example, 14 cards in a 920px container become 3 columns (3+3+3+3+2), never 7 cramped strips.
 */
function balancedColumns(count, availableWidth)
{
    if (count <= 1)
    {
        return 1;
    }
    const fitCount = Math.floor((availableWidth + LINKED_COLUMN_GAP) / (MIN_CARD_WIDTH + LINKED_COLUMN_GAP));
    const maxColumns = Math.max(1, Math.min(count, MAX_COLUMNS, fitCount));
    const rows = Math.ceil(count / maxColumns);
    return Math.ceil(count / rows);
}

/** Keeps --cols matched to the actual container width as the window resizes or the panel toggles. */
function observeColumns(container, row, count, initialColumns)
{
    let current = initialColumns;

    function update()
    {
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
        // Defer the style write out of the ResizeObserver turn to avoid loop warnings.
        setTimeout(() => row.style.setProperty('--cols', String(next)), 0);
    }

    new ResizeObserver(update).observe(container);
    update();
}

/** The children as cards. With `links` in the node, dependency arrows are drawn over them. */
function cardsRow(node, nodePath, ctx)
{
    const cards = new Map(); // child id -> its card element
    for (const id of node.children || [])
    {
        cards.set(id, card(`${nodePath}/${id}`, ctx));
    }

    const count = cards.size;
    const schemaWidth = document.getElementById('schema')?.getBoundingClientRect().width || 0;
    const guessedWidth = Math.max(0, schemaWidth - FRAME_HORIZONTAL_PADDING);
    const initialColumns = guessedWidth > 0 ? balancedColumns(count, guessedWidth) : Math.min(count || 1, 3);
    const row = create('div', { class: 'row parts-grid', style: `--cols:${initialColumns}` }, Array.from(cards.values()));

    const hasLinks = node.links?.length > 0;
    const content = hasLinks ? withLinks(row, cards, node.links, { nodePath, ctx }) : row;
    observeColumns(content, row, count, initialColumns);
    return content;
}

export function parts(node, nodePath, ctx)
{
    return create('section', { class: frameClass(nodePath, ctx, 'tint'), 'data-node': nodePath },
        frameHead(node, nodePath, ctx),
        cardsRow(node, nodePath, ctx));
}

/** A node without children: one frame with the name and the role. */
export function leaf(node, nodePath, ctx)
{
    return create('section', { class: frameClass(nodePath, ctx), 'data-node': nodePath },
        frameHead(node, nodePath, ctx),
        groupLine(node.group));
}
