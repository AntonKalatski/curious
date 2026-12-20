#!/usr/bin/env node
// Validates the maps in .curious/ and builds .curious/index.json, a short list of every node.
// Usage: node validate.mjs [project root]. Exit code 1 if there are errors.
import fs from 'node:fs';
import path from 'node:path';
import { curiousDir, inside, readJson, isMain, projectRoot, readLines } from './lib.mjs';

const KINDS = ['code', 'asset', 'package'];
const VIEWS = ['flow', 'parts', 'events', 'states', 'sequence', 'stack'];
const LEVELS = [1, 2, 3];
const SAFE_FOLDER_NAME = /^[\w.-]+$/;

// Soft editorial complexity budgets: warnings guide the agent to split or group dense diagrams.
const MAX_PARTS_NODES = 9;
const MAX_PARTS_LINKS = 12;
const MAX_FLOW_STEPS = 12;
const MAX_STATES = 9;
const MAX_TRANSITIONS = 14;
const MAX_SEQUENCE_PARTICIPANTS = 5;
const MAX_SEQUENCE_MESSAGES = 14;
const MAX_FOCAL_PER_DIAGRAM = 2;

function hasItems(list)
{
    return Array.isArray(list) && list.length > 0;
}

/** Walks every map, collects the errors and the short index. A node is addressed by its path: "map/node/node". */
class MapValidator
{
    constructor(root, dir)
    {
        this.root = root;               // project root
        this.dir = dir;                 // the .curious folder
        this.errors = [];               // { p: node path, msg: what is wrong }
        this.warnings = [];             // { p: node path, msg: non-fatal coverage or quality hint }
        this.index = [];                // one short entry per node
        this.linesByFile = new Map();   // source files already read
    }

    error(nodePath, message)
    {
        this.errors.push({ p: nodePath, msg: message });
    }

    warn(nodePath, message)
    {
        this.warnings.push({ p: nodePath, msg: message });
    }

    /** Records an error unless the condition holds. */
    expect(condition, nodePath, message)
    {
        if (!condition)
        {
            this.error(nodePath, message);
        }
    }

    /** Lines of a project file, or null when it is not a file of the project. Each file is read once. */
    linesOf(relPath)
    {
        if (!this.linesByFile.has(relPath))
        {
            const absolute = inside(this.root, relPath);
            const exists = absolute !== null && fs.existsSync(absolute);
            const isFile = exists && fs.statSync(absolute).isFile();
            this.linesByFile.set(relPath, isFile ? readLines(absolute) : null);
        }
        return this.linesByFile.get(relPath);
    }

    /** A code location: the file is in the project, the line exists, the code matches the line verbatim. */
    checkLocation(nodePath, what, relPath, line, code)
    {
        const hasLine = line != null;
        const hasCode = typeof code === 'string' && code.trim() !== '';
        if (!relPath)
        {
            this.expect(!hasLine && !hasCode, nodePath, `${what}: has a line or code but no path`);
            return;
        }

        const absolute = inside(this.root, relPath);
        if (!absolute || !fs.existsSync(absolute))
        {
            this.error(nodePath, `${what}: file is not in the project: ${relPath}`);
            return;
        }
        if (hasCode && !hasLine)
        {
            this.error(nodePath, `${what}: has code but no line number`);
            return;
        }
        if (!hasLine)
        {
            return;
        }

        const lines = this.linesOf(relPath);
        const lineCount = lines ? lines.length : 0;
        const isLineNumber = Number.isInteger(line) && line >= 1;
        if (!isLineNumber || line > lineCount)
        {
            this.error(nodePath, `${what}: no line ${line} in ${relPath}`);
            return;
        }

        const codeIsOnLine = !hasCode || lines[line - 1].trim() === code.trim();
        this.expect(codeIsOnLine, nodePath, `${what}: code does not match line ${line} of ${relPath}`);
    }

    /** Safely reads an optional array field; reports an error if it exists with the wrong type. */
    readList(nodePath, field, value)
    {
        if (value == null)
        {
            return [];
        }
        if (!Array.isArray(value))
        {
            this.error(nodePath, `${field} must be a list`);
            return [];
        }
        return value;
    }

    checkReference(nodePath, reference)
    {
        const isText = typeof reference === 'string' && reference !== '';
        if (!isText)
        {
            this.error(nodePath, 'ref must be a non-empty string');
            return;
        }
        const isInsideMaps = inside(this.dir, reference) !== null;
        const targetExists = fs.existsSync(path.join(this.dir, reference, 'node.json'));
        this.expect(isInsideMaps && targetExists, nodePath, `ref points nowhere: ${reference}`);
    }

    checkCodeRange(nodePath, node)
    {
        if (node.codeRange == null)
        {
            return;
        }
        const isPair = Array.isArray(node.codeRange) && node.codeRange.length === 2;
        if (!isPair)
        {
            this.error(nodePath, 'codeRange must be [from, to]');
            return;
        }
        const [from, to] = node.codeRange;
        const isValidNumbers = Number.isInteger(from) && Number.isInteger(to);
        if (!isValidNumbers || from < 1 || to < from)
        {
            this.error(nodePath, `codeRange [${from}, ${to}] is invalid`);
            return;
        }
        if (!node.path)
        {
            this.error(nodePath, 'codeRange requires path');
            return;
        }
        const lines = this.linesOf(node.path);
        const lineCount = lines ? lines.length : 0;
        if (lineCount > 0 && to > lineCount)
        {
            this.error(nodePath, `codeRange [${from}, ${to}] exceeds ${node.path} (${lineCount} lines)`);
        }
    }

    checkCalledBy(nodePath, node)
    {
        const callers = this.readList(nodePath, 'calledBy', node.calledBy);
        callers.forEach((caller, index) =>
        {
            const label = `calledBy ${index + 1}`;
            if (!caller || typeof caller !== 'object')
            {
                this.error(nodePath, `${label}: must be an object`);
                return;
            }
            this.checkLocation(nodePath, label, caller.path, caller.line);
        });
    }

    checkFields(nodePath, node, children)
    {
        this.expect(node.role, nodePath, 'missing field: role');
        this.expect(node.summary, nodePath, 'missing field: summary');
        this.expect(KINDS.includes(node.kind), nodePath, `kind must be one of: ${KINDS.join(', ')}`);
        this.expect(LEVELS.includes(node.level), nodePath, 'level must be 1, 2 or 3');
        this.expect(!node.view || VIEWS.includes(node.view), nodePath, `view must be one of: ${VIEWS.join(', ')}`);
        if (node.focal != null)
        {
            this.expect(typeof node.focal === 'boolean', nodePath, 'focal must be a boolean');
        }

        // Every diagram kind needs the data it draws.
        switch (node.view)
        {
            case 'flow':
                this.expect(hasItems(node.steps), nodePath, 'view flow needs steps');
                break;
            case 'events':
                this.expect(node.events?.signal, nodePath, 'view events needs events.signal');
                break;
            case 'states':
                this.expect(hasItems(node.states), nodePath, 'view states needs states');
                break;
            case 'sequence':
                this.expect(hasItems(node.participants), nodePath, 'view sequence needs participants');
                this.expect(hasItems(node.messages), nodePath, 'view sequence needs messages');
                break;
            case 'parts':
            case 'stack':
                this.expect(children.length > 0, nodePath, `view ${node.view} needs children`);
                break;
        }

        this.checkLocation(nodePath, 'node', node.path, node.line);
        this.checkCodeRange(nodePath, node);
        this.checkCalledBy(nodePath, node);
    }

    checkSteps(nodePath, node, children)
    {
        const steps = this.readList(nodePath, 'steps', node.steps);
        steps.forEach((step, index) =>
        {
            const label = `step ${index + 1}`;
            if (!step || typeof step !== 'object')
            {
                this.error(nodePath, `${label}: must be an object`);
                return;
            }
            const childIsKnown = !step.child || children.includes(step.child);
            this.expect(step.text, nodePath, `${label}: missing text`);
            this.expect(childIsKnown, nodePath, `${label}: child "${step.child}" is not in children`);
            this.checkLocation(nodePath, label, step.path || node.path, step.line, step.code);
        });

        // "Under the hood" has to answer why it is built this way and what breaks.
        if (node.level === 3 && steps.length > 0)
        {
            this.expect(node.why, nodePath, 'level 3: missing field: why');
            this.expect(hasItems(node.breaksIf), nodePath, 'level 3: missing field: breaksIf');
        }

        this.checkStepCoverage(nodePath, node, steps);
    }

    /** Warns when a level 3 flow with explicit codeRange omits executable lines from its steps. */
    checkStepCoverage(nodePath, node, steps)
    {
        const isDeepFlow = node.level === 3 && node.view === 'flow';
        const hasRange = Array.isArray(node.codeRange) && node.codeRange.length === 2;
        if (!isDeepFlow || !hasRange || !node.path)
        {
            return;
        }

        const lines = this.linesOf(node.path);
        if (!lines)
        {
            return;
        }

        const [from, to] = node.codeRange;
        const isValidRange = Number.isInteger(from) && Number.isInteger(to);
        if (!isValidRange || from < 1 || to > lines.length)
        {
            return;
        }

        const covered = new Set();
        for (const step of steps)
        {
            const isOwnFile = !step.path || step.path === node.path;
            if (isOwnFile && Number.isInteger(step.line))
            {
                covered.add(step.line);
            }
        }
        for (const ignored of this.readList(nodePath, 'ignoredLines', node.ignoredLines))
        {
            if (Number.isInteger(ignored))
            {
                covered.add(ignored);
            }
        }

        const missing = [];
        for (let lineNumber = from; lineNumber <= to; lineNumber++)
        {
            if (lineNumber === node.line || covered.has(lineNumber))
            {
                continue;
            }
            const trimmed = lines[lineNumber - 1].trim();
            const isBoilerplate = trimmed === '' || /^[{}()[\];]+$/.test(trimmed);
            const isComment = trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*');
            if (!isBoilerplate && !isComment)
            {
                missing.push(lineNumber);
            }
        }

        if (missing.length > 0)
        {
            this.warn(nodePath, `uncovered lines in codeRange [${from}, ${to}]: ${missing.join(', ')}`);
        }
    }

    checkLinks(nodePath, node, children)
    {
        for (const link of this.readList(nodePath, 'links', node.links))
        {
            if (!link || typeof link !== 'object')
            {
                this.error(nodePath, 'link must be an object');
                continue;
            }
            const endsAreChildren = children.includes(link.from) && children.includes(link.to);
            this.expect(endsAreChildren, nodePath, `link ${link.from} -> ${link.to}: both ends must be in children`);
        }
    }

    checkAssets(nodePath, node)
    {
        for (const asset of this.readList(nodePath, 'assets', node.assets))
        {
            if (!asset || typeof asset !== 'object')
            {
                this.error(nodePath, 'asset must be an object');
                continue;
            }
            this.checkLocation(nodePath, 'asset', asset.path);
        }
    }

    checkEvents(nodePath, node)
    {
        if (node.events == null)
        {
            return;
        }
        if (typeof node.events !== 'object')
        {
            this.error(nodePath, 'events must be an object');
            return;
        }
        const publishers = this.readList(nodePath, 'events.publishers', node.events.publishers);
        const listeners = this.readList(nodePath, 'events.listeners', node.events.listeners);
        for (const party of [...publishers, ...listeners])
        {
            if (!party || typeof party !== 'object')
            {
                this.error(nodePath, 'event party must be an object');
                continue;
            }
            this.checkLocation(nodePath, `event "${party.name}"`, party.path, party.line);
        }
    }

    checkTransitions(nodePath, node)
    {
        const states = this.readList(nodePath, 'states', node.states);
        const stateNames = new Set();
        states.forEach((state, index) =>
        {
            const label = `state ${index + 1}`;
            const isObject = Boolean(state) && typeof state === 'object';
            const isTextName = isObject && typeof state.name === 'string';
            const hasName = isTextName && state.name.trim() !== '';
            if (!hasName)
            {
                this.error(nodePath, `${label}: must be an object with a non-empty name`);
                return;
            }
            if (stateNames.has(state.name))
            {
                this.error(nodePath, `${label}: duplicate state name "${state.name}"`);
                return;
            }
            if (state.focal != null)
            {
                this.expect(typeof state.focal === 'boolean', nodePath, `${label}: focal must be a boolean`);
            }
            stateNames.add(state.name);
        });

        for (const transition of this.readList(nodePath, 'transitions', node.transitions))
        {
            if (!transition || typeof transition !== 'object')
            {
                this.error(nodePath, 'transition must be an object');
                continue;
            }
            const label = `transition ${transition.from} -> ${transition.to}`;
            const hasEndpoints = typeof transition.from === 'string' && typeof transition.to === 'string';
            const hasTrigger = typeof transition.on === 'string' && transition.on.trim() !== '';
            this.expect(hasTrigger, nodePath, `${label}: missing field: on`);
            const hasKnownStates = stateNames.has(transition.from) && stateNames.has(transition.to);
            const statesExist = hasEndpoints && hasKnownStates;
            this.expect(statesExist, nodePath, `${label}: no such state in states`);
            this.checkLocation(nodePath, label, transition.path, transition.line);
        }
    }

    checkSequence(nodePath, node)
    {
        const participants = this.readList(nodePath, 'participants', node.participants);
        const participantIds = new Set();
        participants.forEach((participant, index) =>
        {
            const label = `participant ${index + 1}`;
            const isObject = Boolean(participant) && typeof participant === 'object';
            const hasId = isObject && typeof participant.id === 'string';
            const hasNonEmptyId = hasId && participant.id.trim() !== '';
            const hasName = isObject && typeof participant.name === 'string';
            const hasNonEmptyName = hasName && participant.name.trim() !== '';
            if (!hasNonEmptyId || !hasNonEmptyName)
            {
                this.error(nodePath, `${label}: must be an object with non-empty id and name`);
                return;
            }
            if (participantIds.has(participant.id))
            {
                this.error(nodePath, `${label}: duplicate participant id "${participant.id}"`);
                return;
            }
            if (participant.focal != null)
            {
                this.expect(typeof participant.focal === 'boolean', nodePath, `${label}: focal must be a boolean`);
            }
            if (participant.kind != null)
            {
                this.expect(KINDS.includes(participant.kind), nodePath, `${label}: kind must be one of: ${KINDS.join(', ')}`);
            }
            participantIds.add(participant.id);
        });

        const messages = this.readList(nodePath, 'messages', node.messages);
        messages.forEach((message, index) =>
        {
            const label = `message ${index + 1}`;
            if (!message || typeof message !== 'object')
            {
                this.error(nodePath, `${label}: must be an object`);
                return;
            }
            const hasText = typeof message.text === 'string' && message.text.trim() !== '';
            this.expect(hasText, nodePath, `${label}: missing text`);
            if (message.reply != null)
            {
                this.expect(typeof message.reply === 'boolean', nodePath, `${label}: reply must be a boolean`);
            }
            const hasKnownEndpoints = participantIds.has(message.from) && participantIds.has(message.to);
            this.expect(hasKnownEndpoints, nodePath, `${label}: from/to must match ids in participants`);
            this.checkLocation(nodePath, label, message.path || node.path, message.line, message.code);
        });
    }

    /** Soft complexity limits keep diagrams scannable without rejecting valid maps. */
    checkComplexityBudget(nodePath, node, children)
    {
        if (node.view === 'parts')
        {
            if (children.length > MAX_PARTS_NODES)
            {
                this.warn(nodePath, `parts has ${children.length} children (target <= ${MAX_PARTS_NODES}); consider grouping or splitting`);
            }
            const linkCount = Array.isArray(node.links) ? node.links.length : 0;
            if (linkCount > MAX_PARTS_LINKS)
            {
                this.warn(nodePath, `parts has ${linkCount} links (target <= ${MAX_PARTS_LINKS}); keep only the strongest dependencies`);
            }
        }
        if (node.view === 'flow')
        {
            const stepCount = Array.isArray(node.steps) ? node.steps.length : 0;
            if (stepCount > MAX_FLOW_STEPS)
            {
                this.warn(nodePath, `flow has ${stepCount} steps (target <= ${MAX_FLOW_STEPS}); consider splitting into child flows`);
            }
        }
        if (node.view === 'states')
        {
            const stateList = Array.isArray(node.states) ? node.states : [];
            const transCount = Array.isArray(node.transitions) ? node.transitions.length : 0;
            if (stateList.length > MAX_STATES)
            {
                this.warn(nodePath, `states has ${stateList.length} states (target <= ${MAX_STATES}); consider grouping sub-states`);
            }
            if (transCount > MAX_TRANSITIONS)
            {
                this.warn(nodePath, `states has ${transCount} transitions (target <= ${MAX_TRANSITIONS})`);
            }
            const focalCount = stateList.filter(state => Boolean(state?.focal)).length;
            if (focalCount > MAX_FOCAL_PER_DIAGRAM)
            {
                this.warn(nodePath, `states marks ${focalCount} focal states (target <= ${MAX_FOCAL_PER_DIAGRAM})`);
            }
        }
        if (node.view === 'sequence')
        {
            const partList = Array.isArray(node.participants) ? node.participants : [];
            const msgCount = Array.isArray(node.messages) ? node.messages.length : 0;
            if (partList.length > MAX_SEQUENCE_PARTICIPANTS)
            {
                this.warn(nodePath, `sequence has ${partList.length} participants (target <= ${MAX_SEQUENCE_PARTICIPANTS})`);
            }
            if (msgCount > MAX_SEQUENCE_MESSAGES)
            {
                this.warn(nodePath, `sequence has ${msgCount} messages (target <= ${MAX_SEQUENCE_MESSAGES}); consider splitting`);
            }
            const focalCount = partList.filter(part => Boolean(part?.focal)).length;
            if (focalCount > MAX_FOCAL_PER_DIAGRAM)
            {
                this.warn(nodePath, `sequence marks ${focalCount} focal participants (target <= ${MAX_FOCAL_PER_DIAGRAM})`);
            }
        }
    }

    /** Collects every project file referenced by a node so staleness checks cover callers, steps, events and assets. */
    collectFiles(node)
    {
        const files = new Set();
        function addPath(candidate)
        {
            if (typeof candidate === 'string' && candidate !== '')
            {
                files.add(candidate);
            }
        }

        addPath(node.path);
        const lists = [
            node.steps,
            node.calledBy,
            node.assets,
            node.transitions,
            node.messages,
            node.events?.publishers,
            node.events?.listeners,
        ];
        for (const list of lists)
        {
            if (!Array.isArray(list))
            {
                continue;
            }
            for (const item of list)
            {
                addPath(item?.path);
            }
        }
        return Array.from(files);
    }

    /** Checks one node, adds it to the index, then goes into its children. */
    visit(nodePath)
    {
        let node;
        try
        {
            node = readJson(path.join(this.dir, nodePath, 'node.json'));
        }
        catch (problem)
        {
            this.error(nodePath, `node.json is unreadable: ${problem.message}`);
            return;
        }
        if (!node || typeof node !== 'object' || Array.isArray(node))
        {
            this.error(nodePath, 'node.json must be a JSON object');
            return;
        }

        const children = this.readList(nodePath, 'children', node.children);
        const folderName = nodePath.split('/').pop();
        this.expect(node.id === folderName, nodePath, `id "${node.id}" does not match the folder name`);
        this.expect(node.name, nodePath, 'missing field: name');

        if (node.ref)
        {
            // A reference node only points at a node of another map: nothing else to check.
            this.checkReference(nodePath, node.ref);
        }
        else
        {
            this.checkFields(nodePath, node, children);
            this.checkSteps(nodePath, node, children);
            this.checkLinks(nodePath, node, children);
            this.checkAssets(nodePath, node);
            this.checkEvents(nodePath, node);
            this.checkTransitions(nodePath, node);
            this.checkSequence(nodePath, node);
            this.checkComplexityBudget(nodePath, node, children);
        }

        const files = this.collectFiles(node);
        const isHashObject = typeof node.hashes === 'object' && !Array.isArray(node.hashes);
        const hasValidHashes = Boolean(node.hashes) && isHashObject;
        if (node.hashes != null && !hasValidHashes)
        {
            this.error(nodePath, 'hashes must be an object mapping file paths to sha256 digests');
        }
        this.index.push({
            p: nodePath,
            id: node.id,
            name: node.name,
            title: node.title,
            role: node.role,
            kind: node.kind,
            level: node.level,
            language: node.language,
            overview: node.overview,
            view: node.view,
            path: node.path,
            line: node.line,
            files: files.length > 0 ? files : undefined,
            hashes: hasValidHashes ? node.hashes : undefined,
            commit: node.commit,
            scannedAt: node.scannedAt,
            ref: node.ref,
            closed: node.closed,
            focal: node.focal || undefined,
            group: node.group,
            facts: node.facts,
            children,
        });

        for (const child of children)
        {
            const isName = typeof child === 'string' && SAFE_FOLDER_NAME.test(child);
            const childFile = isName ? path.join(this.dir, nodePath, child, 'node.json') : '';
            const childExists = isName && fs.existsSync(childFile);
            if (childExists)
            {
                this.visit(`${nodePath}/${child}`);
            }
            else
            {
                this.error(nodePath, `missing child: ${child}`);
            }
        }
    }

    /** Detects ref/stack expansion cycles while allowing shared DAG nodes in independent branches. */
    checkCycles()
    {
        const byPath = new Map(this.index.map(entry => [entry.p, entry]));
        const reported = new Set();
        const validator = this;

        function walkStack(currentPath, trail)
        {
            const entry = byPath.get(currentPath);
            if (!entry)
            {
                return;
            }
            const resolvedPath = entry.ref || currentPath;
            if (trail.includes(resolvedPath))
            {
                const cycleStart = trail.indexOf(resolvedPath);
                const cycle = [...trail.slice(cycleStart), resolvedPath].join(' -> ');
                if (!reported.has(cycle))
                {
                    reported.add(cycle);
                    validator.error(currentPath, `reference cycle: ${cycle}`);
                }
                return;
            }

            const target = byPath.get(resolvedPath);
            if (!target || target.view !== 'stack')
            {
                return;
            }

            const nextTrail = [...trail, resolvedPath];
            for (const childId of target.children || [])
            {
                walkStack(`${resolvedPath}/${childId}`, nextTrail);
            }
        }

        for (const entry of this.index)
        {
            if (entry.view === 'stack')
            {
                walkStack(entry.p, []);
            }
        }
    }

    /** Warns when a parts diagram marks more than 2 child cards as focal. */
    checkFocalBudgets()
    {
        const byPath = new Map(this.index.map(entry => [entry.p, entry]));
        for (const entry of this.index)
        {
            if (entry.view !== 'parts')
            {
                continue;
            }
            let focalCount = 0;
            for (const childId of entry.children || [])
            {
                const child = byPath.get(`${entry.p}/${childId}`);
                const resolved = child?.ref ? byPath.get(child.ref) : child;
                if (resolved?.focal)
                {
                    focalCount++;
                }
            }
            if (focalCount > MAX_FOCAL_PER_DIAGRAM)
            {
                this.warn(entry.p, `parts marks ${focalCount} focal children (target <= ${MAX_FOCAL_PER_DIAGRAM})`);
            }
        }
    }

    /** A map is a folder of .curious that holds a node.json. */
    run()
    {
        if (!fs.existsSync(this.dir))
        {
            return;
        }

        for (const entry of fs.readdirSync(this.dir, { withFileTypes: true }))
        {
            const mapFile = path.join(this.dir, entry.name, 'node.json');
            if (entry.isDirectory() && fs.existsSync(mapFile))
            {
                this.visit(entry.name);
            }
        }
        this.checkCycles();
        this.checkFocalBudgets();
    }
}

/** Returns { errors: [{ p, msg }], warnings: [{ p, msg }], index: [one entry per node] }. */
export function validateProject(root, dir = curiousDir(root))
{
    const validator = new MapValidator(path.resolve(root), dir);
    validator.run();
    return { errors: validator.errors, warnings: validator.warnings, index: validator.index };
}

function main()
{
    const root = projectRoot(process.argv[2]);
    if (!fs.existsSync(curiousDir(root)))
    {
        console.error(`No .curious folder in ${root}: nothing to validate yet. Write a map first.`);
        process.exit(1);
    }

    const { errors, warnings, index } = validateProject(root);
    fs.writeFileSync(path.join(curiousDir(root), 'index.json'), JSON.stringify(index, null, 1));

    for (const warning of warnings)
    {
        console.warn(`! ${warning.p}: ${warning.msg}`);
    }
    for (const error of errors)
    {
        console.error(`✗ ${error.p}: ${error.msg}`);
    }
    console.log(errors.length > 0 ? `errors: ${errors.length}` : `nodes: ${index.length}, no errors`);
    process.exit(errors.length > 0 ? 1 : 0);
}

if (isMain(import.meta.url))
{
    main();
}
