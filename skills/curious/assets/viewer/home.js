// Home: the project overview on top, other maps under it, and what the project uses beside them.
import { create } from './dom.js';
import { card } from './cards.js';
import { t } from './i18n.js';

const SMALL_TEXT = 'font-size:var(--size-xs)';

function cardText(map)
{
    return map.title ? `${map.title}. ${map.role || ''}` : map.role;
}

function row(cards)
{
    return create('div', { class: 'row', style: 'margin-top:0' }, cards);
}

/** Maps that the overview links to. They are reached through it and are not listed a second time. */
function mapsLinkedFrom(overview, ctx)
{
    const linked = new Set();
    for (const node of ctx.all())
    {
        const isInsideOverview = node.p.startsWith(`${overview.p}/`);
        if (node.ref && isInsideOverview)
        {
            linked.add(node.ref.split('/')[0]);
        }
    }
    return linked;
}

export function home(maps, ctx)
{
    if (maps.length === 0)
    {
        return [create('p', { class: 'muted' }, t('home.empty'))];
    }

    const overview = maps.find(map => map.overview);
    const linked = overview ? mapsLinkedFrom(overview, ctx) : new Set();
    const others = maps.filter(map => map !== overview && !linked.has(map.p));
    const blocks = [];

    // The overview leads, full width.
    if (overview)
    {
        blocks.push(row(card(overview.p, ctx, { text: cardText(overview), wide: true })));
    }

    if (others.length > 0)
    {
        const caption = t(overview ? 'home.other' : 'home.maps');
        const cards = others.map(map => card(map.p, ctx, { text: cardText(map) }));
        blocks.push(create('div', {}, create('div', { class: 'caption' }, caption), row(cards)));
    }
    return blocks;
}

/** A foldable list of short lines. */
function fold(title, lines)
{
    if (lines.length === 0)
    {
        return null;
    }

    const items = lines.map(text => create('div', { class: 'item mono', style: SMALL_TEXT }, text));
    return create('details', {}, create('summary', {}, title), create('div', {}, items));
}

/** What the scan found in the project: packages, assemblies, files by type. */
export function projectSummary(project)
{
    if (!project)
    {
        return [];
    }

    const packages = project.packages.map(item => `${item.name}  ${item.version}`);
    const assemblies = project.assemblies.map(assembly =>
    {
        const references = assembly.references.join(', ') || t('home.noRefs');
        return `${assembly.name}  →  ${references}`;
    });
    const types = Object.entries(project.types || {})
        .sort((first, second) => second[1] - first[1]) // the most frequent file type first
        .map(([extension, count]) => `${extension} — ${count}`);
    const unityLine = project.unityRoot ? t('home.unity', project.unityRoot) : t('home.noUnity');

    return [
        create('h2', {}, t('home.project')),
        create('p', { class: 'summary muted' }, unityLine),
        fold(`${t('home.packages')}: ${packages.length}`, packages),
        fold(`${t('home.assemblies')}: ${assemblies.length}`, assemblies),
        fold(`${t('home.types')}: ${types.length}`, types),
    ];
}
