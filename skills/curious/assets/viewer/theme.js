// Color themes: the list, the switch in the header, and remembering the choice.
// The colors themselves are in styles.css, one block per theme.
import { create } from './dom.js';
import { t } from './i18n.js';

const THEMES = ['amethyst', 'graphite', 'indigo', 'dusk'];
const STORAGE_KEY = 'curious.theme';

/** Applies the given theme, or the saved one, and returns its name. An unknown name gives the first theme. */
export function applyTheme(theme = localStorage.getItem(STORAGE_KEY))
{
    if (!THEMES.includes(theme))
    {
        theme = THEMES[0];
    }

    document.documentElement.dataset.theme = theme;
    localStorage.setItem(STORAGE_KEY, theme);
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
