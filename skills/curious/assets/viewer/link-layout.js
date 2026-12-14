// Where each dependency arrow runs. Pure geometry: card rectangles in, SVG paths and label places out.
//
// Cards stand in rows and columns. The space under a row is a "channel": the gap to the next row,
// or the strip under the last row. An arrow is one of four kinds:
//   neighbors in a row       a straight arrow in the gap between the two cards;
//   one right over another   a straight arrow down or up through the channel between them;
//   in one row, or in rows   out of a card's edge, along its own "track" in the channel, into the other card;
//   next to each other
//   rows further apart       the same, but past the rows in between it goes down a gap between two columns.
//
// What keeps the picture readable:
//   - every arrow end has its own "pin" on the card's edge, and two cards of one column share their
//     pins, so no two arrows ever run along the same vertical line;
//   - every arrow has its own track, so no two arrows ever run along the same horizontal line;
//   - the order of pins and tracks is chosen so that arrows cross as rarely as possible;
//   - a strip beside each card edge has no tracks: arrowheads and labels stand there;
//   - no arrow runs under a card.

const CORNER = 7;                  // corner radius of a bend
const GAP = 4;                     // between a card's edge and the tip of an arrowhead
export const HEAD_LENGTH = 10;     // length of an arrowhead; the line ends at its base, the head goes on to the tip
export const HEAD_WIDTH = 8;
const TRACK_STEP = 7;              // distance between two tracks, when there is room
const RISER_STEP = 9;              // distance between two arrows going down one gap between columns
// The strip beside a card edge that tracks keep out of. An arrow comes to its head along a straight piece:
// the strip holds the gap, the head, that straight piece and the bend, and the label beside them.
const STRAIGHT_BEFORE_HEAD = 9;
const BAND = GAP + HEAD_LENGTH + STRAIGHT_BEFORE_HEAD + CORNER;
const LAST_MARGIN = 4;             // under the last row tracks may come this close to the bottom
const PIN_STEP = 18;               // distance between two pins on a card edge, when there is room
const PIN_MARGIN = 24;             // pins keep this far from a card's corners
const PAIR_SHIFT = 9;              // the two arrows of a pair of neighbors run this far from the middle
const LABEL_LINE = 13;             // height of one label line
const LABEL_SIDE = 9;              // between an arrow and its label
const SAME_ROW_TOLERANCE = 8;      // cards whose tops differ by less stand in one row
const SAME_COLUMN_TOLERANCE = 12;  // cards whose centers differ by less stand in one column
const MAX_PASSES = 20;             // rounds of "swap two neighbors if arrows then cross less"

/** 0, +1, -1, +2, -2...: puts the first item in the middle and the next ones to both sides of it. */
function spread(number)
{
    const side = number % 2 === 1 ? 1 : -1;
    return side * Math.ceil(number / 2);
}

/** The point that lies the given distance from one point toward another. */
function toward(from, to, distance)
{
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length === 0)
    {
        return from;
    }
    return {
        x: from.x + (to.x - from.x) * distance / length,
        y: from.y + (to.y - from.y) * distance / length,
    };
}

/** An SVG path through the points, with every corner rounded. */
function roundedPath(points)
{
    const parts = [`M${points[0].x} ${points[0].y}`];

    for (let index = 1; index + 1 < points.length; index++)
    {
        const before = points[index - 1];
        const corner = points[index];
        const after = points[index + 1];

        // A short piece gets a smaller radius, so that two corners never overlap.
        const lengthIn = Math.hypot(corner.x - before.x, corner.y - before.y);
        const lengthOut = Math.hypot(after.x - corner.x, after.y - corner.y);
        const radius = Math.min(CORNER, lengthIn / 2, lengthOut / 2);

        const bendStart = toward(corner, before, radius);
        const bendEnd = toward(corner, after, radius);
        parts.push(`L${bendStart.x} ${bendStart.y}`);
        parts.push(`Q${corner.x} ${corner.y} ${bendEnd.x} ${bendEnd.y}`);
    }

    const last = points[points.length - 1];
    parts.push(`L${last.x} ${last.y}`);
    return parts.join(' ');
}

/** Groups the cards into rows, top to bottom, and writes the row number into each card's box. */
function findRows(boxes)
{
    const sorted = Array.from(boxes.values()).sort((first, second) => first.y - second.y);
    const rows = []; // { top, bottom, boxes }

    for (const box of sorted)
    {
        let row = rows[rows.length - 1];
        const startsNewRow = !row || box.y - row.top > SAME_ROW_TOLERANCE;
        if (startsNewRow)
        {
            row = { top: box.y, bottom: box.bottom, boxes: [] };
            rows.push(row);
        }

        row.bottom = Math.max(row.bottom, box.bottom);
        row.boxes.push(box);
        box.row = rows.length - 1;
    }
    return rows;
}

/** Groups the cards into columns, left to right, and writes the column number into each card's box. */
function findColumns(boxes)
{
    const sorted = Array.from(boxes.values()).sort((first, second) => first.cx - second.cx);
    const columns = []; // { cx, left, right }

    for (const box of sorted)
    {
        let column = columns[columns.length - 1];
        const startsNewColumn = !column || box.cx - column.cx > SAME_COLUMN_TOLERANCE;
        if (startsNewColumn)
        {
            column = { cx: box.cx, left: box.x, right: box.x + box.w };
            columns.push(column);
        }

        column.left = Math.min(column.left, box.x);
        column.right = Math.max(column.right, box.x + box.w);
        box.column = columns.length - 1;
    }
    return columns;
}

/** Is there a card of the row standing between the two? */
function hasCardBetween(row, first, second)
{
    const left = Math.min(first.cx, second.cx);
    const right = Math.max(first.cx, second.cx);
    return row.boxes.some(box => box.cx > left && box.cx < right);
}

/** Neighbors in a row: a short straight arrow in the gap between them. */
function routeNeighbors(from, to)
{
    const goesRight = to.cx > from.cx;
    // The two directions of a pair run at different heights and do not overlap.
    const y = Math.min(from.cy, to.cy) + (goesRight ? -PAIR_SHIFT : PAIR_SHIFT);
    const headRoom = GAP + HEAD_LENGTH; // the line stops at the base of the arrowhead
    const x1 = goesRight ? from.x + from.w : from.x;
    const x2 = goesRight ? to.x - headRoom : to.x + to.w + headRoom;

    return {
        path: `M${x1} ${y} H${x2}`,
        label: { x: (x1 + x2) / 2, y: y + (goesRight ? -7 : 15), anchor: 'middle' },
    };
}

function swapWithNext(list, index)
{
    const item = list[index];
    list[index] = list[index + 1];
    list[index + 1] = item;
}

/**
 * Does the vertical piece at a pin run through the given track?
 * side 'top': the piece comes from above the channel and goes down to its own track;
 * side 'bottom': it comes from below and goes up; side 'both': a straight arrow, top to bottom.
 */
function passesTrack(side, ownTrack, track)
{
    if (side === 'both')
    {
        return true;
    }
    return side === 'top' ? track < ownTrack : track > ownTrack;
}

/** The space under one row of cards, with every arrow piece that runs through it. */
class Channel
{
    constructor(row, top, bottom, isLast)
    {
        this.row = row;          // number of the row above this channel
        this.top = top;          // bottom edge of that row
        this.bottom = bottom;    // top edge of the next row, or the bottom of the drawing
        this.isLast = isLast;    // no row below
        this.nets = [];          // every arrow piece of this channel: { pins, isStraight }
        this.tracks = [];        // the pieces that run along a track, listed from the top track down
        this.columns = [];       // movable pins by column: { cx, width, pins }, pins listed left to right
    }

    /** The pins of the column this card stands in. The cards over and under the channel share them. */
    column(box)
    {
        let column = this.columns.find(candidate => Math.abs(candidate.cx - box.cx) < SAME_COLUMN_TOLERANCE);
        if (!column)
        {
            column = { cx: box.cx, width: box.w, pins: [] };
            this.columns.push(column);
        }
        column.width = Math.min(column.width, box.w);
        return column;
    }

    /** A new pin on the edge of a card. otherX is where its arrow goes: the pin starts on that side. */
    addPin(box, side, otherX)
    {
        const pin = { x: 0, side, otherX };
        this.column(box).pins.push(pin);
        return pin;
    }

    /** A piece between two pins along a track; with one and the same pin given twice, a straight piece. */
    addNet(firstPin, secondPin)
    {
        const isStraight = firstPin === secondPin;
        const net = { pins: isStraight ? [firstPin] : [firstPin, secondPin], isStraight };
        this.nets.push(net);
        if (!isStraight)
        {
            this.tracks.push(net);
        }
        return net;
    }

    /** Spreads the pins of every column evenly around the column's middle, in their current order. */
    placePins()
    {
        for (const column of this.columns)
        {
            const count = column.pins.length;
            const room = Math.max(0, column.width - 2 * PIN_MARGIN);
            const step = count > 1 ? Math.min(PIN_STEP, room / (count - 1)) : 0;
            column.pins.forEach((pin, index) =>
            {
                pin.x = column.cx + (index - (count - 1) / 2) * step;
            });
        }
    }

    /** How many times arrows cross with the current order of pins and tracks. */
    crossings()
    {
        let count = 0;
        for (const net of this.nets)
        {
            const ownTrack = this.tracks.indexOf(net);
            for (const pin of net.pins)
            {
                count += this.crossingsAt(net, pin, ownTrack);
            }
        }
        return count;
    }

    /** How many horizontal pieces of other arrows the vertical piece at this pin runs through. */
    crossingsAt(net, pin, ownTrack)
    {
        let count = 0;
        this.tracks.forEach((other, track) =>
        {
            if (other === net)
            {
                return;
            }

            const left = Math.min(other.pins[0].x, other.pins[1].x);
            const right = Math.max(other.pins[0].x, other.pins[1].x);
            const isOverPiece = pin.x > left && pin.x < right;
            if (isOverPiece && passesTrack(pin.side, ownTrack, track))
            {
                count++;
            }
        });
        return count;
    }

    /** Swaps each two neighbors of the list in turn and keeps a swap when arrows then cross less. */
    improveOrder(list, best)
    {
        for (let index = 0; index + 1 < list.length; index++)
        {
            swapWithNext(list, index);
            this.placePins();

            const count = this.crossings();
            if (count < best)
            {
                best = count;
            }
            else
            {
                swapWithNext(list, index); // no better: put it back
                this.placePins();
            }
        }
        return best;
    }

    /** Picks the order of pins in every column and the order of tracks, so that arrows cross as rarely as possible. */
    untangle()
    {
        // A sensible start: a pin stands on the side its arrow goes to, a shorter piece takes a higher track.
        for (const column of this.columns)
        {
            column.pins.sort((first, second) => first.otherX - second.otherX);
        }
        this.placePins();
        this.tracks.sort((first, second) => this.width(first) - this.width(second));

        let best = this.crossings();
        for (let pass = 0; pass < MAX_PASSES; pass++)
        {
            const before = best;
            for (const column of this.columns)
            {
                best = this.improveOrder(column.pins, best);
            }
            best = this.improveOrder(this.tracks, best);

            if (best === before)
            {
                break; // a whole round changed nothing
            }
        }
    }

    width(net)
    {
        return Math.abs(net.pins[0].x - net.pins[1].x);
    }

    /** The y of a piece's track. Tracks keep out of the strips beside the cards and squeeze together when many. */
    trackY(net)
    {
        const first = this.top + BAND;
        const last = this.bottom - (this.isLast ? LAST_MARGIN : BAND);
        const count = this.tracks.length;
        const room = Math.max(0, last - first);
        const step = count > 1 ? Math.min(TRACK_STEP, room / (count - 1)) : 0;

        // Between two rows the tracks stand in the middle of the gap; under the last row, right under the cards.
        const height = step * (count - 1);
        const start = this.isLast ? first : first + (room - height) / 2;
        return start + this.tracks.indexOf(net) * step;
    }
}

/** The rows, columns and channels of one frame, and the plan of every arrow in it. */
class Layout
{
    constructor(boxes, height)
    {
        this.rows = findRows(boxes);
        this.columns = findColumns(boxes);
        this.plans = [];

        this.channels = this.rows.map((row, index) =>
        {
            const isLast = index === this.rows.length - 1;
            const bottom = isLast ? height : this.rows[index + 1].top;
            return new Channel(index, row.bottom, bottom, isLast);
        });

        // The gaps between columns: arrows between rows far apart go down them.
        this.gaps = [];
        for (let index = 0; index + 1 < this.columns.length; index++)
        {
            const center = (this.columns[index].right + this.columns[index + 1].left) / 2;
            this.gaps.push({ center, risers: 0 });
        }
    }

    /** Decides how an arrow runs. Returns its route; path and label are filled in by finish(). */
    add(from, to, labelAtTarget)
    {
        const isSameRow = from.row === to.row;
        if (isSameRow && !hasCardBetween(this.rows[from.row], from, to))
        {
            return routeNeighbors(from, to);
        }

        // start and end: { box, edge, pin }; pieces: [{ channel, net }] in the order the arrow passes them.
        const plan = { route: { path: '', label: null }, labelAtTarget, start: null, end: null, pieces: [], riserX: null };
        const rowsApart = Math.abs(from.row - to.row);
        const canGoAround = rowsApart > 1 && this.gaps.length > 0;

        if (isSameRow)
        {
            this.planUnderRow(plan, from, to);
        }
        else if (canGoAround)
        {
            this.planFarRows(plan, from, to);
        }
        else
        {
            this.planNextRows(plan, from, to);
        }

        this.plans.push(plan);
        return plan.route;
    }

    /** Far apart in one row: out of the bottom edge, along a track under the row, into the bottom edge. */
    planUnderRow(plan, from, to)
    {
        const channel = this.channels[from.row];
        plan.start = { box: from, edge: 'bottom', pin: channel.addPin(from, 'top', to.cx) };
        plan.end = { box: to, edge: 'bottom', pin: channel.addPin(to, 'top', from.cx) };
        plan.pieces.push({ channel, net: channel.addNet(plan.start.pin, plan.end.pin) });
    }

    /** Rows next to each other: through the channel between them, straight when one card is right over the other. */
    planNextRows(plan, from, to)
    {
        const goesDown = to.row > from.row;
        const upper = goesDown ? from : to;
        const lower = goesDown ? to : from;
        const channel = this.channels[upper.row];

        let upperPin;
        let lowerPin;
        if (upper.column === lower.column)
        {
            upperPin = channel.addPin(upper, 'both', upper.cx);
            lowerPin = upperPin; // one pin for both cards: one vertical line
        }
        else
        {
            upperPin = channel.addPin(upper, 'top', lower.cx);
            lowerPin = channel.addPin(lower, 'bottom', upper.cx);
        }

        const piece = { channel, net: channel.addNet(upperPin, lowerPin) };
        this.setEnds(plan, goesDown, upper, upperPin, lower, lowerPin, [piece]);
    }

    /**
     * Rows further apart: along a track under the upper card to a gap between two columns,
     * down the gap past the rows in between, along a track over the lower card, into it.
     */
    planFarRows(plan, from, to)
    {
        const goesDown = to.row > from.row;
        const upper = goesDown ? from : to;
        const lower = goesDown ? to : from;

        const gap = this.gapBeside(upper, lower);
        plan.riserX = gap.center + spread(gap.risers) * RISER_STEP;
        gap.risers++;

        // In each channel the place in the gap acts as a pin that does not move.
        const upperChannel = this.channels[upper.row];
        const lowerChannel = this.channels[lower.row - 1];
        const upperPin = upperChannel.addPin(upper, 'top', plan.riserX);
        const lowerPin = lowerChannel.addPin(lower, 'bottom', plan.riserX);
        const upperNet = upperChannel.addNet(upperPin, { x: plan.riserX, side: 'bottom' });
        const lowerNet = lowerChannel.addNet({ x: plan.riserX, side: 'top' }, lowerPin);

        const pieces = [{ channel: upperChannel, net: upperNet }, { channel: lowerChannel, net: lowerNet }];
        this.setEnds(plan, goesDown, upper, upperPin, lower, lowerPin, pieces);
    }

    /** The gap between columns next to the upper card, on the side of the lower card. */
    gapBeside(upper, lower)
    {
        const goesLeft = lower.column < upper.column;
        const isLastColumn = upper.column === this.columns.length - 1;
        const index = goesLeft || isLastColumn ? upper.column - 1 : upper.column;
        return this.gaps[index];
    }

    /** Writes into the plan where the arrow starts and ends; pieces are given from the upper card down. */
    setEnds(plan, goesDown, upper, upperPin, lower, lowerPin, pieces)
    {
        const upperEnd = { box: upper, edge: 'bottom', pin: upperPin };
        const lowerEnd = { box: lower, edge: 'top', pin: lowerPin };
        plan.start = goesDown ? upperEnd : lowerEnd;
        plan.end = goesDown ? lowerEnd : upperEnd;
        plan.pieces = goesDown ? pieces : pieces.reverse();
    }

    /** The corners of an arrow, from the edge of its first card to the base of the arrowhead at its second. */
    pointsOf(plan)
    {
        const headRoom = GAP + HEAD_LENGTH;
        const startY = plan.start.edge === 'bottom' ? plan.start.box.bottom : plan.start.box.y;
        const endY = plan.end.edge === 'bottom' ? plan.end.box.bottom + headRoom : plan.end.box.y - headRoom;

        // The arrow keeps one x between two tracks: its first pin, the gap between columns if any, its last pin.
        const xs = [plan.start.pin.x];
        if (plan.riserX !== null)
        {
            xs.push(plan.riserX);
        }
        xs.push(plan.end.pin.x);

        const tracks = plan.pieces
            .filter(piece => !piece.net.isStraight)
            .map(piece => piece.channel.trackY(piece.net));

        const points = [{ x: xs[0], y: startY }];
        tracks.forEach((track, index) =>
        {
            points.push({ x: xs[index], y: track });
            points.push({ x: xs[index + 1], y: track });
        });
        points.push({ x: xs[xs.length - 1], y: endY });
        return points;
    }

    /**
     * Labels stand in the strip beside the card the arrow is labeled at, next to the arrow's end:
     * the leftmost label of a card edge to the left of its arrow, the others to the right.
     */
    placeLabels()
    {
        const labelsByEdge = new Map(); // "card id edge" -> the ends labeled there, with their plans
        for (const plan of this.plans)
        {
            const end = plan.labelAtTarget ? plan.end : plan.start;
            const key = `${end.box.id} ${end.edge}`;
            if (!labelsByEdge.has(key))
            {
                labelsByEdge.set(key, []);
            }
            labelsByEdge.get(key).push({ plan, end });
        }

        for (const labels of labelsByEdge.values())
        {
            labels.sort((first, second) => first.end.pin.x - second.end.pin.x);
            labels.forEach((label, index) =>
            {
                label.plan.route.label = this.labelPlace(label.end, index, labels.length);
            });
        }
    }

    labelPlace(end, index, count)
    {
        const isLeftOfArrow = count > 1 && index === 0;
        const extraLines = Math.max(0, index - 1); // a third label and further ones stack away from the card
        const y = end.edge === 'bottom'
            ? end.box.bottom + 14 + extraLines * LABEL_LINE
            : end.box.y - 7 - extraLines * LABEL_LINE;

        return {
            x: isLeftOfArrow ? end.pin.x - LABEL_SIDE : end.pin.x + LABEL_SIDE,
            y,
            anchor: isLeftOfArrow ? 'end' : 'start',
        };
    }

    /** Lays out everything taken in by add() and fills in the routes. */
    finish()
    {
        for (const channel of this.channels)
        {
            channel.untangle();
        }
        for (const plan of this.plans)
        {
            plan.route.path = roundedPath(this.pointsOf(plan));
        }
        this.placeLabels();
    }
}

/**
 * boxes: Map of card id -> { id, x, y, w, h, cx, cy, bottom }, relative to the drawing;
 * arrows: [{ from, to, labelAtTarget }], labelAtTarget says at which end the label stands;
 * height: the height of the drawing.
 * Returns one entry per arrow, in the same order: { path, label: { x, y, anchor } }, or null when a card is missing.
 */
export function routeLinks(boxes, arrows, height)
{
    const layout = new Layout(boxes, height);
    const routes = arrows.map(arrow =>
    {
        const from = boxes.get(arrow.from);
        const to = boxes.get(arrow.to);
        if (!from || !to)
        {
            return null;
        }
        return layout.add(from, to, arrow.labelAtTarget);
    });

    layout.finish();
    return routes;
}
