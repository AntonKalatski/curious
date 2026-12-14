// Quick search modal across every node in the project: Cmd+K on macOS, Ctrl+K on Windows/Linux, or "/".
import { create } from './dom.js';
import { isDrillable } from './cards.js';
import { t } from './i18n.js';

const MAX_RESULTS = 24;

function isMacPlatform()
{
    const platform = navigator.platform || navigator.userAgent || '';
    return /mac|iphone|ipad/i.test(platform);
}

/** Shows Cmd+K on macOS and Ctrl+K on Windows/Linux. */
export function shortcutLabel()
{
    return isMacPlatform() ? '⌘K' : 'Ctrl+K';
}

function isEditableTarget(target)
{
    if (!target || !target.tagName)
    {
        return false;
    }
    const tag = target.tagName.toUpperCase();
    const isField = tag === 'INPUT' || tag === 'TEXTAREA';
    return isField || tag === 'SELECT' || Boolean(target.isContentEditable);
}

function matchesQuery(node, query)
{
    if (!query)
    {
        return true;
    }
    const haystack = [node.name, node.title, node.role, node.path, node.p]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
    return query.split(/\s+/).every(word => haystack.includes(word));
}

function rankMatch(node, query)
{
    if (!query)
    {
        return 0;
    }
    const name = (node.name || '').toLowerCase();
    if (name === query)
    {
        return 3;
    }
    if (name.startsWith(query))
    {
        return 2;
    }
    return name.includes(query) ? 1 : 0;
}

class SearchModal
{
    constructor(ctx)
    {
        this.ctx = ctx;
        this.backdrop = null;
        this.input = null;
        this.list = null;
        this.onlyStale = false;
        this.results = [];
        this.activeIndex = 0;
    }

    isOpen()
    {
        return Boolean(this.backdrop && this.backdrop.isConnected);
    }

    close()
    {
        if (this.backdrop)
        {
            this.backdrop.remove();
            this.backdrop = null;
        }
    }

    toggle()
    {
        if (this.isOpen())
        {
            this.close();
        }
        else
        {
            this.open();
        }
    }

    choose(node)
    {
        this.close();
        if (isDrillable(node))
        {
            this.ctx.drill(node.p);
        }
        else
        {
            this.ctx.jump(node.p);
        }
    }

    renderResults()
    {
        const query = (this.input?.value || '').trim().toLowerCase();
        const candidates = this.ctx.all().filter(node =>
        {
            if (node.ref)
            {
                return false;
            }
            if (this.onlyStale && !this.ctx.stale.has(node.p))
            {
                return false;
            }
            return matchesQuery(node, query);
        });

        candidates.sort((first, second) => rankMatch(second, query) - rankMatch(first, query));
        this.results = candidates.slice(0, MAX_RESULTS);
        this.activeIndex = Math.min(this.activeIndex, Math.max(0, this.results.length - 1));

        if (this.results.length === 0)
        {
            this.list.replaceChildren(create('div', { class: 'search-empty' }, t('search.empty')));
            return;
        }

        const rows = this.results.map((node, index) =>
        {
            const isStale = this.ctx.stale.has(node.p);
            const classes = index === this.activeIndex ? 'search-item active' : 'search-item';
            const staleTag = isStale ? create('span', { class: 'stale' }, t('card.stale')) : null;
            const item = create('button', {
                class: classes,
                type: 'button',
                onclick: () => this.choose(node),
                onmouseenter: () => this.setActive(index),
            },
            create('div', { class: 'search-item-head' },
                create('span', { class: 'name' }, node.name),
                staleTag,
                create('span', { class: 'search-path' }, node.p)),
            node.role ? create('div', { class: 'search-role' }, node.role) : null);
            return item;
        });
        this.list.replaceChildren(...rows);
    }

    setActive(index)
    {
        this.activeIndex = index;
        const children = Array.from(this.list.children);
        children.forEach((child, childIndex) =>
        {
            child.classList.toggle('active', childIndex === this.activeIndex);
        });
    }

    onKeyDown(event)
    {
        if (event.key === 'Escape')
        {
            event.preventDefault();
            this.close();
            return;
        }
        if (event.key === 'ArrowDown' && this.results.length > 0)
        {
            event.preventDefault();
            this.setActive((this.activeIndex + 1) % this.results.length);
            this.list.children[this.activeIndex]?.scrollIntoView({ block: 'nearest' });
            return;
        }
        if (event.key === 'ArrowUp' && this.results.length > 0)
        {
            event.preventDefault();
            this.setActive((this.activeIndex - 1 + this.results.length) % this.results.length);
            this.list.children[this.activeIndex]?.scrollIntoView({ block: 'nearest' });
            return;
        }
        if (event.key === 'Enter' && this.results[this.activeIndex])
        {
            event.preventDefault();
            this.choose(this.results[this.activeIndex]);
        }
    }

    open()
    {
        this.close();
        this.onlyStale = false;
        this.activeIndex = 0;

        this.input = create('input', {
            class: 'search-input',
            type: 'search',
            placeholder: t('search.placeholder'),
            oninput: () =>
            {
                this.activeIndex = 0;
                this.renderResults();
            },
            onkeydown: event => this.onKeyDown(event),
        });

        const staleCount = this.ctx.stale.size;
        let staleToggle = null;
        if (staleCount > 0)
        {
            staleToggle = create('button', {
                class: 'nav-btn',
                type: 'button',
                onclick: () =>
                {
                    this.onlyStale = !this.onlyStale;
                    staleToggle.classList.toggle('on', this.onlyStale);
                    this.activeIndex = 0;
                    this.renderResults();
                    this.input.focus();
                },
            }, `${t('card.stale')} (${staleCount})`);
        }

        this.list = create('div', { class: 'search-list' });
        const dialog = create('div', {
            class: 'search-dialog',
            onclick: event => event.stopPropagation(),
        },
        create('div', { class: 'search-bar' }, this.input, staleToggle),
        this.list);

        this.backdrop = create('div', {
            class: 'search-backdrop',
            onclick: () => this.close(),
        }, dialog);

        document.body.append(this.backdrop);
        this.renderResults();
        this.input.focus();
    }
}

let activeModal = null;

function ensureModal(ctx)
{
    if (!activeModal || activeModal.ctx !== ctx)
    {
        activeModal = new SearchModal(ctx);
    }
    return activeModal;
}

export function searchButton(ctx)
{
    return create('button', {
        class: 'nav-btn search-trigger',
        type: 'button',
        title: `${t('search.button')} (${shortcutLabel()})`,
        onclick: () => ensureModal(ctx).open(),
    }, t('search.button'), create('kbd', { class: 'kbd' }, shortcutLabel()));
}

/** Registers Cmd+K (macOS), Ctrl+K (Windows/Linux), and "/" once for the page. */
export function installSearchShortcut(ctx)
{
    window.addEventListener('keydown', event =>
    {
        const isModifier = event.metaKey || event.ctrlKey;
        const isK = event.key.toLowerCase() === 'k';
        if (isModifier && isK)
        {
            event.preventDefault();
            ensureModal(ctx).toggle();
            return;
        }

        const isSlash = event.key === '/' && !isModifier;
        if (isSlash && !isEditableTarget(event.target))
        {
            event.preventDefault();
            ensureModal(ctx).open();
        }
    });
}
