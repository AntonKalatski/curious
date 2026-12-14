// The "events" diagram: the signal in the middle, publishers on the left, listeners on the right.
import { create } from './dom.js';
import { frameHead, frameClass, numberBadge } from './cards.js';
import { locLink } from './open.js';
import { t } from './i18n.js';

/** One publisher or listener. The number is shown only when the call order is defined. */
function party(item, number)
{
    return create('div', { class: 'card kind-code' },
        create('div', {}, numberBadge(number), create('span', { class: 'name' }, item.name)),
        item.role ? create('div', { class: 'role' }, item.role) : null,
        create('div', { class: 'foot' }, locLink(item.path, item.line)));
}

function arrow()
{
    return create('span', { class: 'chev' }, '→');
}

export function events(node, nodePath, ctx)
{
    const { signal, publishers = [], listeners = [] } = node.events;
    const isOrdered = Boolean(node.events.ordered);

    const publisherCards = publishers.map(item => party(item, null));
    const listenerCards = listeners.map((item, index) => party(item, isOrdered ? index + 1 : null));

    // Three columns: a row of titles, then the cards with the signal between them.
    return create('section', { class: frameClass(nodePath, ctx), 'data-node': nodePath },
        frameHead(node, nodePath, ctx),
        create('div', { class: 'cols' },
            create('div', { class: 'col-title' }, t('events.publishes')),
            create('div', {}),
            create('div', { class: 'col-title' }, t(isOrdered ? 'events.listensOrdered' : 'events.listens')),
            create('div', { class: 'col' }, publisherCards),
            create('div', { class: 'signal-wrap' }, arrow(), create('div', { class: 'signal' }, signal), arrow()),
            create('div', { class: 'col' }, listenerCards)));
}
