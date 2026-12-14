// Interface languages. One file per language, all with the same keys as en.mjs.
// Used by the viewer page and by the Markdown export, so the file extension is .mjs:
// Node treats it as a module wherever the skill is installed.
//
// To add a language: copy en.mjs to <code>.mjs, translate the values, and add it to both lists below.
// {0} and {1} in a string are replaced with values when the string is shown.
import en from './en.mjs';
import es from './es.mjs';
import ru from './ru.mjs';
import zh from './zh.mjs';
import ja from './ja.mjs';
import ko from './ko.mjs';
import de from './de.mjs';
import pt from './pt.mjs';

export const LANGUAGES = { en, es, ru, zh, ja, ko, de, pt };

/** "pt-BR" -> "pt". Returns null for a language that has no translation here. */
export function supportedLanguage(code)
{
    const short = String(code || '').slice(0, 2).toLowerCase();
    return Object.hasOwn(LANGUAGES, short) ? short : null;
}

/**
 * The string for a key in a language (a code that supportedLanguage returned).
 * A key missing from the language falls back to English, then to the key itself.
 */
export function translate(language, key, ...values)
{
    const template = LANGUAGES[language][key] ?? LANGUAGES.en[key] ?? key;
    return template.replace(/\{(\d)\}/g, (placeholder, number) => String(values[number] ?? placeholder));
}
