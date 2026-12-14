#!/usr/bin/env node
// Makes the skill available to the AI coding tools found on this machine by linking the
// skills/curious/ folder into each tool's skills directory. Nothing is copied, so `git pull` here updates every tool.
//
// Usage:
//   node install.mjs              link into every tool that is installed
//   node install.mjs --dir <path> link into one more skills directory (any other tool)
//   node install.mjs --copy       copy instead of linking
//   node install.mjs --remove     remove the links this script made
//   node install.mjs --dry-run    only print what would happen
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.join(REPOSITORY, 'skills', 'curious'); // the skill is this one folder
const NAME = /^name:\s*(\S+)/m.exec(fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8'))[1];
const MANAGED_MARKER = '.curious-managed';
const PLUGIN_FILES = ['plugin.json', 'README.md'];

function home(...parts)
{
    return path.join(os.homedir(), ...parts);
}

// Where each tool looks for user-level skills or plugins, and how to tell it is installed.
const TOOLS = [
    {
        tool: 'Claude Code',
        destinationDir: home('.claude', 'skills'),
        source: SKILL,
        installed: [home('.claude')],
    },
    {
        tool: 'Codex, Gemini CLI and other tools that read ~/.agents',
        destinationDir: home('.agents', 'skills'),
        source: SKILL,
        installed: [home('.agents'), home('.codex')],
    },
    {
        tool: 'Google Antigravity (plugin)',
        destinationDir: home('.gemini', 'config', 'plugins'),
        source: REPOSITORY,
        isPluginBundle: true,
        legacyLink: home('.gemini', 'config', 'skills', NAME),
        installed: [home('.gemini')],
    },
];

const args = process.argv.slice(2);
const isRemoving = args.includes('--remove');
const isCopying = args.includes('--copy');
const isDryRun = args.includes('--dry-run');

/** Is this path a link that points at our source folder? Only such links are ever removed. */
function isOurLink(destination, source)
{
    try
    {
        if (!fs.lstatSync(destination).isSymbolicLink())
        {
            return false;
        }
        return fs.realpathSync(destination) === fs.realpathSync(source);
    }
    catch
    {
        return false; // nothing at this path
    }
}

/** Is this directory a managed copy created by this installer? */
function isManagedCopy(destination)
{
    try
    {
        const isDir = !fs.lstatSync(destination).isSymbolicLink() && fs.statSync(destination).isDirectory();
        return isDir && fs.existsSync(path.join(destination, MANAGED_MARKER));
    }
    catch
    {
        return false;
    }
}

/** Every installed tool, plus the folder given with --dir. */
function findTargets()
{
    const targets = TOOLS.filter(tool => tool.installed.some(folder => fs.existsSync(folder)));

    const dirFlag = args.indexOf('--dir');
    if (dirFlag >= 0)
    {
        targets.push({
            tool: 'custom directory',
            destinationDir: path.resolve(args[dirFlag + 1] || ''),
            source: SKILL,
        });
    }
    return targets;
}

/** Copying leaves out .git and node_modules folders. */
function isCopyableFile(source)
{
    const isGit = source.includes(`${path.sep}.git`);
    const isModules = source.includes(`${path.sep}node_modules`);
    return !isGit && !isModules;
}

/** Copies only the plugin manifest, README, and skills/curious folder into a real directory. */
function copyPluginBundle(destination)
{
    fs.rmSync(destination, { recursive: true, force: true });
    fs.mkdirSync(path.join(destination, 'skills'), { recursive: true });
    for (const file of PLUGIN_FILES)
    {
        const sourceFile = path.join(REPOSITORY, file);
        if (fs.existsSync(sourceFile))
        {
            fs.copyFileSync(sourceFile, path.join(destination, file));
        }
    }
    fs.cpSync(SKILL, path.join(destination, 'skills', NAME), { recursive: true, filter: isCopyableFile });
    fs.writeFileSync(path.join(destination, MANAGED_MARKER), `${fs.realpathSync(REPOSITORY)}\n`);
}

/** Copies a standalone skill directory and writes a managed marker so re-installs and --remove recognize it. */
function copySkillFolder(source, destination)
{
    fs.rmSync(destination, { recursive: true, force: true });
    fs.cpSync(source, destination, { recursive: true, filter: isCopyableFile });
    fs.writeFileSync(path.join(destination, MANAGED_MARKER), `${fs.realpathSync(source)}\n`);
}

/** Returns one word for the report: what happened at this destination. */
function install(target, destination)
{
    // Avoid duplicate discovery if an older installer linked the loose skill into Antigravity.
    if (target.legacyLink && isOurLink(target.legacyLink, SKILL))
    {
        if (!isDryRun)
        {
            fs.rmSync(target.legacyLink);
        }
    }

    // Antigravity's plugin scanner ignores symlinks/junctions on Windows, so install as a real directory.
    if (target.isPluginBundle)
    {
        const isManaged = isManagedCopy(destination);
        const isOwned = isManaged || isOurLink(destination, target.source);
        if (fs.existsSync(destination) && !isOwned)
        {
            return 'exists';
        }
        if (!isDryRun)
        {
            fs.mkdirSync(target.destinationDir, { recursive: true });
            copyPluginBundle(destination);
        }
        return isManaged ? 'updated' : 'installed';
    }

    const isManaged = isManagedCopy(destination);
    const isLinked = isOurLink(destination, target.source);
    const isOwned = isManaged || isLinked;
    if (!isCopying && isLinked)
    {
        return 'ready';
    }
    if (fs.existsSync(destination) && !isOwned)
    {
        return 'exists'; // someone else's folder or an unmanaged copy: never overwritten
    }

    if (!isDryRun)
    {
        fs.mkdirSync(target.destinationDir, { recursive: true });
        if (isCopying)
        {
            copySkillFolder(target.source, destination);
        }
        else
        {
            if (isManaged)
            {
                fs.rmSync(destination, { recursive: true, force: true });
            }
            try
            {
                fs.symlinkSync(target.source, destination, 'junction'); // a junction needs no admin rights on Windows
            }
            catch
            {
                // Fallback when junctions are unsupported (for example on a network share or FAT volume).
                copySkillFolder(target.source, destination);
                return isManaged ? 'updated' : 'copied';
            }
        }
    }
    if (isCopying)
    {
        return isManaged ? 'updated' : 'copied';
    }
    return 'linked';
}

function remove(target, destination)
{
    let isRemoved = false;
    if (target.legacyLink && isOurLink(target.legacyLink, SKILL))
    {
        if (!isDryRun)
        {
            fs.rmSync(target.legacyLink);
        }
        isRemoved = true;
    }

    if (isOurLink(destination, target.source))
    {
        if (!isDryRun)
        {
            fs.rmSync(destination);
        }
        isRemoved = true;
    }
    else if (isManagedCopy(destination))
    {
        if (!isDryRun)
        {
            fs.rmSync(destination, { recursive: true, force: true });
        }
        isRemoved = true;
    }
    return isRemoved ? 'removed' : 'skipped';
}

function main()
{
    const targets = findTargets();
    if (targets.length === 0)
    {
        console.log('No supported tool found. Pass --dir <its skills directory> to install anyway.');
    }

    for (const target of targets)
    {
        const destination = path.join(target.destinationDir, NAME);
        const result = isRemoving ? remove(target, destination) : install(target, destination);
        console.log(`${result.padEnd(9)} ${destination}  (${target.tool})`);
    }

    if (!isRemoving)
    {
        console.log(`\nOpen a new session in your project and ask for /${NAME}.`);
    }
}

main();
