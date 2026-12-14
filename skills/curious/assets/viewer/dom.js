// Element creation. Text is always inserted as text, never as HTML:
// the content of node.json cannot smuggle in markup or a script.

/** Nothing to show: an optional piece that is absent. */
function isNothing(value)
{
    return value == null || value === false;
}

/**
 * create('div', { class: 'card', onclick: handler }, 'text', childElement, ...)
 *
 * attributes: "class" sets the CSS class, a key starting with "on" adds an event listener,
 * anything else becomes an attribute. An attribute with the value null or false is left out.
 * children: text, elements or lists of them. A null child is skipped, so an optional piece
 * is written as  condition ? create(...) : null.
 */
export function create(tag, attributes, ...children)
{
    const element = document.createElement(tag);

    for (const [key, value] of Object.entries(attributes || {}))
    {
        if (isNothing(value))
        {
            continue;
        }

        if (key === 'class')
        {
            element.className = value;
        }
        else if (key.startsWith('on'))
        {
            element.addEventListener(key.slice(2), value);
        }
        else
        {
            element.setAttribute(key, value === true ? '' : value);
        }
    }

    for (const child of children.flat(Infinity))
    {
        if (!isNothing(child))
        {
            element.append(child);
        }
    }
    return element;
}
