// The "sequence" diagram: participants as lifelines at top, numbered call/reply arrows top to bottom.
// Clicking or pressing Enter on a message row opens that exact line in the user's editor.
import { create } from './dom.js';
import { frameHead, frameClass } from './cards.js';
import * as api from './api.js';
import { toast } from './open.js';
import { t } from './i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const VALID_KINDS = new Set(['code', 'asset', 'package']);
const PAD_X = 16;
const PAD_Y = 20;
const BOX_W = 144;
const BOX_H = 56;
const COL_GAP = 28;
const FIRST_ROW_OFFSET = 44;
const ROW_STEP = 50;
const SELF_LOOP_W = 36;
const SELF_LOOP_H = 22;
const FOOT_H = 28;
const ARROW_HEAD_LEN = 9;
const ARROW_HEAD_W = 7;
const MAX_NAME_CHARS = 17;
const MAX_ROLE_CHARS = 22;
const CHAR_PX = 7.2;
const MIN_LABEL_CHARS = 18;
const MAX_LABEL_CHARS = 56;
const SELF_LABEL_CHARS = 24;
const MIN_RIGHT_MARGIN = 76;
const MAX_RIGHT_MARGIN = 180;

let nextInstanceId = 1;

function svgEl(tag, attributes = {}, text = '')
{
    const element = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes))
    {
        if (value != null && value !== '')
        {
            element.setAttribute(key, String(value));
        }
    }
    if (text)
    {
        element.textContent = text;
    }
    return element;
}

function truncate(text, limit)
{
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= limit)
    {
        return clean;
    }
    return `${clean.slice(0, Math.max(1, limit - 1))}…`;
}

function baseName(file)
{
    return String(file || '').split('/').pop();
}

function formatLocationLabel(file, line, fallbackPath)
{
    if (fallbackPath && file === fallbackPath)
    {
        return `:${line} ↗`;
    }
    return `${baseName(file)}:${line} ↗`;
}

async function openMessageLocation(file, line)
{
    if (api.isStatic())
    {
        const target = line ? `${file}:${line}` : file;
        try
        {
            await navigator.clipboard.writeText(target);
            toast(t('open.copiedPath', target));
        }
        catch
        {
            toast(target);
        }
        return;
    }

    let isOpened = false;
    try
    {
        isOpened = await api.open(file, line || 0, 'editor');
    }
    catch
    {
        // Handled below with fallback toast.
    }
    if (!isOpened)
    {
        toast(t('open.failed', file));
    }
}

function buildMarkers(callId, replyId)
{
    const defs = svgEl('defs');
    const triangle = `M0 0 L${ARROW_HEAD_LEN} ${ARROW_HEAD_W / 2} L0 ${ARROW_HEAD_W} z`;
    const variants = [
        [callId, 'var(--accent)'],
        [replyId, 'var(--text-2)'],
    ];
    for (const [id, fill] of variants)
    {
        const marker = svgEl('marker', {
            id,
            markerUnits: 'userSpaceOnUse',
            viewBox: `0 0 ${ARROW_HEAD_LEN} ${ARROW_HEAD_W}`,
            markerWidth: ARROW_HEAD_LEN,
            markerHeight: ARROW_HEAD_W,
            refX: ARROW_HEAD_LEN - 0.5,
            refY: ARROW_HEAD_W / 2,
            orient: 'auto',
        });
        marker.append(svgEl('path', { d: triangle, fill }));
        defs.append(marker);
    }
    return defs;
}

function drawParticipantBox(svg, participant, centerX, topY)
{
    const x = centerX - BOX_W / 2;
    const isFocal = Boolean(participant.focal);
    const kind = VALID_KINDS.has(participant.kind) ? participant.kind : 'code';
    const boxClass = isFocal ? 'sequence-box focal' : 'sequence-box';
    const stripeClass = isFocal ? 'sequence-stripe focal' : `sequence-stripe kind-${kind}`;

    const group = svgEl('g');
    group.append(svgEl('title', {}, participant.role ? `${participant.name} — ${participant.role}` : participant.name));
    group.append(svgEl('rect', {
        x,
        y: topY,
        width: BOX_W,
        height: BOX_H,
        rx: 8,
        class: boxClass,
    }));
    group.append(svgEl('rect', {
        x: x + 1,
        y: topY,
        width: BOX_W - 2,
        height: 3,
        rx: 1.5,
        class: stripeClass,
    }));

    const hasRole = Boolean(participant.role);
    const nameY = hasRole ? topY + 24 : topY + 33;
    group.append(svgEl('text', {
        x: centerX,
        y: nameY,
        'text-anchor': 'middle',
        class: 'sequence-name',
    }, truncate(participant.name, MAX_NAME_CHARS)));

    if (hasRole)
    {
        group.append(svgEl('text', {
            x: centerX,
            y: topY + 42,
            'text-anchor': 'middle',
            class: 'sequence-role',
        }, truncate(participant.role, MAX_ROLE_CHARS)));
    }
    svg.append(group);
}

function computeLabelLimit(fromX, toX, isSelf)
{
    if (isSelf)
    {
        return SELF_LABEL_CHARS;
    }
    const availablePx = Math.max(80, Math.abs(toX - fromX) - 24);
    const fitChars = Math.floor(availablePx / CHAR_PX);
    return Math.max(MIN_LABEL_CHARS, Math.min(MAX_LABEL_CHARS, fitChars));
}

function drawMessageRow(svg, message, index, layout)
{
    const { centers, totalWidth, rowY, fallbackPath, callId, replyId } = layout;
    const fromX = centers.get(message.from);
    const toX = centers.get(message.to);
    if (fromX == null || toX == null)
    {
        return;
    }

    const isReply = Boolean(message.reply);
    const isSelf = message.from === message.to;
    const file = message.path || fallbackPath;
    const hasLocation = Boolean(file) && Boolean(message.line);
    const fullText = String(message.text || '').replace(/\s+/g, ' ').trim();
    const rowAttrs = { class: hasLocation ? 'sequence-row clickable' : 'sequence-row' };
    if (hasLocation)
    {
        rowAttrs.tabindex = '0';
        rowAttrs.role = 'button';
        rowAttrs['aria-label'] = `${index + 1}. ${fullText} (${file}:${message.line})`;
    }
    const group = svgEl('g', rowAttrs);
    group.append(svgEl('title', {}, hasLocation ? `${fullText} — ${file}:${message.line}` : fullText));

    group.append(svgEl('rect', {
        x: 8,
        y: rowY - 26,
        width: totalWidth - 16,
        height: ROW_STEP - 6,
        rx: 6,
        class: 'sequence-row-bg',
    }));

    const marker = isReply ? `url(#${replyId})` : `url(#${callId})`;
    const arrowClass = isReply ? 'sequence-arrow reply' : 'sequence-arrow';

    if (isSelf)
    {
        const pathData = `M${fromX} ${rowY - 6} H${fromX + SELF_LOOP_W} V${rowY + SELF_LOOP_H - 6} H${fromX + 2}`;
        group.append(svgEl('path', { d: pathData, class: arrowClass, 'marker-end': marker }));
    }
    else
    {
        const direction = toX > fromX ? 1 : -1;
        const startX = fromX + direction * 2;
        const endX = toX - direction * 2;
        group.append(svgEl('path', {
            d: `M${startX} ${rowY} H${endX}`,
            class: arrowClass,
            'marker-end': marker,
        }));
    }

    // Step number badge on the left edge of the row.
    group.append(svgEl('circle', { cx: 24, cy: rowY - 2, r: 10, class: 'sequence-badge' }));
    group.append(svgEl('text', {
        x: 24,
        y: rowY + 2,
        'text-anchor': 'middle',
        class: 'sequence-badge-text',
    }, String(index + 1)));

    const labelLimit = computeLabelLimit(fromX, toX, isSelf);
    const labelText = truncate(fullText, labelLimit);
    const labelX = isSelf ? fromX + SELF_LOOP_W + 8 : (fromX + toX) / 2;
    const labelAnchor = isSelf ? 'start' : 'middle';
    const labelY = isSelf ? rowY + 6 : rowY - 8;
    group.append(svgEl('text', {
        x: labelX,
        y: labelY,
        'text-anchor': labelAnchor,
        class: isReply ? 'sequence-label reply' : 'sequence-label',
    }, labelText));

    if (hasLocation)
    {
        const locLabel = truncate(formatLocationLabel(file, message.line, fallbackPath), 24);
        const locText = svgEl('text', {
            x: totalWidth - 14,
            y: rowY + 3,
            'text-anchor': 'end',
            class: 'sequence-loc',
        }, locLabel);
        group.append(locText);

        function activate(event)
        {
            event.stopPropagation();
            openMessageLocation(file, message.line);
        }
        group.addEventListener('click', activate);
        group.addEventListener('keydown', event =>
        {
            const isActivateKey = event.key === 'Enter' || event.key === ' ';
            if (isActivateKey)
            {
                event.preventDefault();
                activate(event);
            }
        });
    }

    svg.append(group);
}

function measureRightMargin(participants, messages, fallbackPath)
{
    let maxLocChars = 0;
    const lastId = participants[participants.length - 1]?.id;
    let hasLastSelfLoop = false;

    for (const message of messages)
    {
        const isLastSelfLoop = Boolean(lastId) && message.from === lastId;
        if (isLastSelfLoop && message.to === lastId)
        {
            hasLastSelfLoop = true;
        }
        const file = message.path || fallbackPath;
        if (file && message.line)
        {
            const length = Math.min(24, formatLocationLabel(file, message.line, fallbackPath).length);
            maxLocChars = Math.max(maxLocChars, length);
        }
    }

    const locSpace = maxLocChars > 0 ? Math.ceil(maxLocChars * 7.2) + 24 : 36;
    const selfExtra = hasLastSelfLoop ? SELF_LOOP_W + 148 : 0;
    return Math.max(MIN_RIGHT_MARGIN, Math.min(MAX_RIGHT_MARGIN + selfExtra, locSpace + selfExtra));
}

export function sequence(node, nodePath, ctx)
{
    const participants = Array.isArray(node.participants)
        ? node.participants.filter(item => Boolean(item) && Boolean(item.id))
        : [];
    const messages = Array.isArray(node.messages)
        ? node.messages.filter(item => Boolean(item) && Boolean(item.from))
        : [];

    const instanceId = nextInstanceId++;
    const callId = `seq-call-${instanceId}`;
    const replyId = `seq-reply-${instanceId}`;

    const colStep = BOX_W + COL_GAP;
    const leftMargin = PAD_X + 24; // space for step number badges
    const rightMargin = measureRightMargin(participants, messages, node.path);
    const bodyWidth = Math.max(1, participants.length) * BOX_W + Math.max(0, participants.length - 1) * COL_GAP;
    const totalWidth = leftMargin + bodyWidth + rightMargin;
    const firstRowY = PAD_Y + BOX_H + FIRST_ROW_OFFSET;
    const lifelineEndY = firstRowY + Math.max(1, messages.length) * ROW_STEP + 12;
    const totalHeight = lifelineEndY + FOOT_H;

    const svg = svgEl('svg', {
        class: 'sequence-svg',
        width: totalWidth,
        height: totalHeight,
        viewBox: `0 0 ${totalWidth} ${totalHeight}`,
    });
    svg.append(buildMarkers(callId, replyId));

    const centers = new Map();
    participants.forEach((participant, index) =>
    {
        const centerX = leftMargin + BOX_W / 2 + index * colStep;
        centers.set(participant.id, centerX);
        svg.append(svgEl('line', {
            x1: centerX,
            y1: PAD_Y + BOX_H,
            x2: centerX,
            y2: lifelineEndY,
            class: 'sequence-lifeline',
        }));
    });

    participants.forEach(participant =>
    {
        drawParticipantBox(svg, participant, centers.get(participant.id), PAD_Y);
    });

    messages.forEach((message, index) =>
    {
        const rowY = firstRowY + index * ROW_STEP;
        drawMessageRow(svg, message, index, {
            centers,
            totalWidth,
            rowY,
            fallbackPath: node.path,
            callId,
            replyId,
        });
    });

    const wrap = create('div', { class: 'sequence-wrap' });
    wrap.append(svg);

    return create('section', { class: frameClass(nodePath, ctx), 'data-node': nodePath },
        frameHead(node, nodePath, ctx),
        wrap);
}
