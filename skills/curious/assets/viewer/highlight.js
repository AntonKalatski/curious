// Syntax colors for the "code" view, by the grammar of the file's language.
// The work is done by highlight.js (vendor/highlight.js, BSD-3-Clause), loaded from this folder.
// This module picks the language from the file extension and cuts the result into lines.
import { create } from './dom.js';
import { unityShader } from './shader-grammar.js';

const hljs = globalThis.hljs;
if (hljs)
{
    hljs.registerLanguage('unity-shader', unityShader);
}

// Everything that shows up as text in a Unity project: file extension -> highlight.js language.
const LANGUAGE_BY_EXTENSION = {
    cs: 'csharp', csx: 'csharp',
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', jslib: 'javascript', jspre: 'javascript',
    ts: 'typescript', tsx: 'typescript',
    json: 'json', asmdef: 'json', asmref: 'json', inputactions: 'json', shadergraph: 'json', shadersubgraph: 'json',
    yaml: 'yaml', yml: 'yaml', meta: 'yaml', prefab: 'yaml', unity: 'yaml', asset: 'yaml', mat: 'yaml', anim: 'yaml',
    controller: 'yaml', vfx: 'yaml',
    xml: 'xml', uxml: 'xml', html: 'xml', csproj: 'xml', props: 'xml', targets: 'xml', plist: 'xml',
    uss: 'css', css: 'css', tss: 'css',
    shader: 'unity-shader', hlsl: 'unity-shader', cginc: 'unity-shader', compute: 'unity-shader', glsl: 'unity-shader',
    glslinc: 'unity-shader', raytrace: 'unity-shader', vert: 'unity-shader', frag: 'unity-shader',
    cpp: 'cpp', cc: 'cpp', h: 'cpp', hpp: 'cpp', c: 'c', mm: 'objectivec', m: 'objectivec',
    java: 'java', kt: 'kotlin', swift: 'swift', gradle: 'kotlin',
    py: 'python', lua: 'lua', sh: 'bash', bat: 'plaintext', md: 'markdown', sql: 'sql', rs: 'rust', go: 'go',
};

// Languages where "a name before ( is a call" and "a capitalized name is a type" hold.
const C_LIKE = new Set([
    'csharp', 'cpp', 'c', 'java', 'kotlin', 'swift', 'javascript', 'typescript', 'unity-shader', 'go', 'rust',
]);

function canHighlight(language)
{
    if (!hljs || !language)
    {
        return false;
    }
    return Boolean(hljs.getLanguage(language));
}

/** The CSS class for a name by how it is used, or null for a plain name. */
function usageClass(name, nextChar)
{
    if (nextChar === '(')
    {
        return 'hljs-title function_'; // a call
    }
    if (/^[A-Z]/.test(name))
    {
        return 'hljs-type';
    }
    return null;
}

/**
 * Grammars color declarations but leave usages plain. In C-like code this adds what an editor shows:
 * a name before "(" is a call, a capitalized name is a type.
 * ponytail: by spelling, not by meaning. Ceiling: a capitalized property or constant is colored as a type.
 */
function enrich(text)
{
    const pieces = [];
    let done = 0; // how much of the text is already in pieces

    for (const match of text.matchAll(/[A-Za-z_]\w*/g))
    {
        const name = match[0];
        const end = match.index + name.length;
        const cssClass = usageClass(name, text[end]);
        if (!cssClass)
        {
            continue;
        }

        if (match.index > done)
        {
            pieces.push(text.slice(done, match.index));
        }
        pieces.push(create('span', { class: cssClass }, name));
        done = end;
    }

    pieces.push(text.slice(done));
    return pieces;
}

/** A piece of text as page content: colored by the grammar, or by usage, or plain. */
function coloredPieces(text, classes, isCLike)
{
    if (classes)
    {
        return [create('span', { class: classes }, text)];
    }
    return isCLike ? enrich(text) : [text];
}

/** Walks the highlighted fragment and puts its text, piece by piece, into the lines. */
function collect(node, classes, lines, isCLike)
{
    for (const child of node.childNodes)
    {
        if (child.nodeType !== Node.TEXT_NODE)
        {
            // A colored span: its text gets the span's classes on top of the outer ones.
            collect(child, `${classes} ${child.className}`.trim(), lines, isCLike);
            continue;
        }

        child.data.split('\n').forEach((part, index) =>
        {
            if (index > 0)
            {
                lines.push([]); // a line break in the text starts the next line
            }
            if (part !== '')
            {
                const currentLine = lines[lines.length - 1];
                currentLine.push(...coloredPieces(part, classes, isCLike));
            }
        });
    }
}

/**
 * Lines of code as lists of text and colored spans, one list per line.
 * The fragment is highlighted as a whole, so a comment or string that spans lines keeps its color.
 */
export function highlightLines(lines, file = '')
{
    const extension = file.split('.').pop().toLowerCase();
    const language = LANGUAGE_BY_EXTENSION[extension];
    if (!canHighlight(language))
    {
        return lines.map(line => [line]);
    }

    // highlight.js returns HTML in which the source text is already escaped; the browser parses it
    // into an inert <template>, and only its text and class names are copied out.
    const template = document.createElement('template');
    template.innerHTML = hljs.highlight(lines.join('\n'), { language, ignoreIllegals: true }).value;

    const result = [[]];
    collect(template.content, '', result, C_LIKE.has(language));
    return result;
}
