// Links out of the page: open a file in the editor, reveal it in a folder, copy a request for the agent.
import { create } from './dom.js';
import * as api from './api.js';
import { t } from './i18n.js';

const TOAST_MS = 2600;

// Files that open in the editor. Everything else (prefabs, scenes, textures) is shown in its folder.
const CODE_EXTENSIONS = new Set([
    'cs', 'js', 'mjs', 'ts', 'tsx', 'jsx', 'jslib', 'shader', 'hlsl', 'cginc', 'compute', 'glsl', 'uss', 'uxml',
    'json', 'asmdef', 'xml', 'cpp', 'h', 'c', 'mm', 'java', 'kt', 'swift', 'py', 'lua', 'md',
]);

let toastTimer;

function baseName(file)
{
    return file.split('/').pop();
}

function isCodeFile(file)
{
    const extension = file.split('.').pop().toLowerCase();
    return CODE_EXTENSIONS.has(extension);
}

/** A short message at the bottom of the page that goes away by itself. */
export function toast(message)
{
    const element = document.getElementById('toast');
    element.textContent = message;
    element.classList.add('on');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove('on'), TOAST_MS);
}

async function openFile(file, line, mode)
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
        isOpened = await api.open(file, line || 0, mode);
    }
    catch
    {
        // The server is not running: reported below like any other failure.
    }

    if (!isOpened)
    {
        toast(t('open.failed', file));
    }
}

function link(label, hint, onClick)
{
    function handleClick(event)
    {
        event.stopPropagation(); // the card under the link must not react to the click
        onClick();
    }

    return create('button', { class: 'link mono', title: hint, onclick: handleClick }, label);
}

/** "File.cs:12 ↗": opens the file in the editor at the line. */
export function fileLink(file, line, label)
{
    if (!file)
    {
        return null;
    }

    const defaultLabel = line ? `${baseName(file)}:${line}` : baseName(file);
    const text = `${label ?? defaultLabel} ↗`;
    return link(text, t('open.editor', file), () => openFile(file, line, 'editor'));
}

/** Shows the file in the file manager. */
export function revealLink(file, label = t('open.reveal'))
{
    if (!file)
    {
        return null;
    }
    return link(label, t('open.revealHint', file), () => openFile(file, 0, 'reveal'));
}

/** A link to a place in the project: code opens in the editor, any other file is shown in its folder. */
export function locLink(file, line, label)
{
    if (!file)
    {
        return null;
    }
    if (line || isCodeFile(file))
    {
        return fileLink(file, line, label);
    }
    return revealLink(file, label ?? baseName(file));
}

/** The same link in short form, ":12", for a place where the file is clear from the context. */
export function lineLink(file, line)
{
    return locLink(file, line, line ? `:${line}` : undefined);
}

/** The viewer does not start the agent: the button puts a ready request on the clipboard. */
export function copyCommand(command, label)
{
    async function copy(event)
    {
        event.stopPropagation();
        try
        {
            await navigator.clipboard.writeText(command);
            toast(t('copy.done'));
        }
        catch
        {
            toast(command); // no access to the clipboard: show the request so it can be copied by hand
        }
    }

    return create('button', { class: 'btn', title: t('copy.hint', command), onclick: copy }, label);
}
