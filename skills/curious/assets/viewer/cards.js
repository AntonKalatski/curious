// A node card: the name from the code, the role in plain words, the kind (code / asset / package).
// Also the two questions every diagram asks about a node: can it be opened, and is it only a placeholder.
import { create } from './dom.js';
import { copyCommand, locLink } from './open.js';
import { t } from './i18n.js';

/** A node with a diagram or children can be opened. */
export function isDrillable(entry)
{
    if (!entry)
    {
        return false;
    }

    const hasChildren = entry.children?.length > 0;
    return Boolean(entry.view) || hasChildren;
}

/** Named in an overview but not explained: nothing inside yet, the reader has to ask for it. */
export function isPlaceholder(entry)
{
    if (!entry || entry.level !== 1)
    {
        return false;
    }
    if (entry.group || entry.kind === 'package')
    {
        return false;
    }
    return !isDrillable(entry);
}

/** The request that makes the agent explain this very node in place: it names the node's address in .curious. */
export function deeperCommand(entry)
{
    const target = entry.p || entry.path || entry.name;
    return `/curious ${t('cmd.deeper')} ${target}`;
}

/** "PlayerMovement, UnitHealth… 39 more": with the full list known, "more" opens it on the card. */
export function groupLine(group)
{
    if (!group)
    {
        return null;
    }

    const examples = group.examples || [];
    const shown = examples.join(', ');
    const hiddenCount = group.count - examples.length;
    if (hiddenCount <= 0)
    {
        return create('div', { class: 'group' }, shown);
    }

    const more = t('card.more', hiddenCount);
    const hasFullList = group.all?.length > 0;
    if (!hasFullList)
    {
        return create('div', { class: 'group' }, shown, more);
    }

    // Opening the list must not select the card under it.
    return create('details', { class: 'group', onclick: event => event.stopPropagation() },
        create('summary', {}, shown, create('span', { class: 'more' }, `${more} ▾`)),
        create('div', { class: 'all' }, group.all.join(', ')));
}

/** The round number of a step. Null when there is no number. */
export function numberBadge(number)
{
    return number != null ? create('span', { class: 'num' }, String(number)) : null;
}

/** CSS classes of a diagram frame; the frame of the selected node is outlined. */
export function frameClass(nodePath, ctx, extra = '')
{
    const classes = ['frame'];
    if (extra)
    {
        classes.push(extra);
    }
    if (ctx.sel === nodePath)
    {
        classes.push('selected');
    }
    return classes.join(' ');
}

/** A step's performer, "Class.Method", in two colors the way an editor shows it. */
function performer(by)
{
    const dot = by.indexOf('.');
    if (dot <= 0)
    {
        return create('span', { class: 'name by' }, by);
    }

    return [
        create('span', { class: 'name by' }, by.slice(0, dot)),
        create('span', { class: 'name method' }, by.slice(dot)),
    ];
}

/** "EnemyBehavior — 42 types" for a group, the plain name otherwise. */
function cardTitle(entry)
{
    if (!entry.group)
    {
        return entry.name;
    }
    return `${entry.name} — ${entry.group.count} ${entry.group.unit || ''}`.trim();
}

/** A long name may wrap after punctuation or at CamelCase boundaries, never mid-word. */
function withBreakPoints(name)
{
    const pieces = [];
    const boundary = /(?<=[./_-])|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/;
    for (const part of name.split(boundary))
    {
        if (!part)
        {
            continue;
        }
        if (pieces.length > 0)
        {
            pieces.push(create('wbr', {}));
        }
        pieces.push(part);
    }
    return pieces;
}

/** What stands in the first line of a card: the node's name, or the performer of a step without a node. */
function cardName(entry, by)
{
    if (entry)
    {
        return create('span', { class: 'name' }, withBreakPoints(cardTitle(entry)));
    }
    return by ? performer(by) : null;
}

/** The bottom line of a card: links and buttons. */
function cardFoot(entry, target, ctx, link)
{
    function open(event)
    {
        event.stopPropagation();
        ctx.drill(target);
    }

    const items = [];
    if (link)
    {
        items.push(link);
    }

    const isClosedPackage = entry?.kind === 'package' && entry.closed;
    if (isClosedPackage)
    {
        items.push(copyCommand(`/curious ${t('cmd.deeper')} ${entry.name}`, t('card.expand')));
    }
    if (isPlaceholder(entry))
    {
        items.push(copyCommand(deeperCommand(entry), t('card.scan')));
    }
    if (isDrillable(entry))
    {
        items.push(create('button', { class: 'link', onclick: open }, t('card.open')));
    }
    if (target && ctx.stale.has(target))
    {
        items.push(create('span', { class: 'stale', title: t('card.staleHint') }, t('card.stale')));
    }
    return items;
}

function cardClasses(entry, target, ctx, wide)
{
    const classes = ['card', `kind-${entry?.kind || 'none'}`];
    if (wide)
    {
        classes.push('wide');
    }
    if (entry?.focal)
    {
        classes.push('focal');
    }
    if (isPlaceholder(entry))
    {
        classes.push('todo');
    }
    if (target && ctx.sel === target)
    {
        classes.push('selected');
    }
    return classes.join(' ');
}

/**
 * nodePath  the node's path in .curious, or null for a step that has no node of its own.
 * options:
 *   num     the step number;
 *   text    shown instead of the node's role;
 *   by      who performs a step that has no node;
 *   link    a ready link element for the bottom line;
 *   wide    a full-width card (the project overview on the home page).
 */
export function card(nodePath, ctx, options = {})
{
    const { num, text, by, link, wide } = options;
    // A reference node shows, selects and opens the node it points to.
    const target = nodePath ? ctx.resolve(nodePath) : null;
    const entry = target ? ctx.entry(target) : null;

    const factItems = entry?.facts?.length > 0
        ? entry.facts.map(fact => create('span', { class: 'fact-badge' }, fact))
        : [];
    const facts = factItems.length > 0 ? create('div', { class: 'facts' }, factItems) : null;
    const footItems = cardFoot(entry, target, ctx, link);
    const foot = footItems.length > 0 ? create('div', { class: 'foot' }, footItems) : null;
    const roleText = text || entry?.role || '';

    const element = create('div', { class: cardClasses(entry, target, ctx, wide), 'data-node': target || '' },
        create('div', { class: 'card-head' }, numberBadge(num), cardName(entry, by)),
        create('div', { class: 'role', title: roleText }, roleText),
        groupLine(entry?.group),
        facts,
        foot);

    // One click selects the node for the breakdown, a double click opens its page.
    if (entry)
    {
        element.addEventListener('click', () => ctx.select(target));
    }
    if (isDrillable(entry))
    {
        element.addEventListener('dblclick', () => ctx.drill(target));
    }
    return element;
}

/** Frame header: name, link to the code, role. A click selects the node for the breakdown. */
export function frameHead(node, nodePath, ctx, extra)
{
    const staleMark = ctx.stale.has(nodePath) ? create('span', { class: 'stale' }, t('card.stale')) : null;
    const head = create('div', { class: 'frame-head', onclick: () => ctx.select(nodePath) },
        create('span', { class: 'name' }, node.name),
        locLink(node.path, node.line),
        staleMark,
        extra ? create('span', { class: 'spacer' }, extra) : null);

    return [head, create('div', { class: 'frame-role' }, node.role)];
}
