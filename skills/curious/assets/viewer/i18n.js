// The interface language of the page. The strings themselves are in lang/, one file per language.
// The interface follows the language the open map was written in ("language" in the map's root
// node.json), then .curious/config.json, then the browser.
// Node content is not translated here: the scan writes it in the language of the request.
import { supportedLanguage, translate } from './lang/index.mjs';

const browserLanguage = supportedLanguage(navigator.language) || 'en';
let current = browserLanguage;

/** A language without a translation leaves the interface in the browser's language. */
export function setLanguage(language)
{
    current = supportedLanguage(language) || browserLanguage;
    document.documentElement.lang = current;
}

/** The string for a key in the current language; {0}, {1} in it are replaced with the values. */
export function t(key, ...values)
{
    return translate(current, key, ...values);
}
