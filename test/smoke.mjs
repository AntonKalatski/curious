// Cross-platform smoke & regression tests for Curious scripts (Linux, macOS, Windows, Node 18+).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { inside, hideFromGit, fileHash } from '../skills/curious/scripts/lib.mjs';
import { editorCommand } from '../skills/curious/scripts/editor.mjs';
import { validateProject } from '../skills/curious/scripts/validate.mjs';
import { scan } from '../skills/curious/scripts/scan-assets.mjs';
import { queryIndex } from '../skills/curious/scripts/query-index.mjs';
import { exportMap } from '../skills/curious/scripts/export.mjs';
import { exportHtml } from '../skills/curious/scripts/export-html.mjs';
import { createServer } from '../skills/curious/scripts/serve.mjs';
import { LANGUAGES } from '../skills/curious/assets/viewer/lang/index.mjs';

const execFileAsync = promisify(execFile);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = path.join(REPO, 'skills', 'curious', 'scripts');

function httpGet(url)
{
    return new Promise((resolve, reject) =>
    {
        const request = http.get(url, response =>
        {
            let body = '';
            response.on('data', chunk =>
            {
                body += chunk;
            });
            response.on('end', () => resolve({ status: response.statusCode, body }));
        });
        request.on('error', reject);
    });
}

function httpGetHead(url)
{
    return new Promise((resolve, reject) =>
    {
        const request = http.get(url, response =>
        {
            const status = response.statusCode;
            response.destroy();
            resolve(status);
        });
        request.on('error', reject);
    });
}

function testPathContainment()
{
    assert.ok(inside(REPO, 'package.json'), 'existing file inside repo must pass');
    assert.ok(inside(REPO, '..valid-folder/file.cs'), 'folder starting with .. must still be inside');
    assert.equal(inside(REPO, '../outside.txt'), null, 'parent escape must be rejected');
    assert.equal(inside(REPO, 'foo\0bar'), null, 'null byte must be rejected');

    if (process.platform === 'win32')
    {
        const lowerDrive = REPO.replace(/^[A-Z]:/, match => match.toLowerCase());
        assert.ok(inside(lowerDrive, 'package.json'), 'lowercase drive letter on Windows must match');
    }
}

function testWindowsEditorCommands()
{
    const [exeProg, exeArgs] = editorCommand('C:\\proj\\Foo.cs', 42, {}, {
        platform: 'win32',
        app: 'C:\\Users\\Dev\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd',
        exists: candidate => candidate.endsWith('Code.exe'),
    });
    assert.ok(exeProg.endsWith('Code.exe'));
    assert.deepEqual(exeArgs, ['-g', 'C:\\proj\\Foo.cs:42']);

    const [cmdProg, cmdArgs] = editorCommand('C:\\proj\\Foo.cs', 10, {}, {
        platform: 'win32',
        app: 'C:\\tools\\custom.cmd',
        exists: () => false,
    });
    assert.equal(cmdProg, 'cmd.exe');
    assert.deepEqual(cmdArgs, ['/d', '/s', '/c', 'C:\\tools\\custom.cmd', 'C:\\proj\\Foo.cs']);

    assert.throws(() => editorCommand('C:\\proj\\a&calc.cs', 10, {}, {
        platform: 'win32',
        app: 'C:\\tools\\custom.cmd',
        exists: () => false,
    }), /shell-special/);
}

function testValidatorStrictness()
{
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'curious-val-'));
    try
    {
        const lines = [
            'public class Runner',
            '{',
            '    public void Tick(bool enabled)',
            '    {',
            '        if (enabled) Run();',
            '    }',
            '}',
        ];
        fs.writeFileSync(path.join(fixture, 'Runner.cs'), `${lines.join('\r\n')}\r\n`);

        const baseNode = {
            id: 'runner',
            name: 'Runner.Tick',
            role: 'Runs when enabled',
            summary: 'Checks flag and runs.',
            kind: 'code',
            level: 3,
            view: 'flow',
            path: 'Runner.cs',
            line: 3,
            steps: [{ text: 'Calls Run if enabled', line: 5, code: 'if (enabled) Run();' }],
            why: 'Keeps tick guarded',
            breaksIf: ['Flag check is removed'],
            scannedAt: '2026-12-14',
        };

        const mapDir = path.join(fixture, '.curious', 'runner');
        fs.mkdirSync(mapDir, { recursive: true });
        const nodeFile = path.join(mapDir, 'node.json');

        function checkWith(patch)
        {
            fs.writeFileSync(nodeFile, JSON.stringify({ ...baseNode, ...patch }, null, 2));
            return validateProject(fixture);
        }

        // Baseline valid map passes cleanly.
        assert.equal(checkWith({}).errors.length, 0);

        // 1. Partial line fragment must fail verbatim check.
        assert.ok(checkWith({ steps: [{ text: 'Runs', line: 5, code: 'Run();' }] }).errors.length > 0);

        // 2. Code without line number must fail.
        assert.ok(checkWith({ steps: [{ text: 'Made up', code: 'Fiction();' }] }).errors.length > 0);

        // 3. Missing file in calledBy must fail.
        assert.ok(checkWith({ calledBy: [{ name: 'Missing', path: 'Assets/Missing.cs', line: 1 }] }).errors.length > 0);

        // 4. Out-of-range codeRange must fail.
        assert.ok(checkWith({ codeRange: [300, 350] }).errors.length > 0);

        // 5. Wrong type (steps as object) must not throw and must report an error.
        const badType = checkWith({ steps: { invalid: true } });
        assert.ok(badType.errors.some(error => error.msg.includes('steps must be a list')));

        // R1. Uncovered executable line inside explicit codeRange produces a coverage warning.
        const uncovered = checkWith({ codeRange: [3, 6], steps: [{ text: 'Header only', line: 3, code: 'public void Tick(bool enabled)' }] });
        assert.ok(uncovered.warnings.some(warning => warning.msg.includes('5')));

        // R2a. Null or duplicate state entries must fail validation.
        const badState = checkWith({ view: 'states', states: [null], steps: undefined });
        assert.ok(badState.errors.length > 0, 'states: [null] must fail validation');

        // R2b. Ref/stack cycle must fail validation.
        const alphaDir = path.join(fixture, '.curious', 'alpha');
        const betaDir = path.join(fixture, '.curious', 'beta');
        fs.mkdirSync(path.join(alphaDir, 'part'), { recursive: true });
        fs.mkdirSync(path.join(betaDir, 'part'), { recursive: true });
        fs.writeFileSync(path.join(alphaDir, 'node.json'), JSON.stringify({
            id: 'alpha', name: 'Alpha', role: 'A', summary: 'A', kind: 'code', level: 1, view: 'stack', children: ['part'],
        }));
        fs.writeFileSync(path.join(alphaDir, 'part', 'node.json'), JSON.stringify({
            id: 'part', name: 'To Beta', ref: 'beta',
        }));
        fs.writeFileSync(path.join(betaDir, 'node.json'), JSON.stringify({
            id: 'beta', name: 'Beta', role: 'B', summary: 'B', kind: 'code', level: 1, view: 'stack', children: ['part'],
        }));
        fs.writeFileSync(path.join(betaDir, 'part', 'node.json'), JSON.stringify({
            id: 'part', name: 'To Alpha', ref: 'alpha',
        }));
        const cycleCheck = checkWith({});
        assert.ok(cycleCheck.errors.some(error => error.msg.includes('reference cycle')));
    }
    finally
    {
        fs.rmSync(fixture, { recursive: true, force: true });
    }
}

function testPackageVersionMaterialsAndBom()
{
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'curious-unity-'));
    try
    {
        fs.mkdirSync(path.join(fixture, 'Assets', 'Shaders'), { recursive: true });
        fs.mkdirSync(path.join(fixture, 'Packages'), { recursive: true });
        fs.mkdirSync(path.join(fixture, 'Library', 'PackageCache', 'com.demo@1.0.0'), { recursive: true });
        fs.mkdirSync(path.join(fixture, 'Library', 'PackageCache', 'com.demo@2.0.0'), { recursive: true });
        fs.mkdirSync(path.join(fixture, 'Library', 'PackageCache', 'com.oldonly@1.0.0'), { recursive: true });

        // R3: Two versions in cache; lockfile specifies 2.0.0 -> must pick 2.0.0, and null when only 1.0.0 exists.
        fs.writeFileSync(path.join(fixture, 'Packages', 'manifest.json'), JSON.stringify({
            dependencies: { 'com.demo': '2.0.0', 'com.oldonly': '2.0.0' },
        }));
        fs.writeFileSync(path.join(fixture, 'Packages', 'packages-lock.json'), JSON.stringify({
            dependencies: {
                'com.demo': { version: '2.0.0', source: 'registry' },
                'com.oldonly': { version: '2.0.0', source: 'registry' },
            },
        }));
        fs.writeFileSync(path.join(fixture, 'Library', 'PackageCache', 'com.demo@1.0.0', 'package.json'),
            JSON.stringify({ name: 'com.demo', version: '1.0.0' }));
        fs.writeFileSync(path.join(fixture, 'Library', 'PackageCache', 'com.demo@2.0.0', 'package.json'),
            JSON.stringify({ name: 'com.demo', version: '2.0.0' }));
        fs.writeFileSync(path.join(fixture, 'Library', 'PackageCache', 'com.oldonly@1.0.0', 'package.json'),
            JSON.stringify({ name: 'com.oldonly', version: '1.0.0' }));

        // R9: UTF-8 BOM in .asmdef must not break scanning.
        fs.writeFileSync(path.join(fixture, 'Assets', 'Game.asmdef'), '\uFEFF{"name":"Game"}');

        // R8: Shader referenced by both a material and a prefab -> materialsCount must be 1, not 2.
        const guid = '22222222222222222222222222222222';
        fs.writeFileSync(path.join(fixture, 'Assets', 'Shaders', 'Fx.shader'), 'Shader "Custom/Fx" {}');
        fs.writeFileSync(path.join(fixture, 'Assets', 'Shaders', 'Fx.shader.meta'), `guid: ${guid}\n`);
        fs.writeFileSync(path.join(fixture, 'Assets', 'Shaders', 'Fx.mat'), `guid: ${guid}\n`);
        fs.writeFileSync(path.join(fixture, 'Assets', 'Shaders', 'Game.prefab'), `guid: ${guid}\n`);

        const index = scan(fixture);
        const demoPkg = index.packages.find(pkg => pkg.name === 'com.demo');
        const oldPkg = index.packages.find(pkg => pkg.name === 'com.oldonly');
        assert.equal(demoPkg.source, 'Library/PackageCache/com.demo@2.0.0');
        assert.equal(oldPkg.source, null);
        assert.equal(index.assemblies.length, 1);
        assert.equal(index.assemblies[0].name, 'Game');

        const queried = queryIndex(index, { shaderQuery: 'Fx' });
        assert.equal(queried.shaders.items[0].materialsCount, 1);
        assert.deepEqual(queried.shaders.items[0].materials, ['Assets/Shaders/Fx.mat']);
        assert.equal(queried.shaders.items[0].otherReferencesCount, 1);
    }
    finally
    {
        fs.rmSync(fixture, { recursive: true, force: true });
    }
}

async function testStalenessHashesPaginationAndExport()
{
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'curious-r456-'));
    const server = createServer(fixture);
    try
    {
        // R5: 450-line file must paginate cleanly beyond 400 lines.
        const bigLines = Array.from({ length: 450 }, (unused, index) => `Call${index + 1}();`);
        fs.writeFileSync(path.join(fixture, 'Big.cs'), `${bigLines.join('\n')}\n`);

        // R4: Untracked file + hashed working-tree edits.
        const newFile = path.join(fixture, 'New.cs');
        fs.writeFileSync(newFile, 'public class New { public int Speed; }\n');
        const trackedFile = path.join(fixture, 'Tracked.cs');
        fs.writeFileSync(trackedFile, 'public class Tracked { int Version = 1; }\n');

        execFileSync('git', ['init', '-b', 'main'], { cwd: fixture, stdio: 'ignore' });
        execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: fixture, stdio: 'ignore' });
        execFileSync('git', ['config', 'user.name', 'Test'], { cwd: fixture, stdio: 'ignore' });
        execFileSync('git', ['add', 'Tracked.cs', 'Big.cs'], { cwd: fixture, stdio: 'ignore' });
        execFileSync('git', ['commit', '-m', 'init'], { cwd: fixture, stdio: 'ignore' });
        const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fixture, encoding: 'utf8' }).trim();

        // Modify Tracked.cs BEFORE scanning and record its hash at scan time.
        fs.writeFileSync(trackedFile, 'public class Tracked { int Version = 2; }\n');
        const dirtyHash = fileHash(trackedFile);

        const newMap = path.join(fixture, '.curious', 'new-node');
        const dirtyMap = path.join(fixture, '.curious', 'dirty-node');
        const partsMap = path.join(fixture, '.curious', 'parts-map');
        fs.mkdirSync(newMap, { recursive: true });
        fs.mkdirSync(dirtyMap, { recursive: true });
        fs.mkdirSync(path.join(partsMap, 'left'), { recursive: true });
        fs.mkdirSync(path.join(partsMap, 'right'), { recursive: true });

        fs.writeFileSync(path.join(newMap, 'node.json'), JSON.stringify({
            id: 'new-node', name: 'New', role: 'Untracked', summary: 'Untracked',
            kind: 'code', level: 1, path: 'New.cs', line: 1, commit, scannedAt: '2026-12-14',
        }));
        fs.writeFileSync(path.join(dirtyMap, 'node.json'), JSON.stringify({
            id: 'dirty-node', name: 'Tracked', role: 'Hashed', summary: 'Hashed',
            kind: 'code', level: 1, path: 'Tracked.cs', line: 1, commit,
            hashes: { 'Tracked.cs': dirtyHash }, scannedAt: '2026-12-14',
        }));

        // R6: parts map with links for Markdown export verification.
        fs.writeFileSync(path.join(partsMap, 'node.json'), JSON.stringify({
            id: 'parts-map', name: 'Parts', role: 'System', summary: 'Two parts',
            kind: 'code', level: 1, view: 'parts', children: ['left', 'right'],
            links: [{ from: 'left', to: 'right', label: 'reads total' }], scannedAt: '2026-12-14',
        }));
        fs.writeFileSync(path.join(partsMap, 'left', 'node.json'), JSON.stringify({
            id: 'left', name: 'Left', role: 'Consumer', summary: 'Left', kind: 'code', level: 1, scannedAt: '2026-12-14',
        }));
        fs.writeFileSync(path.join(partsMap, 'right', 'node.json'), JSON.stringify({
            id: 'right', name: 'Right', role: 'Provider', summary: 'Right', kind: 'code', level: 1, scannedAt: '2026-12-14',
        }));

        const exportedParts = exportMap(fixture, 'parts-map');
        assert.match(exportedParts, /`left` → `right`: reads total/);

        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const { port } = server.address();

        // R5 pagination check.
        const page1 = JSON.parse((await httpGet(`http://127.0.0.1:${port}/api/source?p=Big.cs&from=1&to=450`)).body);
        assert.equal(page1.lines.length, 400);
        assert.equal(page1.hasMore, true);
        assert.equal(page1.nextFrom, 401);
        const page2 = JSON.parse((await httpGet(`http://127.0.0.1:${port}/api/source?p=Big.cs&from=401&to=450`)).body);
        assert.equal(page2.lines.length, 50);
        assert.equal(page2.hasMore, false);
        assert.equal(page2.lines[49], 'Call450();');

        // R4: Untracked New.cs is stale; freshly hashed dirty-node is NOT stale.
        fs.writeFileSync(newFile, 'public class New { public int Food; }\n');
        const stale1 = JSON.parse((await httpGet(`http://127.0.0.1:${port}/api/stale`)).body);
        assert.ok(stale1.includes('new-node'), 'modified untracked file must be flagged stale');
        assert.equal(stale1.includes('dirty-node'), false, 'matching hash must not be flagged stale');

        // Reverting Tracked.cs back to HEAD diverges from scan-time hash -> dirty-node becomes stale.
        fs.writeFileSync(trackedFile, 'public class Tracked { int Version = 1; }\n');
        const stale2 = JSON.parse((await httpGet(`http://127.0.0.1:${port}/api/stale`)).body);
        assert.ok(stale2.includes('dirty-node'), 'reverting hashed file to HEAD must flag stale');
    }
    finally
    {
        server.close();
        fs.rmSync(fixture, { recursive: true, force: true });
    }
}

async function testScannerQueryWatchAndStale()
{
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'curious-full-'));
    const server = createServer(fixture, {
        watch: () =>
        {
            throw new Error('ERR_FEATURE_UNAVAILABLE_ON_PLATFORM');
        },
    });

    try
    {
        // Minimal Unity layout with single-line empty class body and a Shader Graph referenced by a material.
        fs.mkdirSync(path.join(fixture, 'Assets', 'Scripts'), { recursive: true });
        fs.mkdirSync(path.join(fixture, 'Assets', 'Shaders'), { recursive: true });
        fs.mkdirSync(path.join(fixture, 'Packages'), { recursive: true });
        fs.writeFileSync(path.join(fixture, 'Packages', 'manifest.json'), JSON.stringify({ dependencies: {} }));

        fs.writeFileSync(path.join(fixture, 'Assets', 'Scripts', 'Health.cs'), 'public class Health : MonoBehaviour {}\r\n');
        fs.writeFileSync(path.join(fixture, 'Assets', 'Scripts', 'Caller.cs'), 'public class Caller { void Go() {} }\r\n');

        const shaderGuid = '11111111111111111111111111111111';
        fs.writeFileSync(path.join(fixture, 'Assets', 'Shaders', 'Effects.shadergraph'), '{}');
        fs.writeFileSync(path.join(fixture, 'Assets', 'Shaders', 'Effects.shadergraph.meta'), `guid: ${shaderGuid}\n`);
        fs.writeFileSync(path.join(fixture, 'Assets', 'Shaders', 'Effects.mat'), `m_Shader: {fileID: 4800000, guid: ${shaderGuid}}\n`);

        // Initialize git repo so we can verify hideFromGit toggle and calledBy staleness.
        execFileSync('git', ['init', '-b', 'main'], { cwd: fixture, stdio: 'ignore' });
        execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: fixture, stdio: 'ignore' });
        execFileSync('git', ['config', 'user.name', 'Test'], { cwd: fixture, stdio: 'ignore' });
        execFileSync('git', ['add', 'Assets', 'Packages'], { cwd: fixture, stdio: 'ignore' });
        execFileSync('git', ['commit', '-m', 'init'], { cwd: fixture, stdio: 'ignore' });
        const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fixture, encoding: 'utf8' }).trim();

        execFileSync(process.execPath, [path.join(SCRIPTS, 'scan-assets.mjs'), fixture], { stdio: 'pipe' });

        // Single-line empty class body must be indexed.
        const classOut = execFileSync(
            process.execPath,
            [path.join(SCRIPTS, 'query-index.mjs'), fixture, '--base', 'MonoBehaviour'],
            { encoding: 'utf8' },
        );
        assert.equal(JSON.parse(classOut).byBase.total, 1);

        // Shader Graph referenced by a material must be found by --shader.
        const shaderOut = execFileSync(
            process.execPath,
            [path.join(SCRIPTS, 'query-index.mjs'), fixture, '--shader', 'Effects'],
            { encoding: 'utf8' },
        );
        const shaderHits = JSON.parse(shaderOut).shaders;
        assert.equal(shaderHits.total, 1);
        assert.equal(shaderHits.items[0].materialsCount, 1);

        // Toggling hideFromGit: false must remove Curious's local exclude block.
        fs.writeFileSync(path.join(fixture, '.curious', 'config.json'), JSON.stringify({ hideFromGit: false }));
        hideFromGit(fixture);
        let isIgnored = true;
        try
        {
            execFileSync('git', ['check-ignore', '-q', '.curious/'], { cwd: fixture, stdio: 'ignore' });
        }
        catch
        {
            isIgnored = false;
        }
        assert.equal(isIgnored, false, 'hideFromGit: false must remove Curious exclude rule');

        // Build a map referencing Caller.cs in calledBy, then modify ONLY Caller.cs.
        const mapDir = path.join(fixture, '.curious', 'health');
        fs.mkdirSync(mapDir, { recursive: true });
        fs.writeFileSync(path.join(mapDir, 'node.json'), JSON.stringify({
            id: 'health',
            name: 'Health',
            role: 'Tracks HP',
            summary: 'Health component.',
            kind: 'code',
            level: 2,
            view: 'flow',
            path: 'Assets/Scripts/Health.cs',
            line: 1,
            calledBy: [{ name: 'Caller.Go', path: 'Assets/Scripts/Caller.cs', line: 1 }],
            steps: [{ text: 'Declares health', line: 1 }],
            commit,
            scannedAt: '2026-12-14',
        }, null, 2));

        fs.writeFileSync(path.join(fixture, 'Assets', 'Scripts', 'Caller.cs'), 'public class Caller { void Go() { /* changed */ } }\r\n');

        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const { port } = server.address();

        // /api/live with a failing watcher must not crash the server, and /api/tree must still return 200.
        const liveStatus = await httpGetHead(`http://127.0.0.1:${port}/api/live`);
        assert.equal(liveStatus, 200);
        const treeRes = await httpGet(`http://127.0.0.1:${port}/api/tree`);
        assert.equal(treeRes.status, 200);

        // /api/stale must detect the change in Caller.cs (from calledBy).
        const staleRes = await httpGet(`http://127.0.0.1:${port}/api/stale`);
        assert.deepEqual(JSON.parse(staleRes.body), ['health']);

        // serve.mjs must reuse the running server for the same project.
        const reuse = await execFileAsync(
            process.execPath,
            [path.join(SCRIPTS, 'serve.mjs'), fixture, '--port', String(port)],
            { timeout: 5000 },
        );
        assert.match(reuse.stdout, /\[already running\]/);
    }
    finally
    {
        server.close();
        fs.rmSync(fixture, { recursive: true, force: true });
    }
}

function testInstallerManagedCopy()
{
    const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'curious-home-'));
    const targetDir = path.join(fakeHome, 'custom-skills');
    const runOptions = { encoding: 'utf8', env: { ...process.env, HOME: fakeHome, USERPROFILE: fakeHome } };
    try
    {
        const first = execFileSync(
            process.execPath,
            [path.join(REPO, 'install.mjs'), '--dir', targetDir, '--copy'],
            runOptions,
        );
        assert.match(first, /copied/);

        const second = execFileSync(
            process.execPath,
            [path.join(REPO, 'install.mjs'), '--dir', targetDir, '--copy'],
            runOptions,
        );
        assert.match(second, /updated/);

        const removeDry = execFileSync(
            process.execPath,
            [path.join(REPO, 'install.mjs'), '--dir', targetDir, '--remove', '--dry-run'],
            runOptions,
        );
        assert.match(removeDry, /removed/);

        const removed = execFileSync(
            process.execPath,
            [path.join(REPO, 'install.mjs'), '--dir', targetDir, '--remove'],
            runOptions,
        );
        assert.match(removed, /removed/);
        assert.equal(fs.existsSync(path.join(targetDir, 'curious')), false);
    }
    finally
    {
        fs.rmSync(fakeHome, { recursive: true, force: true });
    }
}

function testDemoExampleMap()
{
    const demoRoot = path.join(REPO, 'examples', 'crafting-demo');
    const result = validateProject(demoRoot);
    assert.deepEqual(result.errors, [], 'examples/crafting-demo must validate with zero errors');
    assert.deepEqual(result.warnings, [], 'examples/crafting-demo must have zero coverage warnings');
    assert.ok(result.index.length >= 1);

    const demoNode = JSON.parse(fs.readFileSync(path.join(demoRoot, '.curious', 'crafting', 'node.json'), 'utf8'));
    const stepLines = demoNode.steps.map(step => step.line);
    assert.deepEqual(stepLines, [9, 10, 11, 12, 13, 14], 'demo must cover all executable lines 9-14');
    const audioStep = demoNode.steps.find(step => step.line === 13);
    assert.equal(audioStep.code, '_audio.PlaySuccess();');

    // R6: Markdown export of demo must include calledBy entry point.
    const exported = exportMap(demoRoot, 'crafting');
    assert.match(exported, /CraftingScreen\.OnCraftClick/);
}

function relativeLuminance(hex)
{
    const clean = hex.replace('#', '');
    const channels = [0, 2, 4].map(offset =>
    {
        const normalized = parseInt(clean.slice(offset, offset + 2), 16) / 255;
        return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(firstHex, secondHex)
{
    const lum1 = relativeLuminance(firstHex);
    const lum2 = relativeLuminance(secondHex);
    const lighter = Math.max(lum1, lum2);
    const darker = Math.min(lum1, lum2);
    return (lighter + 0.05) / (darker + 0.05);
}

function testThemeWcagContrastAndI18nParity()
{
    const css = fs.readFileSync(path.join(REPO, 'skills', 'curious', 'assets', 'viewer', 'styles.css'), 'utf8');
    const themes = ['amethyst', 'graphite', 'indigo', 'dusk', 'paper'];
    const textTokens = ['text', 'text-2', 'text-3', 'accent', 'focal', 'code', 'asset', 'warn'];

    for (const theme of themes)
    {
        const pattern = new RegExp(`data-theme="${theme}"\\]\\s*\\{([^}]+)\\}`);
        const match = css.match(pattern);
        assert.ok(match, `styles.css must define theme "${theme}"`);

        const tokens = {};
        for (const tokenMatch of match[1].matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g))
        {
            tokens[tokenMatch[1]] = tokenMatch[2];
        }

        assert.ok(tokens.page && tokens.surface, `theme "${theme}" must define --page and --surface`);
        for (const token of textTokens)
        {
            assert.ok(tokens[token], `theme "${theme}" must define --${token}`);
            const onSurface = contrastRatio(tokens[token], tokens.surface);
            const onPage = contrastRatio(tokens[token], tokens.page);
            assert.ok(onSurface >= 4.5, `${theme} --${token} on --surface contrast ${onSurface.toFixed(2)} < 4.5`);
            assert.ok(onPage >= 4.5, `${theme} --${token} on --page contrast ${onPage.toFixed(2)} < 4.5`);
        }
    }

    const referenceKeys = Object.keys(LANGUAGES.en).sort();
    for (const [code, dict] of Object.entries(LANGUAGES))
    {
        const keys = Object.keys(dict).sort();
        assert.deepEqual(keys, referenceKeys, `language "${code}" must match en.mjs keys`);
    }
}

async function testSequenceBudgetsAndHtmlExport()
{
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'curious-seq-'));
    const server = createServer(fixture);
    try
    {
        const sourceLines = [
            'public class Bench',
            '{',
            '    public void Craft() {',
            '        Inventory.HasAll();',
            '        Inventory.Consume();',
            '    }',
            '}',
        ];
        fs.writeFileSync(path.join(fixture, 'Bench.cs'), `${sourceLines.join('\n')}\n`);

        const seqDir = path.join(fixture, '.curious', 'seq-map');
        fs.mkdirSync(seqDir, { recursive: true });
        fs.writeFileSync(path.join(seqDir, 'node.json'), JSON.stringify({
            id: 'seq-map',
            name: 'Craft Sequence',
            role: 'Shows call order between screen, bench, and inventory',
            summary: 'Back-and-forth calls for crafting.',
            kind: 'code',
            level: 2,
            view: 'sequence',
            path: 'Bench.cs',
            line: 3,
            participants: [
                { id: 'ui', name: 'CraftingScreen', role: 'Button click', focal: true },
                { id: 'bench', name: 'Bench', role: 'Orchestrator' },
                { id: 'inv', name: 'Inventory', role: 'Item store' },
            ],
            messages: [
                { from: 'ui', to: 'bench', text: 'Craft()' },
                { from: 'bench', to: 'inv', text: 'HasAll()', path: 'Bench.cs', line: 4, code: 'Inventory.HasAll();' },
                { from: 'inv', to: 'bench', text: 'true', reply: true },
                { from: 'bench', to: 'inv', text: 'Consume()', path: 'Bench.cs', line: 5, code: 'Inventory.Consume();' },
            ],
            scannedAt: '2026-12-20',
        }, null, 2));

        const validResult = validateProject(fixture);
        assert.deepEqual(validResult.errors, [], 'valid sequence map must pass validation');
        assert.deepEqual(validResult.warnings, [], 'clean sequence map must have zero budget warnings');

        // Markdown export must include participants and messages.
        const markdown = exportMap(fixture, 'seq-map');
        assert.match(markdown, /`Bench` → `Inventory`: HasAll\(\)/);
        assert.match(markdown, /`Inventory` ⇢ `Bench`: true/);

        // Standalone HTML export must bundle snapshot, styles, and valid JS syntax with no raw ES imports.
        const html = exportHtml(fixture, 'seq-map', { theme: 'paper' });
        assert.match(html, /window\.__CURIOUS_SNAPSHOT__/);
        assert.match(html, /data-theme="paper"/);
        const scriptMatches = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g));
        assert.equal(scriptMatches.length, 3, 'standalone HTML must contain snapshot, highlight.js, and module bundle');
        const bundleCode = scriptMatches[2][1];
        assert.doesNotMatch(bundleCode, /^import\s+/m, 'bundled viewer must not contain raw ES imports');
        assert.doesNotMatch(bundleCode, /^export\s+/m, 'bundled viewer must not contain raw ES exports');
        // Parse the bundle with Function constructor to verify syntactic validity without executing DOM code.
        const parsed = new globalThis.Function(bundleCode);
        assert.equal(typeof parsed, 'function');

        // HTTP endpoint /api/export-html must return downloadable standalone HTML and reject invalid map names.
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const { port } = server.address();
        const response = await httpGet(`http://127.0.0.1:${port}/api/export-html?map=seq-map&theme=paper`);
        assert.equal(response.status, 200);
        assert.match(response.body, /window\.__CURIOUS_SNAPSHOT__/);

        const badMapRes = await httpGet(`http://127.0.0.1:${port}/api/export-html?map=../outside`);
        assert.equal(badMapRes.status, 400);

        // Execute the generated viewer bundle in a minimal stubbed DOM to catch module-graph or init failures.
        const snapshotCode = scriptMatches[0][1];
        function noop()
        {
            // intentional no-op for DOM stub
        }
        function makeFakeElement()
        {
            return {
                dataset: {},
                style: { setProperty: noop },
                classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
                textContent: '',
                setAttribute: noop,
                append: noop,
                replaceChildren: noop,
                addEventListener: noop,
                querySelector: () => null,
                querySelectorAll: () => [],
                getBoundingClientRect: () => ({ x: 0, y: 0, width: 900, height: 600 }),
            };
        }
        const fakeDocEl = makeFakeElement();
        const fakeBody = makeFakeElement();
        const sandbox = {
            URLSearchParams: globalThis.URLSearchParams,
            CustomEvent: class CustomEvent
            {
            },
            setTimeout: () => 1,
            clearTimeout: noop,
            location: { hash: '', assign: noop },
            history: {
                replaceState(unusedState, unusedTitle, url)
                {
                    sandbox.location.hash = url;
                },
            },
            localStorage: { getItem: () => null, setItem: noop },
            navigator: { platform: '', clipboard: { writeText: () => Promise.resolve() } },
            addEventListener: noop,
            document: {
                title: '',
                documentElement: fakeDocEl,
                body: fakeBody,
                getElementById: () => makeFakeElement(),
                createElement: () => makeFakeElement(),
                createElementNS: () => makeFakeElement(),
                createTextNode: () => ({}),
                addEventListener: noop,
            },
            console,
        };
        sandbox.window = sandbox;
        sandbox.globalThis = sandbox;
        vm.runInNewContext(`${snapshotCode}\n${bundleCode}`, sandbox);
        await new Promise(resolve => setTimeout(resolve, 25));
        assert.equal(fakeDocEl.dataset.theme, 'paper', 'executed standalone bundle must apply embedded theme');
        assert.equal(sandbox.location.hash, '#seq-map', 'executed standalone bundle must set initial map hash');

        // Disjoint source intervals: two flow nodes on lines 1-2 and 24-25 must NOT bundle line 12 between them.
        const longLines = Array.from({ length: 26 }, (unused, index) => `Line${index + 1}();`);
        longLines[11] = 'SECRET_MIDDLE_LINE();';
        fs.writeFileSync(path.join(fixture, 'Long.cs'), `${longLines.join('\n')}\n`);

        const splitMap = path.join(fixture, '.curious', 'split-map');
        fs.mkdirSync(path.join(splitMap, 'top'), { recursive: true });
        fs.mkdirSync(path.join(splitMap, 'bottom'), { recursive: true });
        fs.writeFileSync(path.join(splitMap, 'node.json'), JSON.stringify({
            id: 'split-map', name: 'Split', role: 'Two flows', summary: 'Split', kind: 'code',
            level: 2, view: 'stack', children: ['top', 'bottom'], language: 'ru', scannedAt: '2026-12-20',
        }));
        fs.writeFileSync(path.join(splitMap, 'top', 'node.json'), JSON.stringify({
            id: 'top', name: 'Top', role: 'Top lines', summary: 'Top', kind: 'code', level: 2,
            view: 'flow', path: 'Long.cs', codeRange: [1, 2], focal: true,
            steps: [{ text: 'First', line: 1 }], scannedAt: '2026-12-20',
        }));
        fs.writeFileSync(path.join(splitMap, 'bottom', 'node.json'), JSON.stringify({
            id: 'bottom', name: 'Bottom', role: 'Bottom lines', summary: 'Bottom', kind: 'code', level: 2,
            view: 'flow', path: 'Long.cs', codeRange: [24, 25],
            steps: [{ text: 'Late', line: 24 }], scannedAt: '2026-12-20',
        }));

        const splitVal = validateProject(fixture);
        const topEntry = splitVal.index.find(entry => entry.p === 'split-map/top');
        assert.equal(topEntry?.focal, true, 'index entry must propagate focal: true from node.json');

        const splitHtml = exportHtml(fixture, 'split-map');
        assert.match(splitHtml, /<html lang="ru">/, 'standalone HTML must reflect map language');
        assert.match(splitHtml, /Line1\(\);/);
        assert.match(splitHtml, /Line25\(\);/);
        assert.doesNotMatch(splitHtml, /SECRET_MIDDLE_LINE/, 'disjoint flow ranges must not bundle middle lines');

        // Complexity budget warnings: > 5 participants and > 2 focal participants trigger warnings (still 0 errors).
        const noisyParticipants = Array.from({ length: 6 }, (unused, index) => ({
            id: `part${index}`,
            name: `Part${index}`,
            focal: index < 3,
        }));
        fs.writeFileSync(path.join(seqDir, 'node.json'), JSON.stringify({
            id: 'seq-map',
            name: 'Crowded Sequence',
            role: 'Too many lifelines',
            summary: 'Tests budget warnings.',
            kind: 'code',
            level: 2,
            view: 'sequence',
            participants: noisyParticipants,
            messages: [{ from: 'part0', to: 'part1', text: 'Ping()' }],
            scannedAt: '2026-12-20',
        }, null, 2));
        const budgetResult = validateProject(fixture);
        assert.equal(budgetResult.errors.length, 0);
        assert.ok(budgetResult.warnings.some(warning => warning.msg.includes('6 participants')));
        assert.ok(budgetResult.warnings.some(warning => warning.msg.includes('3 focal')));

        // Invalid boolean types ("false") and unknown endpoint must fail validation.
        fs.writeFileSync(path.join(seqDir, 'node.json'), JSON.stringify({
            id: 'seq-map',
            name: 'Broken Sequence',
            role: 'Bad endpoint and types',
            summary: 'Tests strict checks.',
            kind: 'code',
            level: 2,
            view: 'sequence',
            participants: [{ id: 'ui', name: 'UI', focal: 'false', kind: 'invalid' }],
            messages: [{ from: 'ui', to: 'ghost', text: 'Call()', reply: 'false' }],
            scannedAt: '2026-12-20',
        }, null, 2));
        const invalidResult = validateProject(fixture);
        assert.ok(invalidResult.errors.some(error => error.msg.includes('participants')));
        assert.ok(invalidResult.errors.some(error => error.msg.includes('reply must be a boolean')));
        assert.ok(invalidResult.errors.some(error => error.msg.includes('focal must be a boolean')));
        assert.ok(invalidResult.errors.some(error => error.msg.includes('kind must be one of')));
    }
    finally
    {
        server.close();
        fs.rmSync(fixture, { recursive: true, force: true });
    }
}

async function main()
{
    testPathContainment();
    testWindowsEditorCommands();
    testValidatorStrictness();
    testPackageVersionMaterialsAndBom();
    testDemoExampleMap();
    testThemeWcagContrastAndI18nParity();
    await testSequenceBudgetsAndHtmlExport();
    await testScannerQueryWatchAndStale();
    await testStalenessHashesPaginationAndExport();
    testInstallerManagedCopy();
    console.log('smoke tests passed');
}

main();
