// Exports the currently rendered #schema diagram as a standalone dark-themed SVG or 2x PNG.
// Uses live DOM geometry and active theme CSS variables — zero external dependencies.
const SVG_NS = 'http://www.w3.org/2000/svg';
const EXPORT_PADDING = 24;
const PNG_SCALE = 2;
const AVERAGE_CHAR_WIDTH = 0.58;

function cssVar(name)
{
    return window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function el(tag, attributes = {}, text = '')
{
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes))
    {
        if (value != null && value !== '')
        {
            node.setAttribute(key, String(value));
        }
    }
    if (text)
    {
        node.textContent = text;
    }
    return node;
}

/** Word-wraps text into lines that fit inside maxWidth, optionally clamping to maxLines with ellipsis. */
function wrapText(text, maxWidth, fontSize, maxLines)
{
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean)
    {
        return [];
    }

    const maxChars = Math.max(8, Math.floor(maxWidth / (fontSize * AVERAGE_CHAR_WIDTH)));
    const words = clean.split(' ');
    const lines = [];
    let current = '';

    for (const word of words)
    {
        const candidate = current ? `${current} ${word}` : word;
        if (candidate.length <= maxChars)
        {
            current = candidate;
            continue;
        }
        if (current)
        {
            lines.push(current);
        }
        current = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
    }
    if (current)
    {
        lines.push(current);
    }

    if (maxLines > 0 && lines.length > maxLines)
    {
        const kept = lines.slice(0, maxLines);
        const last = kept[maxLines - 1];
        kept[maxLines - 1] = last.endsWith('…') ? last : `${last.slice(0, Math.max(1, maxChars - 1))}…`;
        return kept;
    }
    return lines;
}

function appendTextLines(parent, lines, x, y, lineHeight, attributes)
{
    lines.forEach((line, index) =>
    {
        parent.append(el('text', { ...attributes, x, y: y + index * lineHeight }, line));
    });
}

function buildDefs(colors)
{
    const defs = el('defs');
    const pattern = el('pattern', {
        id: 'curious-dot-grid',
        width: 20,
        height: 20,
        patternUnits: 'userSpaceOnUse',
    });
    pattern.append(el('circle', { cx: 1, cy: 1, r: 1, fill: colors.lineStrong, opacity: 0.45 }));
    defs.append(pattern);

    const kinds = [
        ['plain', colors.text3],
        ['out', colors.accent],
        ['in', colors.asset],
    ];
    for (const [kind, color] of kinds)
    {
        const marker = el('marker', {
            id: `arrow-${kind}`,
            markerUnits: 'userSpaceOnUse',
            viewBox: '0 0 10 8',
            markerWidth: 10,
            markerHeight: 8,
            refX: 0.5,
            refY: 4,
            orient: 'auto',
        });
        marker.append(el('path', { d: 'M0 0 L10 4 L0 8 z', fill: color }));
        defs.append(marker);
    }

    const seqVariants = [
        ['seq-call', colors.accent],
        ['seq-reply', colors.text2],
    ];
    for (const [id, fill] of seqVariants)
    {
        const marker = el('marker', {
            id,
            markerUnits: 'userSpaceOnUse',
            viewBox: '0 0 9 7',
            markerWidth: 9,
            markerHeight: 7,
            refX: 8.5,
            refY: 3.5,
            orient: 'auto',
        });
        marker.append(el('path', { d: 'M0 0 L9 3.5 L0 7 z', fill }));
        defs.append(marker);
    }
    return defs;
}

function drawFrame(root, frame, base, colors, fonts)
{
    const rect = frame.getBoundingClientRect();
    const x = rect.x - base.x + EXPORT_PADDING;
    const y = rect.y - base.y + EXPORT_PADDING;
    const isTint = frame.classList.contains('tint');

    root.append(el('rect', {
        x,
        y,
        width: rect.width,
        height: rect.height,
        rx: 10,
        fill: isTint ? colors.codeTint : colors.surface,
        stroke: colors.lineStrong,
        'stroke-width': 1,
    }));
    if (isTint)
    {
        root.append(el('rect', {
            x,
            y,
            width: rect.width,
            height: rect.height,
            rx: 10,
            fill: 'url(#curious-dot-grid)',
        }));
    }

    const titleEl = frame.querySelector(':scope > .frame-head .name');
    if (titleEl)
    {
        const tr = titleEl.getBoundingClientRect();
        root.append(el('text', {
            x: tr.x - base.x + EXPORT_PADDING,
            y: tr.y - base.y + EXPORT_PADDING + 14,
            fill: colors.text,
            'font-family': fonts.mono,
            'font-size': 15,
            'font-weight': 600,
        }, titleEl.textContent.trim()));
    }

    const roleEl = frame.querySelector(':scope > .frame-role');
    if (roleEl && roleEl.textContent.trim())
    {
        const rr = roleEl.getBoundingClientRect();
        const lines = wrapText(roleEl.textContent, rect.width - 36, 13, 2);
        appendTextLines(root, lines, rr.x - base.x + EXPORT_PADDING, rr.y - base.y + EXPORT_PADDING + 12, 18, {
            fill: colors.text2,
            'font-family': fonts.sans,
            'font-size': 13,
        });
    }
}

function cardAccentColor(cardEl, colors)
{
    if (cardEl.classList.contains('focal'))
    {
        return colors.focal;
    }
    if (cardEl.classList.contains('kind-code'))
    {
        return colors.code;
    }
    if (cardEl.classList.contains('kind-asset'))
    {
        return colors.asset;
    }
    return colors.lineStrong;
}

function drawCard(root, cardEl, base, colors, fonts)
{
    const rect = cardEl.getBoundingClientRect();
    const x = rect.x - base.x + EXPORT_PADDING;
    const y = rect.y - base.y + EXPORT_PADDING;
    const isPackage = cardEl.classList.contains('kind-package');
    const isTodo = cardEl.classList.contains('todo');
    const isFocal = cardEl.classList.contains('focal');
    const accent = cardAccentColor(cardEl, colors);
    let fill = colors.surface;
    if (isFocal)
    {
        fill = colors.focalTint;
    }
    else if (isPackage)
    {
        fill = colors.surface2;
    }

    root.append(el('rect', {
        x,
        y,
        width: rect.width,
        height: rect.height,
        rx: 8,
        fill,
        stroke: isFocal ? colors.focal : colors.lineStrong,
        'stroke-width': 1,
        'stroke-dasharray': isPackage || isTodo ? '5 4' : '',
    }));

    if (!isPackage)
    {
        root.append(el('rect', {
            x,
            y: y + 1,
            width: 3,
            height: Math.max(0, rect.height - 2),
            rx: 1.5,
            fill: accent,
        }));
    }

    // Performer names can span two .name spans (e.g. "Inventory" + ".HasAll"); join all of them.
    const nameEls = Array.from(cardEl.querySelectorAll('.name'));
    if (nameEls.length > 0)
    {
        const nr = nameEls[0].getBoundingClientRect();
        const fullName = nameEls.map(node => node.textContent).join('');
        const lines = wrapText(fullName, rect.width - 28, 14, 2);
        appendTextLines(root, lines, nr.x - base.x + EXPORT_PADDING, nr.y - base.y + EXPORT_PADDING + 13, 18, {
            fill: colors.text,
            'font-family': fonts.mono,
            'font-size': 14,
            'font-weight': 600,
        });
    }

    const roleEl = cardEl.querySelector('.role');
    if (roleEl && roleEl.textContent.trim())
    {
        const rr = roleEl.getBoundingClientRect();
        const isGrid = Boolean(cardEl.closest('.parts-grid'));
        const lines = wrapText(roleEl.textContent, rect.width - 28, 13, isGrid ? 3 : 5);
        appendTextLines(root, lines, rr.x - base.x + EXPORT_PADDING, rr.y - base.y + EXPORT_PADDING + 12, 18, {
            fill: colors.text2,
            'font-family': fonts.sans,
            'font-size': 13,
        });
    }

    for (const transitionEl of cardEl.querySelectorAll('.trans'))
    {
        const tr = transitionEl.getBoundingClientRect();
        const lines = wrapText(transitionEl.textContent, rect.width - 28, 12, 2);
        appendTextLines(root, lines, tr.x - base.x + EXPORT_PADDING, tr.y - base.y + EXPORT_PADDING + 11, 16, {
            fill: colors.text2,
            'font-family': fonts.sans,
            'font-size': 12,
        });
    }

    for (const badge of cardEl.querySelectorAll('.fact-badge'))
    {
        const br = badge.getBoundingClientRect();
        const bx = br.x - base.x + EXPORT_PADDING;
        const by = br.y - base.y + EXPORT_PADDING;
        root.append(el('rect', {
            x: bx,
            y: by,
            width: br.width,
            height: br.height,
            rx: br.height / 2,
            fill: colors.surface2,
            stroke: colors.line,
            'stroke-width': 1,
        }));
        root.append(el('text', {
            x: bx + 7,
            y: by + br.height - 5,
            fill: colors.text2,
            'font-family': fonts.sans,
            'font-size': 11,
        }, badge.textContent.trim()));
    }
}

function arrowColor(element, colors, fallback)
{
    if (element.classList.contains('out'))
    {
        return colors.accent;
    }
    if (element.classList.contains('in'))
    {
        return colors.asset;
    }
    return fallback;
}

function drawArrows(root, schemaEl, base, colors, fonts)
{
    for (const overlay of schemaEl.querySelectorAll('.linked svg'))
    {
        const rect = overlay.getBoundingClientRect();
        const dx = rect.x - base.x + EXPORT_PADDING;
        const dy = rect.y - base.y + EXPORT_PADDING;
        const group = el('g', { transform: `translate(${dx}, ${dy})` });

        for (const pathEl of overlay.querySelectorAll('path'))
        {
            const stroke = arrowColor(pathEl, colors, colors.text3);
            const isHighlight = pathEl.classList.contains('out') || pathEl.classList.contains('in');
            group.append(el('path', {
                d: pathEl.getAttribute('d'),
                fill: 'none',
                stroke,
                'stroke-width': isHighlight ? 2 : 1.4,
                opacity: isHighlight ? 1 : 0.75,
                'stroke-linejoin': 'round',
                'marker-end': pathEl.getAttribute('marker-end'),
            }));
        }

        const isTintedFrame = Boolean(overlay.closest('.frame.tint'));
        const haloColor = isTintedFrame ? colors.codeTint : colors.surface;
        for (const textEl of overlay.querySelectorAll('text'))
        {
            const fill = arrowColor(textEl, colors, colors.text2);
            group.append(el('text', {
                x: textEl.getAttribute('x'),
                y: textEl.getAttribute('y'),
                'text-anchor': textEl.getAttribute('text-anchor'),
                fill,
                'font-family': fonts.sans,
                'font-size': 11,
                'font-weight': 600,
                'paint-order': 'stroke',
                stroke: haloColor,
                'stroke-width': 5,
                'stroke-linejoin': 'round',
            }, textEl.textContent));
        }
        root.append(group);
    }

    for (const stepArrow of schemaEl.querySelectorAll('.row.steps .down'))
    {
        const ar = stepArrow.getBoundingClientRect();
        root.append(el('text', {
            x: ar.x - base.x + EXPORT_PADDING + 21,
            y: ar.y - base.y + EXPORT_PADDING + 15,
            fill: colors.text3,
            'font-family': fonts.sans,
            'font-size': 15,
        }, '↓'));
    }
}

function drawEntryBlocks(root, schemaEl, base, colors, fonts)
{
    for (const entry of schemaEl.querySelectorAll('.entry'))
    {
        const rect = entry.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0)
        {
            continue;
        }
        const x = rect.x - base.x + EXPORT_PADDING;
        const y = rect.y - base.y + EXPORT_PADDING;
        root.append(el('rect', {
            x,
            y,
            width: rect.width,
            height: rect.height,
            rx: 8,
            fill: colors.surface2,
        }));

        const lines = wrapText(entry.textContent, rect.width - 24, 13, 3);
        appendTextLines(root, lines, x + 12, y + 20, 18, {
            fill: colors.text,
            'font-family': fonts.sans,
            'font-size': 13,
        });
    }
}

function drawCodeBlocks(root, schemaEl, base, colors, fonts)
{
    for (const block of schemaEl.querySelectorAll('.code'))
    {
        const rect = block.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0)
        {
            continue;
        }
        const x = rect.x - base.x + EXPORT_PADDING;
        const y = rect.y - base.y + EXPORT_PADDING;
        root.append(el('rect', {
            x,
            y,
            width: rect.width,
            height: rect.height,
            rx: 8,
            fill: colors.surface2,
        }));

        for (const line of block.querySelectorAll('.code-line'))
        {
            const lr = line.getBoundingClientRect();
            const ly = lr.y - base.y + EXPORT_PADDING;
            if (line.classList.contains('hit'))
            {
                root.append(el('rect', {
                    x,
                    y: ly,
                    width: rect.width,
                    height: lr.height,
                    fill: colors.codeTint,
                }));
            }

            const lineNumber = line.querySelector('.ln')?.textContent?.trim() || '';
            const codeText = line.querySelector('pre')?.textContent || '';
            const noteText = line.querySelector('.note')?.textContent?.trim() || '';
            const combined = noteText ? `${codeText}   // ${noteText}` : codeText;
            root.append(el('text', {
                x: x + 12,
                y: ly + 15,
                fill: colors.text3,
                'font-family': fonts.mono,
                'font-size': 12,
            }, lineNumber));
            root.append(el('text', {
                x: x + 64,
                y: ly + 15,
                fill: colors.text,
                'font-family': fonts.mono,
                'font-size': 12,
                'xml:space': 'preserve',
            }, combined));
        }
    }
}

function drawSignals(root, schemaEl, base, colors, fonts)
{
    for (const signal of schemaEl.querySelectorAll('.signal'))
    {
        const rect = signal.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0)
        {
            continue;
        }
        const x = rect.x - base.x + EXPORT_PADDING;
        const y = rect.y - base.y + EXPORT_PADDING;
        root.append(el('rect', {
            x,
            y,
            width: rect.width,
            height: rect.height,
            rx: rect.height / 2,
            fill: colors.codeTint,
            stroke: colors.code,
            'stroke-width': 1,
        }));
        root.append(el('text', {
            x: x + rect.width / 2,
            y: y + rect.height / 2 + 5,
            'text-anchor': 'middle',
            fill: colors.code,
            'font-family': fonts.mono,
            'font-size': 14,
            'font-weight': 600,
        }, signal.textContent.trim()));
    }
}

function sequenceStripeColor(stripe, colors)
{
    if (stripe.classList.contains('focal'))
    {
        return colors.focal;
    }
    if (stripe.classList.contains('kind-asset'))
    {
        return colors.asset;
    }
    if (stripe.classList.contains('kind-package'))
    {
        return colors.lineStrong;
    }
    return colors.code;
}

function drawSequences(root, schemaEl, base, colors, fonts)
{
    for (const seqSvg of schemaEl.querySelectorAll('.sequence-svg'))
    {
        const rect = seqSvg.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0)
        {
            continue;
        }
        const dx = rect.x - base.x + EXPORT_PADDING;
        const dy = rect.y - base.y + EXPORT_PADDING;
        const vbWidth = seqSvg.viewBox?.baseVal?.width || rect.width;
        const vbHeight = seqSvg.viewBox?.baseVal?.height || rect.height;
        const scaleX = vbWidth > 0 ? rect.width / vbWidth : 1;
        const scaleY = vbHeight > 0 ? rect.height / vbHeight : 1;
        const transform = Math.abs(scaleX - 1) > 0.01 || Math.abs(scaleY - 1) > 0.01
            ? `translate(${dx}, ${dy}) scale(${scaleX}, ${scaleY})`
            : `translate(${dx}, ${dy})`;
        const group = el('g', { transform });

        for (const lineEl of seqSvg.querySelectorAll('.sequence-lifeline'))
        {
            group.append(el('line', {
                x1: lineEl.getAttribute('x1'),
                y1: lineEl.getAttribute('y1'),
                x2: lineEl.getAttribute('x2'),
                y2: lineEl.getAttribute('y2'),
                stroke: colors.lineStrong,
                'stroke-width': 1,
                'stroke-dasharray': '4 4',
            }));
        }

        for (const boxEl of seqSvg.querySelectorAll('.sequence-box'))
        {
            const isFocal = boxEl.classList.contains('focal');
            group.append(el('rect', {
                x: boxEl.getAttribute('x'),
                y: boxEl.getAttribute('y'),
                width: boxEl.getAttribute('width'),
                height: boxEl.getAttribute('height'),
                rx: boxEl.getAttribute('rx') || 8,
                fill: isFocal ? colors.focalTint : colors.surface,
                stroke: isFocal ? colors.focal : colors.lineStrong,
                'stroke-width': 1,
            }));
        }

        for (const stripeEl of seqSvg.querySelectorAll('.sequence-stripe'))
        {
            group.append(el('rect', {
                x: stripeEl.getAttribute('x'),
                y: stripeEl.getAttribute('y'),
                width: stripeEl.getAttribute('width'),
                height: stripeEl.getAttribute('height'),
                rx: stripeEl.getAttribute('rx') || 1.5,
                fill: sequenceStripeColor(stripeEl, colors),
            }));
        }

        for (const pathEl of seqSvg.querySelectorAll('.sequence-arrow'))
        {
            const isReply = pathEl.classList.contains('reply');
            group.append(el('path', {
                d: pathEl.getAttribute('d'),
                fill: 'none',
                stroke: isReply ? colors.text2 : colors.accent,
                'stroke-width': 1.5,
                'stroke-dasharray': isReply ? '5 4' : '',
                'marker-end': isReply ? 'url(#seq-reply)' : 'url(#seq-call)',
            }));
        }

        for (const badge of seqSvg.querySelectorAll('.sequence-badge'))
        {
            group.append(el('circle', {
                cx: badge.getAttribute('cx'),
                cy: badge.getAttribute('cy'),
                r: badge.getAttribute('r'),
                fill: colors.codeTint,
                stroke: colors.lineStrong,
                'stroke-width': 1,
            }));
        }

        for (const textEl of seqSvg.querySelectorAll('text'))
        {
            const isName = textEl.classList.contains('sequence-name');
            const isRole = textEl.classList.contains('sequence-role');
            const isBadge = textEl.classList.contains('sequence-badge-text');
            const isLoc = textEl.classList.contains('sequence-loc');
            const isReply = textEl.classList.contains('reply');

            let fill = colors.text;
            let fontFamily = fonts.sans;
            let fontSize = 12;
            let fontWeight = 500;
            if (isName)
            {
                fontFamily = fonts.mono;
                fontSize = 13;
                fontWeight = 600;
            }
            else if (isRole || isReply)
            {
                fill = colors.text2;
                fontSize = isRole ? 11 : 12;
                fontWeight = 400;
            }
            else if (isBadge)
            {
                fill = colors.code;
                fontSize = 11;
                fontWeight = 600;
            }
            else if (isLoc)
            {
                fill = colors.accent;
                fontFamily = fonts.mono;
                fontSize = 11;
            }

            const attrs = {
                x: textEl.getAttribute('x'),
                y: textEl.getAttribute('y'),
                'text-anchor': textEl.getAttribute('text-anchor'),
                fill,
                'font-family': fontFamily,
                'font-size': fontSize,
                'font-weight': fontWeight,
            };
            if (textEl.classList.contains('sequence-label'))
            {
                attrs['paint-order'] = 'stroke';
                attrs.stroke = colors.surface;
                attrs['stroke-width'] = 4;
                attrs['stroke-linejoin'] = 'round';
            }
            group.append(el('text', attrs, textEl.textContent));
        }
        root.append(group);
    }
}

/** Serializes the visible #schema element into a self-contained SVG string using active theme colors. */
export function buildDiagramSvg(schemaEl)
{
    const base = schemaEl.getBoundingClientRect();
    const width = Math.ceil(base.width + EXPORT_PADDING * 2);
    const height = Math.ceil(base.height + EXPORT_PADDING * 2);

    const colors = {
        page: cssVar('--page'),
        surface: cssVar('--surface'),
        surface2: cssVar('--surface-2'),
        text: cssVar('--text'),
        text2: cssVar('--text-2'),
        text3: cssVar('--text-3'),
        line: cssVar('--line'),
        lineStrong: cssVar('--line-strong'),
        accent: cssVar('--accent'),
        focal: cssVar('--focal'),
        focalTint: cssVar('--focal-tint'),
        code: cssVar('--code'),
        codeTint: cssVar('--code-tint'),
        asset: cssVar('--asset'),
    };
    const fonts = {
        sans: cssVar('--font') || 'system-ui, sans-serif',
        mono: cssVar('--mono') || 'monospace',
    };

    const root = el('svg', {
        xmlns: SVG_NS,
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
    });

    root.append(buildDefs(colors));
    root.append(el('rect', { x: 0, y: 0, width, height, fill: colors.page }));

    for (const frame of schemaEl.querySelectorAll('.frame'))
    {
        drawFrame(root, frame, base, colors, fonts);
    }
    drawEntryBlocks(root, schemaEl, base, colors, fonts);
    drawCodeBlocks(root, schemaEl, base, colors, fonts);
    drawSignals(root, schemaEl, base, colors, fonts);
    drawSequences(root, schemaEl, base, colors, fonts);
    for (const cardEl of schemaEl.querySelectorAll('.card'))
    {
        drawCard(root, cardEl, base, colors, fonts);
    }
    drawArrows(root, schemaEl, base, colors, fonts);

    const serializer = new globalThis.XMLSerializer();
    return {
        svg: `<?xml version="1.0" encoding="UTF-8"?>\n${serializer.serializeToString(root)}`,
        width,
        height,
    };
}

function downloadBlob(blob, filename)
{
    const url = globalThis.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => globalThis.URL.revokeObjectURL(url), 1000);
}

export function downloadSvg(schemaEl, stem)
{
    const { svg } = buildDiagramSvg(schemaEl);
    downloadBlob(new globalThis.Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${stem}.svg`);
}

export function downloadPng(schemaEl, stem)
{
    const { svg, width, height } = buildDiagramSvg(schemaEl);
    const svgBlob = new globalThis.Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = globalThis.URL.createObjectURL(svgBlob);
    const image = new globalThis.Image();

    image.onload = () =>
    {
        const canvas = document.createElement('canvas');
        canvas.width = width * PNG_SCALE;
        canvas.height = height * PNG_SCALE;
        const context = canvas.getContext('2d');
        context.scale(PNG_SCALE, PNG_SCALE);
        context.drawImage(image, 0, 0);
        globalThis.URL.revokeObjectURL(url);
        canvas.toBlob(png =>
        {
            if (png)
            {
                downloadBlob(png, `${stem}.png`);
            }
        }, 'image/png');
    };
    image.src = url;
}
