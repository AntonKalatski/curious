// Cross-platform smoke & regression tests for Curious scripts (Linux, macOS, Windows, Node 18+).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { inside, hideFromGit } from '../skills/curious/scripts/lib.mjs';
import { editorCommand } from '../skills/curious/scripts/editor.mjs';
import { validateProject } from '../skills/curious/scripts/validate.mjs';
import { createServer } from '../skills/curious/scripts/serve.mjs';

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
    }
    finally
    {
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
    assert.ok(result.index.length >= 1);
}

async function main()
{
    testPathContainment();
    testWindowsEditorCommands();
    testValidatorStrictness();
    testDemoExampleMap();
    await testScannerQueryWatchAndStale();
    testInstallerManagedCopy();
    console.log('smoke tests passed');
}

main();
