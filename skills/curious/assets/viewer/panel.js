// Breakdown of the selected node, shown beside the diagrams.
// It shows the sections present in the node's data and remembers which ones the reader folded.
import { create } from './dom.js';
import { locLink, lineLink, revealLink, copyCommand } from './open.js';
import { t } from './i18n.js';
import { isPlaceholder, deeperCommand } from './cards.js';

const OPEN_BY_DEFAULT = new Set(['calledBy', 'context', 'steps', 'messages', 'group']);
const SMALL_TEXT = 'font-size:var(--size-xs)';
const LAST_LEVEL = 3;

function isEmpty(content)
{
    if (Array.isArray(content))
    {
        return content.length === 0;
    }
    return !content;
}

function readStored(key)
{
    try
    {
        return localStorage.getItem(key);
    }
    catch
    {
        return null;
    }
}

function writeStored(key, value)
{
    try
    {
        localStorage.setItem(key, value);
    }
    catch
    {
        // Storage unavailable: keep fold state for this session only.
    }
}

/** A foldable section. Returns null when there is nothing to show. */
function section(key, content)
{
    if (isEmpty(content))
    {
        return null;
    }

    const storageKey = `curious.section.${key}`;
    const saved = readStored(storageKey);
    const isOpen = saved === null ? OPEN_BY_DEFAULT.has(key) : saved === '1';

    const details = create('details', { open: isOpen },
        create('summary', {}, t(`panel.${key}`)),
        create('div', {}, content));
    details.addEventListener('toggle', () => writeStored(storageKey, details.open ? '1' : '0'));
    return details;
}

/** "Name — role  :line" */
function namedItem(name, role, link)
{
    return create('div', { class: 'item' },
        create('span', { class: 'mono' }, name),
        role ? ` — ${role}` : '',
        link);
}

function stepRow(step, index, node)
{
    const performer = step.by ? create('span', { class: 'mono muted' }, `${step.by}: `) : null;
    return create('div', { class: 'step' },
        create('span', {}, `${index + 1}. `, performer, step.text),
        lineLink(step.path || node.path, step.line));
}

function messageRow(message, index, participantNames, node)
{
    const fromName = participantNames.get(message.from) || message.from;
    const toName = participantNames.get(message.to) || message.to;
    const arrow = message.reply ? '⇢' : '→';
    return create('div', { class: 'step' },
        create('span', {}, `${index + 1}. `, create('span', { class: 'mono muted' }, `${fromName} ${arrow} ${toName}: `), message.text),
        lineLink(message.path || node.path, message.line));
}

/** The step's line of code, then the same line with real values. */
function exampleBox(step, index)
{
    if (!step.example)
    {
        return null;
    }

    return create('div', { class: 'example' },
        create('div', { class: 'with' }, t('panel.step', index + 1)),
        step.code ? create('div', {}, step.code) : null,
        create('div', { class: 'with' }, step.example));
}

/** Every member of a group as a button that copies the request to explain it. */
function groupMembers(group)
{
    if (!group?.all)
    {
        return null;
    }

    const chips = group.all.map(name => copyCommand(`/curious ${name}`, name));
    return [
        create('div', { class: 'muted', style: SMALL_TEXT }, t('panel.groupHint')),
        create('div', { class: 'chips' }, chips),
    ];
}

function panelHead(node)
{
    return create('div', { class: 'panel-head' },
        create('h2', {}, node.title || node.name),
        locLink(node.path, node.line),
        create('span', { class: 'spacer' }, revealLink(node.path)));
}

/** For a node that is only named: what that means, and the button that asks the agent for more. */
function placeholderNote(entry)
{
    return create('div', { class: 'callout' },
        create('span', {}, t('panel.todo')),
        copyCommand(deeperCommand(entry), t('card.scan')));
}

/** The bottom line: the level of the breakdown and the buttons that copy a request for the next step. */
function panelActions(node, entry, isNodePlaceholder)
{
    const nextSteps = (node.digDeeper || []).map(topic =>
    {
        return copyCommand(`/curious ${t('cmd.deeper')}: ${topic}`, topic);
    });

    const canGoDeeper = node.level < LAST_LEVEL && !isNodePlaceholder;
    if (canGoDeeper)
    {
        nextSteps.push(copyCommand(deeperCommand(entry), t('panel.deeper')));
    }

    const levelName = node.level ? t(`level.${node.level}`) : '—';
    return create('div', { class: 'actions' },
        create('span', { class: 'muted', style: SMALL_TEXT }, `${t('panel.level')}: ${levelName}`),
        nextSteps.length > 0 ? create('span', { class: 'muted', style: SMALL_TEXT }, `· ${t('panel.dig')}`) : null,
        nextSteps);
}

export function panel(node, nodePath, ctx)
{
    const entry = ctx.entry(nodePath) || node;
    const isNodePlaceholder = isPlaceholder(ctx.entry(nodePath));
    const steps = node.steps || [];

    const facts = node.facts?.length > 0 ? create('p', { class: 'pattern' }, node.facts.join(' · ')) : null;
    const pattern = node.pattern ? create('p', { class: 'pattern' }, `${t('panel.pattern')}: ${node.pattern}`) : null;

    const callers = (node.calledBy || []).map(caller =>
    {
        return namedItem(caller.name, caller.role, lineLink(caller.path, caller.line));
    });
    const participantList = Array.isArray(node.participants) ? node.participants : [];
    const participantNames = new Map(participantList.map(item => [item.id, item.name]));
    const participants = participantList.map(item => namedItem(item.name, item.role));
    const messages = (node.messages || []).map((message, index) => messageRow(message, index, participantNames, node));
    const examples = steps.map(exampleBox).filter(box => box !== null);
    const data = (node.data || []).map(item => namedItem(`${item.name}: ${item.type}`, item.why));
    const breaks = (node.breaksIf || []).map(text => create('div', { class: 'item' }, text));
    const assets = (node.assets || []).map(asset =>
    {
        return namedItem(asset.path, asset.role, revealLink(asset.path, t('open.show')));
    });
    const notes = (node.notes || []).map(note => namedItem(note.name, note.role));

    return [
        panelHead(node),
        create('p', { class: 'summary' }, node.summary),
        isNodePlaceholder ? placeholderNote(entry) : null,
        facts,
        pattern,

        section('calledBy', callers),
        section('context', node.context),
        section('participants', participants),
        section('messages', messages),
        section('steps', steps.map((step, index) => stepRow(step, index, node))),
        section('examples', examples),
        section('data', data),
        section('group', groupMembers(node.group)),
        section('why', node.why),
        section('breaksIf', breaks),
        section('assets', assets),
        section('notes', notes),

        panelActions(node, entry, isNodePlaceholder),
    ];
}
