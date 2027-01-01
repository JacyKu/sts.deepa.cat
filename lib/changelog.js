import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

export const CHANGELOG_SECTIONS = ['Added', 'Changed', 'Fixed', 'Removed'];
const HIDDEN_SECTIONS = new Set(['changelog', 'technical']);
const CHANGELOG_DIR = path.join(process.cwd(), 'changelog');
// STS dev versions look like `2-dev.7`, while releases look like `1.6.1`.
const VERSION_RE = /^\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z._-]+)?$/;

function scalar(value) {
    const trimmed = String(value || '').trim();
    if (
        trimmed.length >= 2 &&
        ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
            (trimmed.startsWith("'") && trimmed.endsWith("'")))
    ) {
        return trimmed.slice(1, -1);
    }
    return trimmed;
}

function parseItem(text) {
    const match = /^\*\*(.+?)\*\*\s*[-–—:]\s*(.*)$/.exec(text);
    if (!match) return { lead: '', text };
    return { lead: match[1].trim(), text: match[2].trim() };
}

function parseVersionParts(value) {
    const clean = String(value || '').replace(/^v/i, '');
    const dash = clean.indexOf('-');
    const core = dash === -1 ? clean : clean.slice(0, dash);
    const prerelease = dash === -1 ? '' : clean.slice(dash + 1);
    const numeric = core.split('.').map((part) => parseInt(part, 10) || 0);
    while (numeric.length < 3) numeric.push(0);
    return { numeric, prerelease };
}

export function compareVersions(a, b) {
    const left = parseVersionParts(a);
    const right = parseVersionParts(b);
    for (let i = 0; i < 3; i += 1) {
        if (left.numeric[i] !== right.numeric[i]) return left.numeric[i] - right.numeric[i];
    }
    if (!left.prerelease && !right.prerelease) return 0;
    if (!left.prerelease) return 1;
    if (!right.prerelease) return -1;
    return left.prerelease.localeCompare(right.prerelease, undefined, {
        numeric: true,
        sensitivity: 'base',
    });
}

export function normalizeVersion(version) {
    const normalized = String(version || '').trim().replace(/^v/i, '');
    if (!VERSION_RE.test(normalized)) {
        throw new Error(`Invalid changelog version: ${version}`);
    }
    return normalized;
}

function normalizeVersionSafe(version) {
    try {
        return normalizeVersion(version);
    } catch {
        return String(version || '0.0.0').trim().replace(/^v/i, '') || '0.0.0';
    }
}

export function parseChangelogMarkdown(markdown, fallbackId = '') {
    const source = String(markdown || '')
        .replace(/\r\n?/g, '\n')
        .replace(/<!--[\s\S]*?-->/g, '');
    const meta = {};
    let body = source;
    const frontmatter = /^---\n([\s\S]*?)\n---\n?/.exec(source);
    if (frontmatter) {
        for (const line of frontmatter[1].split('\n')) {
            const colon = line.indexOf(':');
            if (colon === -1) continue;
            const key = line.slice(0, colon).trim().toLowerCase();
            const value = scalar(line.slice(colon + 1));
            if (key) meta[key] = value;
        }
        body = source.slice(frontmatter[0].length);
    }

    let title = '';
    const summary = [];
    const sections = [];
    let currentSection = null;
    let currentItem = null;

    const pushItem = () => {
        if (!currentSection || !currentItem) {
            currentItem = null;
            return;
        }
        currentSection.items.push({
            lead: currentItem.lead,
            text: currentItem.text.trim(),
        });
        currentItem = null;
    };

    for (const rawLine of body.split('\n')) {
        const line = rawLine.trim();
        if (!line) {
            pushItem();
            continue;
        }
        if (!title && line.startsWith('# ')) {
            title = line.slice(2).trim();
            continue;
        }
        const heading = /^#{2,6}\s+(.+?)\s*$/.exec(line);
        if (heading) {
            pushItem();
            currentSection = { name: heading[1].trim(), items: [] };
            sections.push(currentSection);
            continue;
        }
        const bullet = /^[-*]\s+(.*)$/.exec(line);
        if (bullet) {
            pushItem();
            if (!currentSection) {
                currentSection = { name: 'Summary', items: [] };
                sections.push(currentSection);
            }
            const item = parseItem(bullet[1]);
            currentItem = { lead: item.lead, text: item.text };
            continue;
        }
        if (currentItem) {
            currentItem.text += ` ${line}`;
        } else if (currentSection) {
            currentSection.items.push({ lead: '', text: line });
        } else {
            summary.push(line);
        }
    }
    pushItem();

    const id = String(fallbackId || meta.version || '').replace(/^v/i, '');
    const version = normalizeVersionSafe(meta.version || id);
    return {
        id,
        version,
        title: title || `Spare the Sympathy - v${version}`,
        date: meta.date || '',
        from: meta.from || '',
        to: meta.to || '',
        status: (meta.status || 'released').toLowerCase(),
        summary: summary.join(' ').trim(),
        sections: sections.filter((section) => !HIDDEN_SECTIONS.has(section.name.toLowerCase())),
    };
}

export async function readChangelogEntries(section = '') {
    const dir = section ? path.join(CHANGELOG_DIR, section) : CHANGELOG_DIR;
    let entries;
    try {
        entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
        if (error && error.code === 'ENOENT') return [];
        throw error;
    }

    const parsed = [];
    for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        const file = path.join(dir, entry.name, 'README.md');
        try {
            const markdown = await readFile(file, 'utf8');
            parsed.push(parseChangelogMarkdown(markdown, entry.name));
        } catch (error) {
            if (error && error.code === 'ENOENT') continue;
            console.warn(`Failed to read changelog ${file}: ${error.message}`);
        }
    }
    return parsed.sort((a, b) => compareVersions(b.version, a.version));
}
