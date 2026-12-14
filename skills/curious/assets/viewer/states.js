// The "states" diagram: a card per state; under it, where it can go and on what occasion.
import { create } from './dom.js';
import { frameHead, frameClass } from './cards.js';
import { lineLink } from './open.js';

/** "→ Dead: health reached zero  :42" */
function transitionRow(transition)
{
    return create('div', { class: 'trans' },
        create('span', {}, `→ ${transition.to}: ${transition.on}`),
        lineLink(transition.path, transition.line));
}

function stateCard(state, transitions)
{
    const outgoing = transitions.filter(transition => transition.from === state.name);
    return create('div', { class: 'card kind-code' },
        create('div', { class: 'name' }, state.name),
        state.role ? create('div', { class: 'role' }, state.role) : null,
        outgoing.map(transitionRow));
}

export function states(node, nodePath, ctx)
{
    const transitions = Array.isArray(node.transitions) ? node.transitions.filter(item => item && item.from) : [];
    const validStates = Array.isArray(node.states) ? node.states.filter(item => item && item.name) : [];
    const cards = validStates.map(state => stateCard(state, transitions));

    return create('section', { class: frameClass(nodePath, ctx), 'data-node': nodePath },
        frameHead(node, nodePath, ctx),
        create('div', { class: 'row' }, cards));
}
