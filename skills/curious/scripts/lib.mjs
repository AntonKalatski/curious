// Shared helpers for the scripts: file walking, Unity project lookup, safe paths, git, hashing.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Folders that Unity and build tools generate: never read.
const SKIPPED_FOLDERS = new Set([
    'Library', 'Temp', 'Logs', 'obj', 'Obj', 'node_modules', 'UserSettings', 'Build', 'Builds',
]);

/**
 * True when the file with this import.meta.url is the script the user started, not an import.
 * Both sides are resolved to real paths: the skill is usually installed as a link, and the path
 * typed on the command line then differs from the path the module was loaded from.
 */
export function isMain(metaUrl)
{
    const startedScript = process.argv[1];
    if (!startedScript)
    {
        return false;
    }

    try
    {
        return fs.realpathSync(startedScript) === fs.realpathSync(fileURLToPath(metaUrl));
    }
    catch
    {
        return false;
    }
}

/** The project root from the command line, or the current folder. Exits with a clear message if it is not a folder. */
export function projectRoot(argument)
{
    const root = path.resolve(argument || process.cwd());
    const isFolder = fs.existsSync(root) && fs.statSync(root).isDirectory();
    if (!isFolder)
    {
        console.error(`Not a folder: ${root}\nPass the project root as the first argument.`);
        process.exit(1);
    }

    return root;
}

/** Strips a single leading UTF-8 BOM if present (common in Unity/Windows files). */
function stripBom(text)
{
    return text.startsWith('\uFEFF') ? text.slice(1) : text;
}

/** File text as lines, with leading BOM and Windows line endings removed. */
export function readLines(file)
{
    return stripBom(fs.readFileSync(file, 'utf8')).split(/\r?\n/);
}

/** Parses a JSON file, tolerating a single leading UTF-8 BOM and naming the file on failure. */
export function readJson(file)
{
    const text = stripBom(fs.readFileSync(file, 'utf8'));
    try
    {
        return JSON.parse(text);
    }
    catch (problem)
    {
        throw new Error(`invalid JSON in ${file}: ${problem.message}`);
    }
}

/** SHA-256 hex digest of a file's raw bytes, or null if the file cannot be read. */
export function fileHash(file)
{
    try
    {
        return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    }
    catch
    {
        return null;
    }
}

/** Async SHA-256 hex digest of a file's raw bytes, or null if the file cannot be read. */
export async function fileHashAsync(file)
{
    try
    {
        const bytes = await fs.promises.readFile(file);
        return crypto.createHash('sha256').update(bytes).digest('hex');
    }
    catch
    {
        return null;
    }
}

/** The folder where the maps of a project are kept. */
export function curiousDir(root)
{
    return path.join(root, '.curious');
}

/** Every file under a folder, skipping generated folders and hidden entries. */
export function* walk(folder)
{
    for (const entry of fs.readdirSync(folder, { withFileTypes: true }))
    {
        const isHidden = entry.name.startsWith('.');
        if (isHidden || SKIPPED_FOLDERS.has(entry.name))
        {
            continue;
        }

        const entryPath = path.join(folder, entry.name);
        if (entry.isDirectory())
        {
            yield* walk(entryPath);
        }
        else if (entry.isFile())
        {
            yield entryPath;
        }
    }
}

function isUnityProject(folder)
{
    const hasAssets = fs.existsSync(path.join(folder, 'Assets'));
    const hasManifest = fs.existsSync(path.join(folder, 'Packages', 'manifest.json'));
    return hasAssets && hasManifest;
}

/** A Unity project is the root, or a first-level folder, that has Assets and Packages/manifest.json. */
export function findUnityRoot(root)
{
    if (isUnityProject(root))
    {
        return root;
    }

    for (const entry of fs.readdirSync(root, { withFileTypes: true }))
    {
        const isVisibleFolder = entry.isDirectory() && !entry.name.startsWith('.');
        const folder = path.join(root, entry.name);
        if (isVisibleFolder && isUnityProject(folder))
        {
            return folder;
        }
    }

    return null;
}

/** Path relative to the project root, always with forward slashes. */
export function rel(root, target)
{
    return path.relative(root, target).split(path.sep).join('/');
}

/** The path with links resolved; a path that does not exist yet is only made absolute. */
function realPath(target)
{
    if (!fs.existsSync(target))
    {
        return path.resolve(target);
    }
    const resolveReal = fs.realpathSync.native || fs.realpathSync;
    return resolveReal(target);
}

/**
 * Absolute path if target is inside root, otherwise null.
 * Links are resolved so that a link pointing outside cannot bypass the check.
 */
export function inside(root, target)
{
    const isText = typeof target === 'string' && target !== '';
    if (!isText || target.includes('\0'))
    {
        return null;
    }

    const base = realPath(root);
    const absolute = realPath(path.resolve(base, target));
    const relative = path.relative(base, absolute);
    const isEscaping = relative === '..' || relative.startsWith(`..${path.sep}`);
    const isOutside = isEscaping || path.isAbsolute(relative);
    return isOutside ? null : absolute;
}

/** Same folder? Windows paths differ in slashes and letter case, so they are compared normalized. */
export function samePath(first, second)
{
    return normalizedPath(first) === normalizedPath(second);
}

function normalizedPath(folder)
{
    const resolved = path.resolve(folder);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** Runs git in the project and returns what it printed. Throws when git fails. */
function git(root, args)
{
    const options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] };
    return execFileSync('git', ['-C', root, ...args], options).trim();
}

function isIgnoredByGit(root)
{
    try
    {
        git(root, ['check-ignore', '-q', '.curious/']);
        return true;
    }
    catch
    {
        return false; // git exits with an error when the path is not ignored
    }
}

function isHidingTurnedOff(root)
{
    try
    {
        return readJson(path.join(curiousDir(root), 'config.json')).hideFromGit === false;
    }
    catch
    {
        return false; // no config: hide
    }
}

const EXCLUDE_MARKER = '# curious maps: local only';
const EXCLUDE_BLOCK = `\n${EXCLUDE_MARKER}\n/.curious/\n`;

/** Removes only the exact exclude block previously added by Curious, leaving all other rules untouched. */
function removeCuriousExclude(excludeFile)
{
    if (!fs.existsSync(excludeFile))
    {
        return false;
    }
    const content = fs.readFileSync(excludeFile, 'utf8');
    const pattern = /\r?\n?# curious maps: local only\r?\n\/\.curious\/\r?\n?/g;
    const updated = content.replace(pattern, '\n');
    if (updated === content)
    {
        return false;
    }
    fs.writeFileSync(excludeFile, updated.replace(/^\n+/, ''));
    return true;
}

/**
 * Keeps .curious/ out of commits without touching the repository: adds it to .git/info/exclude,
 * which is local to this machine and never committed. When config.json sets "hideFromGit": false,
 * removes only the block Curious previously added. Returns true when it added the line.
 */
export function hideFromGit(root)
{
    try
    {
        const repositoryRoot = git(root, ['rev-parse', '--show-toplevel']);
        const isRepositoryRoot = samePath(repositoryRoot, fs.realpathSync(root));
        if (!isRepositoryRoot)
        {
            return false;
        }

        const excludeFile = path.resolve(root, git(root, ['rev-parse', '--git-path', 'info/exclude']));
        if (isHidingTurnedOff(root))
        {
            removeCuriousExclude(excludeFile);
            return false;
        }
        if (isIgnoredByGit(root))
        {
            return false;
        }

        fs.mkdirSync(path.dirname(excludeFile), { recursive: true });
        fs.appendFileSync(excludeFile, EXCLUDE_BLOCK);
        return true;
    }
    catch
    {
        return false; // not a git repository, or git is not installed
    }
}
