// The "in order" diagram: whoever drives the process is the frame; the steps go top to bottom inside it.
// The "diagram / code" switch shows the same steps as lines of the method.
import { create } from './dom.js';
import * as api from './api.js';
import { card, frameHead, frameClass, numberBadge } from './cards.js';
import { fileLink, lineLink } from './open.js';
import { t } from './i18n.js';
import { highlightLines } from './highlight.js';

const shownAsCode = new Set(); // paths of the nodes where the "code" view is selected

/** The steps as cards, top to bottom, with an arrow between them. Every step links to its own line. */
function schemeBody(node, nodePath, ctx)
{
    const items = [];
    node.steps.forEach((step, index) =>
    {
        if (index > 0)
        {
            items.push(create('div', { class: 'down' }, '↓'));
        }

        const childPath = step.child ? `${nodePath}/${step.child}` : null;
        items.push(card(childPath, ctx, {
            num: index + 1,
            text: step.text,
            by: step.by,
            link: step.line ? fileLink(step.path || node.path, step.line) : null,
        }));
    });
    return create('div', { class: 'row steps' }, items);
}

/** Steps that point into the node's own file, numbered as in the diagram. */
function ownSteps(node)
{
    const steps = [];
    node.steps.forEach((step, index) =>
    {
        const isInOwnFile = !step.path || step.path === node.path;
        if (step.line && isInOwnFile)
        {
            steps.push({ line: step.line, number: index + 1, text: step.text });
        }
    });
    return steps;
}

/** Drops the indent all lines share: the method starts at the left edge. */
function withoutCommonIndent(lines)
{
    const indents = lines
        .filter(line => line.trim() !== '')
        .map(line => line.match(/^\s*/)[0].length);
    const common = Math.min(...indents);
    return lines.map(line => line.slice(common));
}

/** One line of code: its number as a link, the step number if a step points here, the code, the step's text. */
function codeRow(file, line, pieces, step)
{
    return create('div', { class: step ? 'code-line hit' : 'code-line' },
        create('span', { class: 'ln' }, fileLink(file, line, String(line))),
        create('span', {}, step ? numberBadge(step.number) : null),
        create('pre', {}, pieces.length > 0 ? pieces : ' '),
        create('span', { class: 'note' }, step ? step.text : ''));
}

/** Loads the full requested range across server page boundaries without silently truncating. */
async function loadSourceRange(file, from, to)
{
    const collected = [];
    let cursor = from;
    let firstFrom = from;

    while (cursor <= to)
    {
        const page = await api.source(file, cursor, to);
        if (collected.length === 0)
        {
            firstFrom = page.from;
        }
        collected.push(...page.lines);
        if (!page.hasMore || !page.nextFrom)
        {
            break;
        }
        cursor = page.nextFrom;
    }
    return { from: firstFrom, lines: collected };
}

/** The same steps as lines of the file, from the first step's line to the last one's. */
async function codeBody(node)
{
    const steps = ownSteps(node);
    const stepLines = steps.map(step => step.line);
    const hasExplicitRange = Array.isArray(node.codeRange) && node.codeRange.length === 2;
    if (!hasExplicitRange && stepLines.length === 0)
    {
        throw new Error('No steps in this file to display as code.');
    }
    const [from, to] = hasExplicitRange ? node.codeRange : [Math.min(...stepLines), Math.max(...stepLines)];

    const source = await loadSourceRange(node.path, from, to);
    const colored = highlightLines(withoutCommonIndent(source.lines), node.path);

    const rows = colored.map((pieces, index) =>
    {
        const line = source.from + index;
        const step = steps.find(candidate => candidate.line === line);
        return codeRow(node.path, line, pieces, step);
    });
    return create('div', { class: 'code' }, rows);
}

async function codeOrError(node)
{
    try
    {
        return await codeBody(node);
    }
    catch (problem)
    {
        return create('div', { class: 'muted' }, problem.message);
    }
}

/** Where control comes from: who calls this scenario, and when. */
function entryRow(node)
{
    const callers = node.calledBy || [];
    if (callers.length === 0)
    {
        return null;
    }

    const items = callers.map(caller =>
    {
        return create('span', {},
            create('span', { class: 'who' }, caller.name),
            caller.role ? ` — ${caller.role}` : '',
            lineLink(caller.path, caller.line));
    });
    return create('div', { class: 'entry' }, create('span', { class: 'muted' }, t('flow.entry')), items);
}

export function flow(node, nodePath, ctx)
{
    const hasLocalCode = Array.isArray(node.codeRange) || ownSteps(node).length > 0;
    const canShowCode = Boolean(node.path) && hasLocalCode;
    const body = create('div', {});
    const schemeButton = create('button', { onclick: event => choose(event, false) }, t('flow.scheme'));
    const codeButton = create('button', { onclick: event => choose(event, true) }, t('flow.code'));

    function choose(event, asCode)
    {
        event.stopPropagation(); // the frame under the button must not react to the click
        if (asCode)
        {
            shownAsCode.add(nodePath);
        }
        else
        {
            shownAsCode.delete(nodePath);
        }
        draw();
    }

    async function draw()
    {
        const isCode = canShowCode && shownAsCode.has(nodePath);
        schemeButton.classList.toggle('on', !isCode);
        codeButton.classList.toggle('on', isCode);

        const content = isCode ? await codeOrError(node) : schemeBody(node, nodePath, ctx);
        body.replaceChildren(content);
    }

    draw();

    const viewSwitch = canShowCode ? create('span', { class: 'seg' }, schemeButton, codeButton) : null;
    return create('section', { class: frameClass(nodePath, ctx), 'data-node': nodePath },
        frameHead(node, nodePath, ctx, viewSwitch),
        entryRow(node),
        body);
}
