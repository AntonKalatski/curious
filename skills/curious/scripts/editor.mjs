// Which command opens a file in the developer's editor, and which one reveals it in the file manager.
// A command is returned as [program, args]; run it without a shell (execFile).
//
// The editor is, in this order:
//   1. "editor" from .curious/config.json, if set;
//   2. the one chosen in Unity (Preferences > External Tools > External Script Editor);
//   3. the system default application for the file.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const UNITY_PREFS_MAC = 'com.unity3d.UnityEditor5.x';
const UNITY_PREFS_WIN = 'HKCU\\Software\\Unity Technologies\\Unity Editor 5.x';
const WIN_BATCH_EXTENSION = /\.(cmd|bat)$/i;
const WIN_SHELL_META = /[&|<>^%"\r\n]/;
const WIN_VSCODE_EXECUTABLES = {
    code: 'Code.exe',
    cursor: 'Cursor.exe',
    windsurf: 'Windsurf.exe',
    codium: 'VSCodium.exe',
};

/** Unity stores EditorPrefs in the registry as "<key>_h<hash>  REG_BINARY  <utf-8 bytes in hex>". */
export function parseUnityRegistry(output)
{
    const match = /kScriptsDefaultApp_h\d+\s+REG_BINARY\s+([0-9A-Fa-f]+)/.exec(output || '');
    if (!match)
    {
        return '';
    }
    return Buffer.from(match[1], 'hex').toString('utf8').replace(/\0+$/, '');
}

function readOutput(program, args)
{
    return execFileSync(program, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

/** Path of the script editor chosen in Unity, or '' when it cannot be read. */
function unityEditorApp(platform)
{
    try
    {
        if (platform === 'darwin')
        {
            return readOutput('defaults', ['read', UNITY_PREFS_MAC, 'kScriptsDefaultApp']).trim();
        }
        if (platform === 'win32')
        {
            return parseUnityRegistry(readOutput('reg', ['query', UNITY_PREFS_WIN]));
        }
    }
    catch
    {
        // Unity is not installed, or the value is not set.
    }

    // ponytail: on Linux Unity keeps prefs in ~/.config/unity3d/prefs (XML, base64). Not read here;
    // set "editor" in .curious/config.json to get go-to-line on Linux.
    return '';
}

/** Editors are grouped by how they take "open this file at this line". */
function editorFamily(app, platform = process.platform)
{
    const pathLib = platform === 'win32' ? path.win32 : path;
    const name = pathLib.basename(app).toLowerCase();
    if (/rider|idea|fleet/.test(name))
    {
        return 'jetbrains';
    }
    if (/devenv/.test(name) || /visual studio(?! code)/.test(name))
    {
        return 'visualstudio';
    }
    if (/code|cursor|windsurf|codium/.test(name))
    {
        return 'vscode';
    }
    if (/sublime|subl/.test(name))
    {
        return 'sublime';
    }
    if (/\bzed\b|^zed/.test(name))
    {
        return 'zed';
    }
    return 'other';
}

/** Command-line arguments that open the file at the line, for each family. */
function lineArgs(family, file, line)
{
    switch (family)
    {
        case 'jetbrains':
            return ['--line', String(line), file];
        case 'vscode':
            return ['-g', `${file}:${line}`];
        case 'sublime':
        case 'zed':
            return [`${file}:${line}`];
        case 'visualstudio':
            return ['/Edit', file, '/Command', `Edit.GoTo ${line}`];
        default:
            return [file]; // unknown editor: open the file, no line
    }
}

/** VS Code and its relatives name their launcher after the product. */
function vscodeLauncherName(app)
{
    const name = path.basename(app).toLowerCase();
    for (const product of ['cursor', 'windsurf', 'codium'])
    {
        if (name.includes(product))
        {
            return product;
        }
    }
    return 'code';
}

/** On macOS an editor is an .app bundle; some families ship a command-line launcher inside it. */
function macLauncher(app, family)
{
    switch (family)
    {
        case 'vscode':
            return path.join(app, 'Contents', 'Resources', 'app', 'bin', vscodeLauncherName(app));
        case 'sublime':
            return path.join(app, 'Contents', 'SharedSupport', 'bin', 'subl');
        case 'zed':
            return path.join(app, 'Contents', 'MacOS', 'cli');
        default:
            return null;
    }
}

function macCommand(app, family, file, line, exists)
{
    const args = lineArgs(family, file, line);
    const launcher = macLauncher(app, family);
    if (launcher && exists(launcher))
    {
        return [launcher, args];
    }

    // These two take no line through "open": the file is opened without one.
    if (family === 'other' || family === 'visualstudio')
    {
        return ['open', ['-a', app, file]];
    }
    return ['open', ['-na', app, '--args', ...args]];
}

/** Command from config: a string "code -g {path}:{line}" or an array ["rider", "--line", "{line}", "{path}"]. */
function fromTemplate(template, file, line)
{
    // ponytail: a string is split on spaces. Ceiling: a program path with a space; use the array form for that.
    const parts = Array.isArray(template) ? template : String(template).trim().split(/\s+/);
    const filled = parts.map(part => part.replaceAll('{path}', file).replaceAll('{line}', String(line)));
    const [program, ...args] = filled;
    return [program, args];
}

/** The system default application for the file; it takes no line. */
function defaultCommand(platform, file)
{
    if (platform === 'darwin')
    {
        return ['open', [file]];
    }
    if (platform === 'win32')
    {
        return ['explorer', [file]];
    }
    return ['xdg-open', [file]];
}

/** On Windows, Node's execFile rejects .cmd/.bat launchers without cmd.exe. Prefer the real .exe when next to bin/. */
function windowsCommand(program, args, exists)
{
    if (!WIN_BATCH_EXTENSION.test(program))
    {
        return [program, args];
    }

    // Use path.win32 so Windows paths parse identically when tested on Linux or macOS.
    const ext = path.win32.extname(program);
    const baseName = path.win32.basename(program, ext).toLowerCase();
    const exeName = WIN_VSCODE_EXECUTABLES[baseName];
    if (exeName)
    {
        const candidate = path.win32.resolve(path.win32.dirname(program), '..', exeName);
        if (exists(candidate))
        {
            return [candidate, args];
        }
    }

    const allParts = [program, ...args];
    const hasUnsafeChar = allParts.some(part => WIN_SHELL_META.test(part));
    if (hasUnsafeChar)
    {
        throw new Error(`refusing to invoke batch launcher with shell-special characters: ${program}`);
    }
    return ['cmd.exe', ['/d', '/s', '/c', program, ...args]];
}

/**
 * The command that opens a file at a line in the editor.
 * env is for checks without a real machine: { platform, app, exists }.
 * app === undefined means "ask Unity"; app === '' means "Unity has nothing set".
 */
export function editorCommand(file, line, config = {}, env = {})
{
    const platform = env.platform || process.platform;
    const exists = env.exists || fs.existsSync;
    const targetLine = line > 0 ? line : 1;

    if (config.editor)
    {
        const [program, args] = fromTemplate(config.editor, file, targetLine);
        return platform === 'win32' ? windowsCommand(program, args, exists) : [program, args];
    }

    const app = env.app ?? unityEditorApp(platform);
    if (!app)
    {
        return defaultCommand(platform, file);
    }

    const family = editorFamily(app, platform);
    if (platform === 'darwin')
    {
        return macCommand(app, family, file, targetLine, exists);
    }

    const args = lineArgs(family, file, targetLine);
    return platform === 'win32' ? windowsCommand(app, args, exists) : [app, args];
}

/** The command that shows a file in the file manager. */
export function revealCommand(file, platform = process.platform)
{
    if (platform === 'darwin')
    {
        return ['open', ['-R', file]];
    }
    if (platform === 'win32')
    {
        return ['explorer', [`/select,${file}`]];
    }
    return ['xdg-open', [path.dirname(file)]];
}
