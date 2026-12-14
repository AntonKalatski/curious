// English. The reference list of keys: every other language file translates these.
export default {
    // Captions over the diagrams
    'view.flow': 'In order: time goes top to bottom',
    'view.parts': 'What it is made of: what sits inside',
    'view.events': 'Events: who publishes the signal and who listens',
    'view.states': 'States: from which to which, and on what occasion',
    'view.links': 'An arrow means "uses". The strongest links are shown; point at a card to see all of its own',
    'overview.note': 'This is an overview: the parts are named, not explained, so the scan stayed cheap. To see inside a part, press "Want to know more?" on its card and paste the copied request into your agent. This page updates by itself when the agent is done.',

    // Legend under the diagrams
    'legend.code': 'project code',
    'legend.asset': 'asset',
    'legend.package': 'package, not expanded',
    'legend.todo': 'not explained yet',
    'legend.uses': 'uses',
    'legend.usedBy': 'used by',
    'search.button': 'Search',
    'search.placeholder': 'Search nodes by name, role, or file path…',
    'search.empty': 'No matching nodes',

    // Header
    'nav.back': '← back',
    'nav.wide': '⤢ wide diagram',
    'nav.panel': '⤡ show panel',
    'nav.exportSvg': 'Export diagram as SVG',
    'nav.exportPng': 'Export diagram as PNG',
    'theme.amethyst': 'Theme: Amethyst',
    'theme.graphite': 'Theme: Graphite',
    'theme.indigo': 'Theme: Indigo',
    'theme.dusk': 'Theme: Dusk',

    // Diagrams
    'flow.scheme': 'diagram',
    'flow.code': 'code',
    'flow.entry': 'Called by:',
    'events.publishes': 'Publishes',
    'events.listens': 'Listens',
    'events.listensOrdered': 'Listens, in order',

    // Cards
    'card.scan': 'Want to know more?',
    'card.open': 'open ›',
    'card.expand': 'expand package',
    'card.stale': 'code changed',
    'card.staleHint': 'The file changed after the scan',
    'card.more': '… {0} more',

    // Links and copied requests
    'open.editor': 'Open in editor: {0}',
    'open.reveal': 'show in folder',
    'open.revealHint': 'Show in folder: {0}',
    'open.show': 'show',
    'open.failed': 'Could not open {0}',
    'copy.hint': 'Copy: {0}',
    'copy.done': 'Copied. Paste it into your agent',
    'cmd.deeper': 'deeper',

    // Breakdown of the selected node
    'panel.todo': 'This part is only named in the overview. To see inside, copy the request and paste it into your agent.',
    'panel.calledBy': 'Who calls it',
    'panel.pattern': 'Known as',
    'panel.context': 'Context',
    'panel.steps': 'Step by step',
    'panel.examples': 'On a live example',
    'panel.step': 'Step {0}',
    'panel.data': 'Data',
    'panel.group': 'Everything in this group',
    'panel.groupHint': 'Press a name to copy the request that explains it.',
    'panel.why': 'Why it is built this way',
    'panel.breaksIf': 'What breaks if',
    'panel.assets': 'Assets',
    'panel.notes': 'For your notes',
    'panel.level': 'Level',
    'panel.dig': 'where to dig:',
    'panel.deeper': 'Want to know more?',
    'level.1': 'overview',
    'level.2': 'system',
    'level.3': 'under the hood',

    // Home page
    'home.maps': 'Maps: what is already explained in this project',
    'home.other': 'Other maps',
    'home.empty': 'No maps yet. Run /curious in your agent in this project.',
    'home.project': 'What the project uses',
    'home.unity': 'Unity project: {0}',
    'home.noUnity': 'No Unity project found, the index covers code only',
    'home.packages': 'Packages',
    'home.assemblies': 'Assemblies',
    'home.noRefs': 'no references',
    'home.types': 'Files by type',

    // Footer and errors
    'foot.scanned': 'Scanned {0}',
    'foot.commit': 'commit {0}',
    'foot.stale': 'code changed after the scan',
    'error.map': 'Map error in {0}: {1}',
    'error.load': 'Could not load: {0}',

    // Markdown export only
    'export.example': 'Example',
    'export.publishes': 'Publishes {0}',
    'export.listens': 'Listens to {0}',
    'export.states': 'States',
    'export.transitions': 'Transitions',
};
