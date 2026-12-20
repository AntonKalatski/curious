// The header: a "back" button, breadcrumbs (project › map › node › node), view/export controls and the theme switch.
import { create } from './dom.js';
import * as api from './api.js';
import { t } from './i18n.js';
import { themeSwitch } from './theme.js';
import { downloadSvg, downloadPng } from './export-image.js';
import { toast } from './open.js';
import { searchButton } from './search.js';

const WIDE_STORAGE_KEY = 'curious-wide';

/** Applies the saved wide/focus mode preference at startup. */
export function applyWideMode()
{
    try
    {
        const isWide = localStorage.getItem(WIDE_STORAGE_KEY) === '1';
        document.body.classList.toggle('wide-view', isWide);
    }
    catch
    {
        // Storage unavailable: keep default split layout.
    }
}

function toggleWideMode(button)
{
    const isWide = document.body.classList.toggle('wide-view');
    button.classList.toggle('on', isWide);
    button.textContent = isWide ? t('nav.panel') : t('nav.wide');
    try
    {
        localStorage.setItem(WIDE_STORAGE_KEY, isWide ? '1' : '0');
    }
    catch
    {
        // Storage unavailable: apply for this session only.
    }
}

function fileStem(project, nodePath)
{
    const raw = nodePath ? `${project}-${nodePath}` : project;
    return raw.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'curious-diagram';
}

async function downloadHtml(project, nodePath)
{
    const mapName = nodePath.split('/')[0];
    const theme = document.documentElement.dataset.theme || '';
    const params = new globalThis.URLSearchParams({ map: mapName, node: nodePath });
    if (theme)
    {
        params.set('theme', theme);
    }

    try
    {
        const response = await fetch(`/api/export-html?${params.toString()}`);
        if (!response.ok)
        {
            toast(t('open.failed', `${mapName}.html`));
            return;
        }
        const html = await response.text();
        const blob = new globalThis.Blob([html], { type: 'text/html;charset=utf-8' });
        const url = globalThis.URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `${fileStem(project, mapName)}.html`;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => globalThis.URL.revokeObjectURL(url), 1000);
    }
    catch
    {
        toast(t('open.failed', `${mapName}.html`));
    }
}

function headerActions(project, nodePath, ctx)
{
    const isDiagramPage = Boolean(nodePath);
    const controls = [searchButton(ctx)];

    if (isDiagramPage)
    {
        const isWide = document.body.classList.contains('wide-view');
        const wideButton = create('button', {
            class: isWide ? 'nav-btn on' : 'nav-btn',
            onclick: () => toggleWideMode(wideButton),
        }, isWide ? t('nav.panel') : t('nav.wide'));

        const svgButton = create('button', {
            class: 'nav-btn',
            title: t('nav.exportSvg'),
            onclick: () => downloadSvg(document.getElementById('schema'), fileStem(project, nodePath)),
        }, 'SVG');

        const pngButton = create('button', {
            class: 'nav-btn',
            title: t('nav.exportPng'),
            onclick: () => downloadPng(document.getElementById('schema'), fileStem(project, nodePath)),
        }, 'PNG');

        controls.push(wideButton, svgButton, pngButton);

        if (!api.isStatic())
        {
            const htmlButton = create('button', {
                class: 'nav-btn',
                title: t('nav.exportHtml'),
                onclick: () => downloadHtml(project, nodePath),
            }, 'HTML');
            controls.push(htmlButton);
        }
    }

    controls.push(themeSwitch());
    return create('div', { class: 'nav-actions' }, controls);
}

/** The page address of a node: its path after "#". */
function address(nodePath)
{
    return `#${encodeURIComponent(nodePath)}`;
}

export function crumbs(project, nodePath, ctx)
{
    const ids = nodePath ? nodePath.split('/') : [];
    const items = [];

    if (ids.length === 0)
    {
        items.push(create('span', { class: 'here' }, project));
    }
    else
    {
        // "Back" goes one level up the map, not through the browser history: it always lands on the parent.
        const parent = ids.slice(0, -1).join('/');
        items.push(create('a', { class: 'btn back', href: address(parent) }, t('nav.back')));
        items.push(create('a', { href: '#' }, project));
    }

    ids.forEach((id, index) =>
    {
        const crumbPath = ids.slice(0, index + 1).join('/');
        const entry = ctx.entry(crumbPath);
        const label = entry?.title || entry?.name || id;
        const isLast = index === ids.length - 1;

        items.push(create('span', { class: 'sep' }, '›'));
        if (isLast)
        {
            items.push(create('span', { class: 'here' }, label));
        }
        else
        {
            items.push(create('a', { href: address(crumbPath) }, label));
        }
    });

    items.push(headerActions(project, nodePath, ctx));
    return items;
}
