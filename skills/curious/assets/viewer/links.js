// Dependency arrows between the cards of a "parts" frame. An arrow from A to B means "A uses B".
// This module measures the cards, draws the arrows and reacts to the pointer;
// where each arrow runs is decided in link-layout.js.
// Only the strongest few arrows are drawn at rest. Pointing at a card shows all of its own:
// what it uses in one color, what uses it in another, each with its label beside the other card.
import { create } from './dom.js';
import { routeLinks, HEAD_LENGTH, HEAD_WIDTH } from './link-layout.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const IDLE_ARROWS = 8; // arrows shown while no card is pointed at: the strongest, links come sorted

// Arrow kind -> the color variable from styles.css.
// plain: nothing is pointed at; out: the pointed card uses the other one; in: the other one uses it.
const ARROW_COLORS = { plain: 'text-3', out: 'accent', in: 'asset' };

function svg(tag, attributes = {})
{
    const element = document.createElementNS(SVG_NAMESPACE, tag);
    for (const [key, value] of Object.entries(attributes))
    {
        element.setAttribute(key, value);
    }
    return element;
}

/**
 * The arrowhead shapes, one per color. A head has the same size whatever the thickness of its line,
 * and starts where the line ends: the line never shows through the tip.
 */
function arrowheads()
{
    const definitions = svg('defs');
    const triangle = `M0 0 L${HEAD_LENGTH} ${HEAD_WIDTH / 2} L0 ${HEAD_WIDTH} z`;

    for (const [kind, color] of Object.entries(ARROW_COLORS))
    {
        const marker = svg('marker', {
            id: `arrow-${kind}`,
            markerUnits: 'userSpaceOnUse',
            viewBox: `0 0 ${HEAD_LENGTH} ${HEAD_WIDTH}`,
            markerWidth: HEAD_LENGTH,
            markerHeight: HEAD_WIDTH,
            refX: 0.5, // half a pixel of overlap, so no hairline shows between the line and the head
            refY: HEAD_WIDTH / 2,
            orient: 'auto',
        });
        marker.append(svg('path', { d: triangle, style: `fill:var(--${color});stroke:none;opacity:1` }));
        definitions.append(marker);
    }
    return definitions;
}

/** Where the cards are at the moment of drawing: card id -> its rectangle, relative to the wrapper. */
function measureCards(wrap, cards)
{
    const base = wrap.getBoundingClientRect();
    const boxes = new Map();

    for (const [id, element] of cards)
    {
        const rect = element.getBoundingClientRect();
        const x = rect.x - base.x;
        const y = rect.y - base.y;
        boxes.set(id, {
            id,
            x,
            y,
            w: rect.width,
            h: rect.height,
            cx: x + rect.width / 2,    // center
            cy: y + rect.height / 2,
            bottom: y + rect.height,
        });
    }
    return boxes;
}

function arrowKind(link, focus)
{
    if (focus === link.from)
    {
        return 'out';
    }
    if (focus === link.to)
    {
        return 'in';
    }
    return 'plain';
}

/**
 * row: the element that holds the cards; cards: Map of child id -> card element;
 * links: [{ from, to, label }], the strongest first;
 * options: { nodePath, ctx } to keep the selected card's arrows pinned until another node is picked.
 */
export function withLinks(row, cards, links, options = {})
{
    const {
        nodePath,
        ctx,
        idleLimit = IDLE_ARROWS,
        showIdleLabels = false,
    } = options;
    const layer = svg('svg');
    const wrap = create('div', { class: 'linked' }, row);
    wrap.append(layer);
    let hovered = null; // id of the card under the pointer

    function selectedCardId()
    {
        if (!ctx?.sel || !nodePath)
        {
            return null;
        }
        for (const id of cards.keys())
        {
            if (ctx.resolve(`${nodePath}/${id}`) === ctx.sel)
            {
                return id;
            }
        }
        return null;
    }

    function drawArrow(link, kind, route)
    {
        layer.append(svg('path', {
            d: route.path,
            'marker-end': `url(#arrow-${kind})`,
            class: kind === 'plain' ? '' : kind,
        }));

        const shouldShowLabel = kind !== 'plain' || showIdleLabels;
        const hasLabel = shouldShowLabel && Boolean(link.label);
        if (hasLabel)
        {
            const text = svg('text', {
                x: route.label.x,
                y: route.label.y,
                'text-anchor': route.label.anchor,
                class: kind, // a label has the color of its arrow
            });
            text.textContent = link.label;
            layer.append(text);
        }
    }

    function draw()
    {
        const focus = hovered || selectedCardId();
        // Nothing focused: the strongest few. A card hovered or selected: all of its arrows and only them.
        const shown = focus
            ? links.filter(link => link.from === focus || link.to === focus)
            : links.slice(0, idleLimit);

        // The label stands at the far end of the arrow, away from the focused card.
        const arrows = shown.map(link =>
        {
            const kind = arrowKind(link, focus);
            return { from: link.from, to: link.to, kind, labelAtTarget: kind !== 'in' };
        });

        const boxes = measureCards(wrap, cards);
        const height = wrap.getBoundingClientRect().height;
        const routes = routeLinks(boxes, arrows, height);

        // Lines first, labels after them: a label is never under a line.
        layer.replaceChildren(arrowheads());
        routes.forEach((route, index) =>
        {
            if (route)
            {
                drawArrow(shown[index], arrows[index].kind, route);
            }
        });
        for (const text of layer.querySelectorAll('text'))
        {
            layer.append(text);
        }

        for (const [id, element] of cards)
        {
            element.classList.toggle('focus', id === focus);
        }
    }

    function setHovered(id)
    {
        hovered = id;
        draw();
    }

    for (const [id, element] of cards)
    {
        element.addEventListener('mouseenter', () => setHovered(id));
        element.addEventListener('mouseleave', () => setHovered(null));
    }

    // Redraw pinned arrows whenever selection changes without rebuilding the diagram DOM.
    wrap.addEventListener('curious:select', draw);

    // The first drawing, and a new one every time the cards move or change size.
    new ResizeObserver(draw).observe(row);
    return wrap;
}
