#!/usr/bin/env node
// Puts a map into one Markdown file: for a PR description, a ticket, or a colleague without the viewer.
// Usage: node export.mjs <map> [project root] [file.md]   (no file: prints to stdout)
// Headings follow the map's "language" (root node.json), then .curious/config.json; English otherwise.
import fs from 'node:fs';
import path from 'node:path';
import { curiousDir, readJson, isMain, projectRoot } from './lib.mjs';
import { supportedLanguage, translate } from '../assets/viewer/lang/index.mjs';

const MAX_HEADING_DEPTH = 6; // Markdown has six heading levels

/** " — `File.cs:12`", or an empty string when there is no file. */
function location(file, line)
{
    if (!file)
    {
        return '';
    }
    return line ? ` — \`${file}:${line}\`` : ` — \`${file}\``;
}

/** "`name` — role"; the role is optional. */
function named(name, role)
{
    return role ? `\`${name}\` — ${role}` : `\`${name}\``;
}

/** A publisher or listener of a signal: "`Name` — `File.cs:12`". */
function describeParty(party)
{
    return `\`${party.name}\`${location(party.path, party.line)}`;
}

/** The value of a field in a JSON file, or undefined when the file cannot be read. */
function readField(file, field)
{
    try
    {
        return readJson(file)[field];
    }
    catch
    {
        return undefined;
    }
}

/** Collects the Markdown lines of a map, node by node. */
class MarkdownExport
{
    constructor(dir, language)
    {
        this.dir = dir;             // the .curious folder
        this.language = language;   // language of the headings
        this.lines = [];
    }

    label(key, ...values)
    {
        return translate(this.language, key, ...values);
    }

    add(...lines)
    {
        this.lines.push(...lines);
    }

    /** A bold title, then the items as a list. Nothing when there are no items. */
    addList(title, items)
    {
        if (!items || items.length === 0)
        {
            return;
        }

        this.add(`**${title}**`, '');
        for (const item of items)
        {
            this.add(`- ${item}`);
        }
        this.add('');
    }

    addSteps(node)
    {
        const steps = node.steps || [];
        if (steps.length === 0)
        {
            return;
        }

        this.add(`**${this.label('panel.steps')}**`, '');
        steps.forEach((step, index) =>
        {
            const file = step.line ? step.path || node.path : null;
            this.add(`${index + 1}. ${step.text}${location(file, step.line)}`);
            if (step.code)
            {
                this.add(`   \`${step.code}\``);
            }
            if (step.example)
            {
                this.add(`   ${this.label('export.example')}: \`${step.example}\``);
            }
        });
        this.add('');
    }

    addEvents(node)
    {
        if (!node.events)
        {
            return;
        }

        const signal = node.events.signal;
        const publishers = (node.events.publishers || []).map(describeParty);
        const listeners = (node.events.listeners || []).map(describeParty);
        this.addList(this.label('export.publishes', signal), publishers);
        this.addList(this.label('export.listens', signal), listeners);
    }

    addCalledBy(node)
    {
        const callers = (node.calledBy || [])
            .filter(caller => caller && caller.name)
            .map(caller =>
            {
                const where = location(caller.path, caller.line);
                const role = caller.role ? ` — ${caller.role}` : '';
                return `\`${caller.name}\`${role}${where}`;
            });
        this.addList(this.label('panel.calledBy'), callers);
    }

    addLinks(node)
    {
        const links = (node.links || [])
            .filter(link => Boolean(link?.from) && Boolean(link?.to))
            .map(link =>
            {
                const detail = link.label ? `: ${link.label}` : '';
                return `\`${link.from}\` → \`${link.to}\`${detail}`;
            });
        this.addList(this.label('legend.uses'), links);
    }

    addStates(node)
    {
        const states = (node.states || [])
            .filter(state => state && state.name)
            .map(state => named(state.name, state.role));
        const transitions = (node.transitions || [])
            .filter(transition => Boolean(transition?.from) && Boolean(transition?.to))
            .map(transition =>
            {
                const where = location(transition.path, transition.line);
                return `${transition.from} → ${transition.to}: ${transition.on}${where}`;
            });
        this.addList(this.label('export.states'), states);
        this.addList(this.label('export.transitions'), transitions);
    }

    addSequence(node)
    {
        const participantList = (node.participants || []).filter(item => Boolean(item) && Boolean(item.id));
        const names = new Map(participantList.map(item => [item.id, item.name]));
        const participants = participantList.map(item => named(item.name, item.role));
        const messages = (node.messages || [])
            .filter(message => Boolean(message?.from) && Boolean(message?.to))
            .map((message, index) =>
            {
                const fromName = names.get(message.from) || message.from;
                const toName = names.get(message.to) || message.to;
                const arrow = message.reply ? '⇢' : '→';
                const file = message.line ? message.path || node.path : null;
                return `${index + 1}. \`${fromName}\` ${arrow} \`${toName}\`: ${message.text}${location(file, message.line)}`;
            });
        this.addList(this.label('export.participants'), participants);
        if (messages.length > 0)
        {
            this.add(`**${this.label('export.messages')}**`, '');
            for (const line of messages)
            {
                this.add(line);
            }
            this.add('');
        }
    }

    /** One node as a heading with its sections, then its children one level deeper. */
    addNode(nodePath, depth)
    {
        let node = readJson(path.join(this.dir, nodePath, 'node.json'));
        const isReference = Boolean(node.ref);
        if (isReference)
        {
            node = readJson(path.join(this.dir, node.ref, 'node.json'));
        }

        const heading = '#'.repeat(Math.min(depth, MAX_HEADING_DEPTH));
        this.add(`${heading} ${node.title || node.name}`, '');
        this.add(`\`${node.name}\`${location(node.path, node.line)}`, '');
        this.add(node.summary || node.role || '', '');

        if (node.pattern)
        {
            this.add(`${this.label('panel.pattern')}: ${node.pattern}`, '');
        }
        if (node.context)
        {
            this.add(`${this.label('panel.context')}: ${node.context}`, '');
        }

        this.addCalledBy(node);
        this.addSteps(node);
        this.addLinks(node);
        this.addList(this.label('panel.data'), (node.data || []).map(item => named(`${item.name}: ${item.type}`, item.why)));
        this.addEvents(node);
        this.addStates(node);
        this.addSequence(node);

        if (node.why)
        {
            this.add(`**${this.label('panel.why')}:** ${node.why}`, '');
        }
        this.addList(this.label('panel.breaksIf'), node.breaksIf);
        this.addList(this.label('panel.assets'), (node.assets || []).map(asset => named(asset.path, asset.role)));

        // A reference shows the node it points to; that node's children belong to its own map.
        if (isReference)
        {
            return;
        }
        for (const child of node.children || [])
        {
            this.addNode(`${nodePath}/${child}`, depth + 1);
        }
    }

    text()
    {
        const joined = this.lines.join('\n').replace(/\n{3,}/g, '\n\n'); // no more than one empty line in a row
        return joined.trim() + '\n';
    }
}

export function exportMap(root, map)
{
    const dir = curiousDir(root);
    const mapLanguage = readField(path.join(dir, map, 'node.json'), 'language');
    const configLanguage = readField(path.join(dir, 'config.json'), 'language');
    const language = supportedLanguage(mapLanguage || configLanguage) || 'en';

    const markdown = new MarkdownExport(dir, language);
    markdown.addNode(map, 1);
    return markdown.text();
}

function main()
{
    const [map, rootArgument, outputFile] = process.argv.slice(2);
    if (!map)
    {
        console.error('Usage: node export.mjs <map> [project root] [file.md]');
        process.exit(1);
    }

    const root = projectRoot(rootArgument);
    if (!fs.existsSync(path.join(curiousDir(root), map, 'node.json')))
    {
        console.error(`No map "${map}" in ${curiousDir(root)}. Maps are the folders there that hold a node.json.`);
        process.exit(1);
    }

    const markdown = exportMap(root, map);
    if (outputFile)
    {
        fs.writeFileSync(outputFile, markdown);
        console.log(`written: ${outputFile}`);
    }
    else
    {
        process.stdout.write(markdown);
    }
}

if (isMain(import.meta.url))
{
    main();
}
