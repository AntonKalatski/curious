// Color themes: the list, the switch in the header, and remembering the choice.
// The colors themselves are in styles.css, one block per theme.
import { create } from './dom.js';
import { t } from './i18n.js';

const THEMES = ['amethyst', 'graphite', 'indigo', 'dusk', 'paper'];
const STORAGE_KEY = 'curious.theme';

function readSavedTheme()
{
    try
    {
        return localStorage.getItem(STORAGE_KEY);
    }
    catch
    {
        return null;
    }
}

function saveTheme(theme)
{
    try
    {
        localStorage.setItem(STORAGE_KEY, theme);
    }
    catch
    {
        // Storage unavailable (e.g. strict file:// origin): keep for this session only.
    }
}

/** Applies the given theme, or keeps the active/saved one, and returns its name. */
export function applyTheme(theme = document.documentElement.dataset.theme || readSavedTheme())
{
    if (!THEMES.includes(theme))
    {
        theme = THEMES[0];
    }

    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
    return theme;
}

/** The drop-down list in the header. */
export function themeSwitch()
{
    const current = applyTheme();
    const options = THEMES.map(name =>
    {
        return create('option', { value: name, selected: name === current }, t(`theme.${name}`));
    });
    return create('select', { class: 'theme', onchange: event => applyTheme(event.target.value) }, options);
}
