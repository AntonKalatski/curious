#!/usr/bin/env node
// Local server for the viewer. Listens on 127.0.0.1 only.
// Usage: node serve.mjs [project root] [--port 4777]
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
    curiousDir, inside, readJson, isMain, projectRoot, readLines, samePath, fileHashAsync,
} from './lib.mjs';
import { validateProject } from './validate.mjs';
import { exportHtml } from './export-html.mjs';
import { editorCommand, revealCommand } from './editor.mjs';

const execFileAsync = promisify(execFile);

const VIEWER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'viewer');
const MIME = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
};
const ADDRESS = '127.0.0.1';
const DEFAULT_PORT = 4777;
const MAX_PORT_ATTEMPTS = 20;
const MAX_SOURCE_LINES = 400;
const MAX_BODY_CHARS = 1e5;
const RELOAD_DELAY_MS = 200;
const PROBE_TIMEOUT_MS = 400;
const SERVER_STATE_FILE = '.server.json';
const OWN_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/;
const COMMIT_HASH = /^[0-9a-f]{7,40}$/;
const SAFE_MAP_NAME = /^[\w.-]+$/;

function sendJson(response, status, body)
{
    response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end(JSON.stringify(body));
}

function refuse(response, status, message)
{
    sendJson(response, status, { error: message });
}

function isFile(file)
{
    if (!file || !fs.existsSync(file))
    {
        return false;
    }
    return fs.statSync(file).isFile();
}

function readBody(request)
{
    return new Promise((resolve, reject) =>
    {
        let body = '';
        request.on('data', chunk =>
        {
            body += chunk;
            if (body.length > MAX_BODY_CHARS)
            {
                reject(new Error('request body too large'));
                request.destroy();
            }
        });
        request.on('end', () => resolve(body));
        request.on('error', reject);
    });
}

/** Runs git asynchronously without blocking the event loop. Returns stdout lines or null outside git. */
async function gitLines(root, args)
{
    try
    {
        const { stdout } = await execFileAsync('git', ['-C', root, ...args], {
            encoding: 'utf8',
            maxBuffer: 10 * 1024 * 1024,
        });
        return stdout.split(/\r?\n/).filter(Boolean);
    }
    catch
    {
        return null;
    }
}

function matchesAnyChangedPath(target, changedSet)
{
    const normalized = target.replace(/\\/g, '/').replace(/\/+$/, '');
    if (changedSet.has(normalized))
    {
        return true;
    }
    const prefix = `${normalized}/`;
    for (const candidate of changedSet)
    {
        if (candidate.startsWith(prefix))
        {
            return true;
        }
    }
    return false;
}

function trackedNodeFiles(node)
{
    if (Array.isArray(node.files))
    {
        return node.files;
    }
    return node.path ? [node.path] : [];
}

/**
 * Paths of nodes whose files changed after scanning.
 * Prefers explicit per-file SHA-256 hashes (node.hashes) when recorded; falls back to async batched
 * git diff + untracked-file detection (one git call per commit, never blocking the event loop).
 */
async function staleNodes(root, index)
{
    const hashCache = new Map();       // relPath -> Promise<string|null>
    const diffByCommit = new Map();    // commit -> Promise<Set<string>|null>
    let untrackedPromise = null;
    const stale = [];

    function readHash(relPath)
    {
        if (!hashCache.has(relPath))
        {
            const absolute = inside(root, relPath);
            hashCache.set(relPath, absolute ? fileHashAsync(absolute) : Promise.resolve(null));
        }
        return hashCache.get(relPath);
    }

    function readUntracked()
    {
        if (!untrackedPromise)
        {
            untrackedPromise = gitLines(root, ['ls-files', '--others', '--exclude-standard'])
                .then(lines => (lines ? new Set(lines) : new Set()));
        }
        return untrackedPromise;
    }

    function readCommitDiff(commit)
    {
        if (!diffByCommit.has(commit))
        {
            diffByCommit.set(commit, gitLines(root, ['diff', '--name-only', commit])
                .then(lines => (lines ? new Set(lines) : null)));
        }
        return diffByCommit.get(commit);
    }

    for (const node of index)
    {
        const hasHashes = Boolean(node.hashes) && Object.keys(node.hashes).length > 0;
        if (hasHashes)
        {
            let isHashStale = false;
            for (const [file, expected] of Object.entries(node.hashes))
            {
                const actual = await readHash(file);
                if (actual !== expected)
                {
                    isHashStale = true;
                    break;
                }
            }
            if (isHashStale)
            {
                stale.push(node.p);
            }
            continue;
        }

        const hasCommit = COMMIT_HASH.test(node.commit || '');
        const trackedFiles = trackedNodeFiles(node);
        if (!hasCommit || trackedFiles.length === 0)
        {
            continue;
        }

        const [diffSet, untrackedSet] = await Promise.all([readCommitDiff(node.commit), readUntracked()]);
        if (!diffSet)
        {
            continue;
        }

        let isChanged = false;
        for (const file of trackedFiles)
        {
            const isModified = matchesAnyChangedPath(file, diffSet);
            const isUntracked = matchesAnyChangedPath(file, untrackedSet);
            if (isModified || isUntracked)
            {
                isChanged = true;
                break;
            }
        }
        if (isChanged)
        {
            stale.push(node.p);
        }
    }
    return stale;
}

/** Personal user config (~/.curious/config.json): trusted for editor launch commands. */
function readUserConfig()
{
    try
    {
        return readJson(path.join(os.homedir(), '.curious', 'config.json'));
    }
    catch
    {
        return {};
    }
}

/** Answers the viewer page: map data, source lines, "open in the editor", live reload. */
class Viewer
{
    constructor(root, run, watchDir)
    {
        this.root = root;                  // project root
        this.dir = curiousDir(root);       // the .curious folder
        this.run = run;                    // starts a program: the editor or the file manager
        this.watchDir = watchDir || fs.watch;
        this.clients = new Set();          // open live-reload connections
        this.watcher = null;
        this.watchFailed = false;
        this.reloadTimer = null;
    }

    config()
    {
        try
        {
            return readJson(path.join(this.dir, 'config.json'));
        }
        catch
        {
            return {};
        }
    }

    /** Custom editor commands are only trusted from ~/.curious/config.json, never from a cloned repo. */
    editorConfig()
    {
        const userConfig = readUserConfig();
        if (userConfig.editor)
        {
            return { editor: userConfig.editor };
        }
        if (this.config().editor)
        {
            console.error('Curious: ignoring "editor" in project .curious/config.json for security. Move it to ~/.curious/config.json.');
        }
        return {};
    }

    async handle(request, response)
    {
        try
        {
            // Own address only: a foreign page in the browser must not reach the files or the editor.
            const host = request.headers.host || '';
            if (!OWN_HOST.test(host))
            {
                refuse(response, 403, 'foreign host');
                return;
            }

            const url = new URL(request.url, `http://${host}`);
            if (request.method === 'POST')
            {
                await this.handlePost(url, host, request, response);
            }
            else if (request.method === 'GET')
            {
                await this.handleGet(url, request, response);
            }
            else
            {
                refuse(response, 405, 'GET and POST only');
            }
        }
        catch (problem)
        {
            if (!response.headersSent)
            {
                refuse(response, 500, problem.message);
            }
            else if (!response.writableEnded)
            {
                response.end();
            }
        }
    }

    /** The only POST: open a project file in the editor, or reveal it in the file manager. */
    async handlePost(url, host, request, response)
    {
        if (url.pathname !== '/api/open')
        {
            refuse(response, 404, 'no such endpoint');
            return;
        }

        const origin = request.headers.origin;
        if (origin && origin !== `http://${host}`)
        {
            refuse(response, 403, 'foreign origin');
            return;
        }

        const body = JSON.parse(await readBody(request));
        const file = inside(this.root, body.path);
        if (!file || !fs.existsSync(file))
        {
            refuse(response, 400, 'path is outside the project or does not exist');
            return;
        }

        const hasLine = Number.isInteger(body.line) && body.line > 0;
        const line = hasLine ? body.line : 0;
        const [program, args] = body.mode === 'reveal'
            ? revealCommand(file)
            : editorCommand(file, line, this.editorConfig());
        this.run(program, args);
        sendJson(response, 200, { ok: true });
    }

    async handleGet(url, request, response)
    {
        const query = url.searchParams;
        switch (url.pathname)
        {
            case '/api/tree':
                this.sendTree(response);
                break;
            case '/api/node':
                this.sendNode(query, response);
                break;
            case '/api/project':
                this.sendProject(response);
                break;
            case '/api/source':
                this.sendSource(query, response);
                break;
            case '/api/config':
                sendJson(response, 200, this.config());
                break;
            case '/api/stale':
                sendJson(response, 200, await staleNodes(this.root, validateProject(this.root).index));
                break;
            case '/api/identity':
                sendJson(response, 200, { app: 'curious', root: this.root, pid: process.pid });
                break;
            case '/api/export-html':
                this.sendHtmlExport(query, response);
                break;
            case '/api/live':
                this.openLiveConnection(request, response);
                break;
            default:
                this.sendViewerFile(url.pathname, response);
        }
    }

    /** Every node of every map, in short, with validation errors. */
    sendTree(response)
    {
        const { errors, index } = validateProject(this.root);
        sendJson(response, 200, { project: path.basename(this.root), nodes: index, errors });
    }

    /** One node in full. */
    sendNode(query, response)
    {
        const file = inside(this.dir, path.join(query.get('p') || '', 'node.json'));
        if (!file || !fs.existsSync(file))
        {
            refuse(response, 404, 'node not found');
            return;
        }
        sendJson(response, 200, readJson(file));
    }

    /** What the asset scan found: packages, assemblies, files by type. */
    sendProject(response)
    {
        const file = path.join(this.dir, 'assets-index.json');
        if (!fs.existsSync(file))
        {
            sendJson(response, 200, null);
            return;
        }

        const { unityRoot, types, assemblies, packages } = readJson(file);
        sendJson(response, 200, { unityRoot, types, assemblies, packages });
    }

    /** Standalone single-file HTML export for one map. */
    sendHtmlExport(query, response)
    {
        const map = query.get('map') || '';
        const node = query.get('node') || map;
        const theme = query.get('theme') || '';
        if (!SAFE_MAP_NAME.test(map))
        {
            refuse(response, 400, 'invalid map name');
            return;
        }
        const mapFile = inside(this.dir, path.join(map, 'node.json'));
        if (!mapFile || !fs.existsSync(mapFile))
        {
            refuse(response, 404, 'map not found');
            return;
        }
        const html = exportHtml(this.root, map, { initialHash: node, theme });
        const stem = `${path.basename(this.root)}-${map}`.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'curious-map';
        response.writeHead(200, {
            'content-type': 'text/html; charset=utf-8',
            'content-disposition': `attachment; filename="${stem}.html"`,
            'cache-control': 'no-store',
        });
        response.end(html);
    }

    /** Lines of a project file, for the "code" view. */
    sendSource(query, response)
    {
        const file = inside(this.root, query.get('p'));
        if (!isFile(file))
        {
            refuse(response, 400, 'path is outside the project or not a file');
            return;
        }

        const lines = readLines(file);
        const from = Math.max(1, parseInt(query.get('from'), 10) || 1);
        const requestedTo = Math.min(lines.length, parseInt(query.get('to'), 10) || lines.length);
        const to = Math.min(requestedTo, from + MAX_SOURCE_LINES - 1);
        const hasMore = to < requestedTo;
        sendJson(response, 200, {
            from,
            to,
            totalLines: lines.length,
            hasMore,
            nextFrom: hasMore ? to + 1 : null,
            lines: lines.slice(from - 1, to),
        });
    }

    /** A file of the viewer page itself. */
    sendViewerFile(pathname, response)
    {
        const relative = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
        const file = inside(VIEWER, '.' + relative);
        if (!isFile(file))
        {
            refuse(response, 404, 'no such file');
            return;
        }

        const type = MIME[path.extname(file)] || 'application/octet-stream';
        response.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' });
        fs.createReadStream(file).pipe(response);
    }

    /** The page keeps this connection open and redraws when the maps change on disk. */
    openLiveConnection(request, response)
    {
        response.writeHead(200, {
            'content-type': 'text/event-stream',
            'cache-control': 'no-store',
            connection: 'keep-alive',
        });
        response.write(': ok\n\n');
        this.clients.add(response);
        this.watch();
        request.on('close', () => this.clients.delete(response));
    }

    watch()
    {
        if (this.watcher || this.watchFailed)
        {
            return;
        }
        if (!fs.existsSync(this.dir))
        {
            return;
        }

        try
        {
            this.watcher = this.watchDir(this.dir, { recursive: true }, () => this.scheduleReload());
            if (typeof this.watcher?.on === 'function')
            {
                this.watcher.on('error', () =>
                {
                    this.watchFailed = true;
                    this.watcher?.close();
                    this.watcher = null;
                });
            }
        }
        catch
        {
            // Recursive fs.watch is unavailable on some platforms (e.g. Node 18 on Linux): degrade to manual refresh.
            this.watchFailed = true;
            this.watcher = null;
        }
    }

    /** The agent writes many files at once: one reload after they settle. */
    scheduleReload()
    {
        clearTimeout(this.reloadTimer);
        this.reloadTimer = setTimeout(() => this.reloadClients(), RELOAD_DELAY_MS);
    }

    reloadClients()
    {
        for (const client of this.clients)
        {
            client.write('data: reload\n\n');
        }
    }

    close()
    {
        if (this.watcher)
        {
            this.watcher.close();
        }
        clearTimeout(this.reloadTimer);
        for (const client of this.clients)
        {
            client.end();
        }
    }
}

/** Logs a failed editor launch without crashing the viewer server. */
function logLaunchError(problem)
{
    if (problem)
    {
        console.error(`Curious: could not open editor: ${problem.message}`);
    }
}

/** Starts a program and does not wait for it. */
function startProgram(program, args)
{
    execFile(program, args, logLaunchError);
}

/** Checks whether a Curious viewer for this exact project is already listening on the given port. */
function probeExistingServer(port, root)
{
    return new Promise(resolve =>
    {
        if (!Number.isInteger(port) || port <= 0)
        {
            resolve(false);
            return;
        }

        const request = http.get(`http://${ADDRESS}:${port}/api/identity`, response =>
        {
            let body = '';
            response.on('data', chunk =>
            {
                body += chunk;
            });
            response.on('end', () =>
            {
                try
                {
                    const info = JSON.parse(body);
                    const isSameApp = response.statusCode === 200 && info.app === 'curious';
                    resolve(isSameApp && samePath(info.root, root));
                }
                catch
                {
                    resolve(false);
                }
            });
        });

        request.setTimeout(PROBE_TIMEOUT_MS, () =>
        {
            request.destroy();
            resolve(false);
        });
        request.on('error', () => resolve(false));
    });
}

function readRecordedPort(root)
{
    try
    {
        const state = readJson(path.join(curiousDir(root), SERVER_STATE_FILE));
        return Number.isInteger(state.port) ? state.port : null;
    }
    catch
    {
        return null;
    }
}

function writeServerState(root, port)
{
    try
    {
        const dir = curiousDir(root);
        fs.mkdirSync(dir, { recursive: true });
        const payload = { port, pid: process.pid, root };
        fs.writeFileSync(path.join(dir, SERVER_STATE_FILE), JSON.stringify(payload, null, 2));
    }
    catch
    {
        // Recording state is best-effort; the server still works without it.
    }
}

/** options.run replaces the program starter; options.watch replaces fs.watch for tests. */
export function createServer(root, options = {})
{
    const viewer = new Viewer(path.resolve(root), options.run || startProgram, options.watch);
    const server = http.createServer((request, response) => viewer.handle(request, response));
    server.on('close', () => viewer.close());
    return server;
}

async function main()
{
    const args = process.argv.slice(2);
    const portFlag = args.indexOf('--port');
    const hasPort = portFlag >= 0;
    let port = hasPort ? parseInt(args[portFlag + 1], 10) : DEFAULT_PORT;

    // The project root is the first argument that is neither a flag nor the port number.
    const rootArgument = args.find((argument, index) =>
    {
        const isPortNumber = hasPort && index === portFlag + 1;
        return !argument.startsWith('--') && !isPortNumber;
    });
    const root = projectRoot(rootArgument);

    const recordedPort = hasPort ? port : readRecordedPort(root);
    if (recordedPort && await probeExistingServer(recordedPort, root))
    {
        console.log(`Curious: http://${ADDRESS}:${recordedPort}  (project: ${root})  [already running]`);
        return;
    }

    const server = createServer(root);
    let attempts = 0;

    server.on('error', problem =>
    {
        // The port is taken, for example by the viewer of another project: try the next one.
        const canRetry = problem.code === 'EADDRINUSE' && attempts < MAX_PORT_ATTEMPTS;
        if (!canRetry)
        {
            console.error(problem.message);
            process.exit(1);
        }
        attempts++;
        port++;
        server.listen(port, ADDRESS);
    });
    server.on('listening', () =>
    {
        writeServerState(root, port);
        console.log(`Curious: http://${ADDRESS}:${port}  (project: ${root})`);
    });
    server.listen(port, ADDRESS);
}

if (isMain(import.meta.url))
{
    main();
}
