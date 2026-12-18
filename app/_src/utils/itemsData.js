import fs from 'fs/promises';
import path from 'path';

let cache = null;
let cacheKey = null;
let rawCache = null;
let rawCacheKey = null;
let skillsCache = null;
let skillsCacheKey = null;
let czCache = null;
let czCacheKey = null;
let historyCache = null;
let historyCacheKey = null;
let classHistoryCache = null;
let classHistoryCacheKey = null;
let runestoneHistoryCache = null;
let runestoneHistoryCacheKey = null;

async function readJson(segments) {
    const filePath = path.join(process.cwd(), 'public', ...segments);
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
}

// A data file that cannot be read (interrupted deploy, corrupt write, disk
// problem) must not take a whole page or API route down with a thrown
// exception. The getters below log the failure and fall back to the last
// parsed copy (stale but working); the auxiliary files (skills, CZ,
// histories) fall back to null when nothing was parsed yet, so callers can
// degrade instead of crashing.
function logDataError(segments, error) {
    const reason = error && error.message ? error.message : error;
    console.error(`[data] failed to read public/${segments.join('/')}: ${reason}`);
}

function isMissingFile(error) {
    return Boolean(error) && error.code === 'ENOENT';
}

function processItemData(itemData, extras) {
    // hardcoded exemption for Truest North
    for (let i = 1; i <= 4; i++) {
        itemData['Truest North-' + i] = itemData['Truest North-' + i + ' (compass)'];
        delete itemData['Truest North-' + i + ' (compass)'];
        delete itemData['Truest North-' + i + ' (shears)'];
    }

    // hardcoded exemption for Carcano 91/38
    itemData['Carcano 9138'] = itemData['Carcano 91/38'];
    delete itemData['Carcano 91/38'];

    // hardcoded exemption: the API classifies 3-D Glasses as Misc, but it is a helmet
    for (const item in itemData) {
        if (itemData[item].name === '3-D Glasses') {
            itemData[item].type = 'Helmet';
        }
    }

    // Add OTM extra info based on item's name
    // (so that it gets copied the same to each masterwork level)
    for (const item in itemData) {
        const itemStats = itemData[item];
        // Extras
        if (extras[itemStats.name]) {
            itemData[item].extras = extras[itemStats.name];
        }
        // alch bag (must run before exalted)
        if (itemStats.stats.alchemical_utensil) {
            try {
                itemData[item].type = 'Alchemist Bag';
                delete itemData[item].stats.alchemical_utensil;
            } catch (e) {
                console.log(item);
            }
        }
        // Exalted
        if (itemStats.masterwork) {
            // If an item with the base, non-masterwork name exists, as a key.
            // Match the item's type too: an unrelated item can share the same
            // display name (for example the Written Book "Oblivion" and the
            // Scythe "Oblivion"), and must not turn the other item into EX.
            const baseItem = itemData[itemStats.name];
            if (baseItem && baseItem.type === itemStats.type && baseItem.base_item === itemStats.base_item) {
                // Modify its name to have an "EX" at the start
                const exName = `EX ${itemStats.name}`;
                const mwExName = `${exName}-${itemData[item].masterwork}`;
                itemData[mwExName] = itemData[item];
                itemData[mwExName].name = exName;
                delete itemData[item];
                continue;
            }
        }
        if (itemStats.location == 'Skr') {
            itemData[item].location = "Silver Knight's Remnants";
        }
        switch (itemStats.location) {
            case 'Skr':
                itemData[item].location = "Silver Knight's Remnants";
                break;
            case 'SKT':
                itemData[item].location = "Silver Knight's Tomb";
                break;
            case 'Overworld3':
                itemData[item].location = "Architect's Ring Overworld";
                break;
        }
    }

    return itemData;
}

// The builder never shows the raw MM lore or release status fields, and those
// two make up a large part of the item database payload. Strip them once per
// parsed itemData object before sending the data to the builder.
let builderItemCache = null;
let builderItemCacheSource = null;
export function trimItemDataForBuilder(itemData) {
    if (builderItemCacheSource === itemData && builderItemCache) return builderItemCache;
    const trimmed = {};
    for (const key of Object.keys(itemData)) {
        const { mmlore, release_status, ...rest } = itemData[key];
        trimmed[key] = rest;
    }
    builderItemCacheSource = itemData;
    builderItemCache = trimmed;
    return trimmed;
}

// Reads and processes items.json once, caching by file mtime.
// items.json is ~13.5MB so re-parsing on every request is expensive.
export async function getItemData() {
    const itemsPath = path.join(process.cwd(), 'public', 'items', 'items.json');
    const extrasPath = path.join(process.cwd(), 'public', 'items', 'extras.json');
    try {
        const [itemsStat, extrasStat] = await Promise.all([fs.stat(itemsPath), fs.stat(extrasPath)]);
        const key = itemsStat.mtimeMs + ':' + extrasStat.mtimeMs;

        if (cache && cacheKey === key) return cache;

        const [items, extras] = await Promise.all([
            readJson(['items', 'items.json']),
            readJson(['items', 'extras.json']),
        ]);

        cache = processItemData(items, extras);
        cacheKey = key;
        return cache;
    } catch (error) {
        logDataError(['items', 'items.json'], error);
        // Serve the last good parse if there is one; only a cold start with a
        // broken file has nothing to offer (the error boundary explains it).
        if (cache) return cache;
        throw error;
    }
}

// Raw, unprocessed items.json (cached). Used by the coverage checker.
export async function getRawItems() {
    const itemsPath = path.join(process.cwd(), 'public', 'items', 'items.json');
    try {
        const stat = await fs.stat(itemsPath);
        const key = stat.mtimeMs;

        if (rawCache && rawCacheKey === key) return rawCache;

        rawCache = await readJson(['items', 'items.json']);
        rawCacheKey = key;
        return rawCache;
    } catch (error) {
        logDataError(['items', 'items.json'], error);
        if (rawCache) return rawCache;
        throw error;
    }
}

// Class skills from the Monumenta API (cached). Used by the builder.
export async function getSkillsData() {
    const skillsPath = path.join(process.cwd(), 'public', 'items', 'skills.json');
    try {
        const stat = await fs.stat(skillsPath);
        const key = stat.mtimeMs;

        if (skillsCache && skillsCacheKey === key) return skillsCache;

        skillsCache = await readJson(['items', 'skills.json']);
        skillsCacheKey = key;
        return skillsCache;
    } catch (error) {
        logDataError(['items', 'skills.json'], error);
        return skillsCache; // stale copy, or null when nothing was parsed yet
    }
}

// Celestial Zenith / Darkest Depths ability trees (cached). Used by the builder.
export async function getCzData() {
    const czPath = path.join(process.cwd(), 'public', 'items', 'czAbilities.json');
    try {
        const stat = await fs.stat(czPath);
        const key = stat.mtimeMs;

        if (czCache && czCacheKey === key) return czCache;

        czCache = await readJson(['items', 'czAbilities.json']);
        czCacheKey = key;
        return czCache;
    } catch (error) {
        logDataError(['items', 'czAbilities.json'], error);
        return czCache; // stale copy, or null when nothing was parsed yet
    }
}

// Item stat change archive (public/items/item-history.json), written by
// scripts/update-items.mjs whenever an item dump is imported. Returns null
// when no archive has been recorded yet. Cached by file mtime like the rest.
export async function getItemHistory() {
    const historyPath = path.join(process.cwd(), 'public', 'items', 'item-history.json');
    try {
        const stat = await fs.stat(historyPath);
        const key = stat.mtimeMs;

        if (historyCache && historyCacheKey === key) return historyCache;

        historyCache = await readJson(['items', 'item-history.json']);
        historyCacheKey = key;
        return historyCache;
    } catch (error) {
        if (!isMissingFile(error)) logDataError(['items', 'item-history.json'], error);
        return historyCache; // no archive yet, or the last one that parsed
    }
}

// Class/skill/spec change archive (public/items/class-history.json), written
// by scripts/update-classes.mjs (and by the weekly item update, which also
// refreshes class data). Returns null until the first run records something.
export async function getClassHistory() {
    const historyPath = path.join(process.cwd(), 'public', 'items', 'class-history.json');
    try {
        const stat = await fs.stat(historyPath);
        const key = stat.mtimeMs;

        if (classHistoryCache && classHistoryCacheKey === key) return classHistoryCache;

        classHistoryCache = await readJson(['items', 'class-history.json']);
        classHistoryCacheKey = key;
        return classHistoryCache;
    } catch (error) {
        if (!isMissingFile(error)) logDataError(['items', 'class-history.json'], error);
        return classHistoryCache; // no archive yet, or the last one that parsed
    }
}

// Runestone card change archive (public/items/runestone-history.json), written
// by scripts/update-runestones.mjs and the weekly item update. Returns null
// until a baseline/history file exists.
export async function getRunestoneHistory() {
    const historyPath = path.join(process.cwd(), 'public', 'items', 'runestone-history.json');
    try {
        const stat = await fs.stat(historyPath);
        const key = stat.mtimeMs;

        if (runestoneHistoryCache && runestoneHistoryCacheKey === key) return runestoneHistoryCache;

        runestoneHistoryCache = await readJson(['items', 'runestone-history.json']);
        runestoneHistoryCacheKey = key;
        return runestoneHistoryCache;
    } catch (error) {
        if (!isMissingFile(error)) logDataError(['items', 'runestone-history.json'], error);
        return runestoneHistoryCache;
    }
}

// Content versions for the client-side data endpoints. The files are replaced
// wholesale on data updates, so their mtimes identify the content: pages pass
// the version into the (immutably cached) URLs, and the browser only fetches
// the big files again once the data actually changes.
export async function getItemDataVersion() {
    const itemsPath = path.join(process.cwd(), 'public', 'items', 'items.json');
    const extrasPath = path.join(process.cwd(), 'public', 'items', 'extras.json');
    try {
        const [itemsStat, extrasStat] = await Promise.all([fs.stat(itemsPath), fs.stat(extrasPath)]);
        return `${Math.floor(itemsStat.mtimeMs)}-${Math.floor(extrasStat.mtimeMs)}`;
    } catch (error) {
        logDataError(['items', 'items.json'], error);
        return 'none';
    }
}

export async function getHistoryVersion() {
    const historyPath = path.join(process.cwd(), 'public', 'items', 'item-history.json');
    try {
        const stat = await fs.stat(historyPath);
        return String(Math.floor(stat.mtimeMs));
    } catch (err) {
        return 'none';
    }
}

export async function getClassHistoryVersion() {
    const historyPath = path.join(process.cwd(), 'public', 'items', 'class-history.json');
    try {
        const stat = await fs.stat(historyPath);
        return String(Math.floor(stat.mtimeMs));
    } catch (err) {
        return 'none';
    }
}

export async function getRunestoneHistoryVersion() {
    const historyPath = path.join(process.cwd(), 'public', 'items', 'runestone-history.json');
    try {
        const stat = await fs.stat(historyPath);
        return String(Math.floor(stat.mtimeMs));
    } catch (err) {
        return 'none';
    }
}

export async function getSkillsVersion() {
    const skillsPath = path.join(process.cwd(), 'public', 'items', 'skills.json');
    try {
        const stat = await fs.stat(skillsPath);
        return String(Math.floor(stat.mtimeMs));
    } catch (err) {
        return 'none';
    }
}

export async function getCzVersion() {
    const czPath = path.join(process.cwd(), 'public', 'items', 'czAbilities.json');
    try {
        const stat = await fs.stat(czPath);
        return String(Math.floor(stat.mtimeMs));
    } catch (err) {
        return 'none';
    }
}
