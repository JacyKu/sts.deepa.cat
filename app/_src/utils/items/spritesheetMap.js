import { getStsBase } from '../base';
import { setItemsheetPositions } from './spritePositions';

let spriteMapPromise = null;
let spriteMapCache = null;
let loadedVersion = null;
let loadingVersion = null;

// Check the live version at most once per full page load. The server-rendered
// meta tag already has the current version; this one-shot check only refreshes
// a tab whose assets changed while the page was cached, without polling.
let liveVersionRequest = null;

export function fetchLiveSpritesheetVersionOnce() {
    if (!liveVersionRequest) {
        liveVersionRequest = fetchLiveSpritesheetVersion();
    }
    return liveVersionRequest;
}

export function getSpritesheetAssetVersion() {
    if (typeof document === 'undefined') return '';
    return document.querySelector('meta[name="sts-spritesheet-version"]')?.getAttribute('content') || '';
}

export function getLoadedSpritesheetVersion() {
    return loadedVersion;
}

// Ask the server for the live spritesheet version once per page load.
export async function fetchLiveSpritesheetVersion() {
    try {
        const response = await fetch(getStsBase() + '/api/v2/spritesheet-version', { cache: 'no-store' });
        if (!response.ok) return '';
        const data = await response.json();
        if (typeof data?.version === 'string' || typeof data?.version === 'number') {
            return String(data.version);
        }
        return '';
    } catch {
        return '';
    }
}

export function loadItemSpriteMap(versionOverride) {
    const version = versionOverride ?? getSpritesheetAssetVersion();
    if (spriteMapCache && loadedVersion === version) {
        return Promise.resolve(spriteMapCache);
    }
    if (spriteMapPromise && loadingVersion === version) {
        return spriteMapPromise;
    }
    // The live version changed (or the requested version differs): drop the
    // old map and positions together so a page never pairs old positions with
    // a newly uploaded spritesheet.
    spriteMapPromise = null;
    spriteMapCache = null;
    loadingVersion = version;
    const suffix = version ? `?v=${encodeURIComponent(version)}` : '';
    const base = getStsBase() + '/spritesheets';
    const loadJson = (file) =>
        fetch(`${base}/${file}${suffix}`)
            .then((response) => (response.ok ? response.json() : null))
            .catch(() => null);
    spriteMapPromise = Promise.all([loadJson('itemsheet-map.json'), loadJson('itemsheet-positions.json')])
        .then(([map, positions]) => {
            if (positions && typeof positions === 'object') {
                setItemsheetPositions(positions);
            }
            spriteMapCache = map || {};
            loadedVersion = version;
            loadingVersion = null;
            return spriteMapCache;
        })
        .catch(() => {
            loadingVersion = null;
            spriteMapPromise = null;
            return {};
        });
    return spriteMapPromise;
}

export async function refreshItemSpriteMapIfChanged(liveVersion) {
    const live =
        typeof liveVersion === 'string' && liveVersion
            ? liveVersion
            : await fetchLiveSpritesheetVersionOnce();
    if (!live) return null;
    if (spriteMapCache && loadedVersion === live) return null;
    const map = await loadItemSpriteMap(live);
    return { version: live, map };
}

export function getMappedSpriteClass(map, itemName) {
    if (!map || !itemName) {
        return null;
    }
    // EX items ("EX Wand of Spring") don't have their own spritesheet entry;
    // they share the texture of the base item ("Wand of Spring").
    const base = itemName.replace(/^EX\s+/, '');
    const mapped = map[base] || map[itemName];
    if (mapped) {
        return `monumenta-${mapped}`;
    }
    // Some sprites are only catalogued under a masterwork-tier key
    // ("Judgement of the Voidstained-4"), while the item row is the plain
    // name. Fall back to the matching tier key, preferring the highest one.
    // The candidate groups are built once per map: this used to filter and
    // sort all ~6,700 map keys on every miss.
    const tierless = base.replace(/-\d+$/, '');
    const tiered = tierFallbackLookup(map).get(tierless) || [];
    for (const { key } of tiered) {
        if (key === base || key === itemName) continue;
        return `monumenta-${map[key]}`;
    }
    return null;
}

// tierless name -> its keys, highest masterwork tier first.
let tierFallbackCache = null;
let tierFallbackCacheMap = null;

function tierFallbackLookup(map) {
    if (tierFallbackCacheMap !== map) {
        const groups = new Map();
        for (const key of Object.keys(map)) {
            const tierless = key.replace(/^EX\s+/, '').replace(/-\d+$/, '');
            let list = groups.get(tierless);
            if (!list) groups.set(tierless, (list = []));
            list.push({ key, tier: tierOf(key) });
        }
        for (const list of groups.values()) list.sort((a, b) => b.tier - a.tier);
        tierFallbackCache = groups;
        tierFallbackCacheMap = map;
    }
    return tierFallbackCache;
}

// Custom items store a chosen texture token, but a later spritesheet import
// can drop tokens (renamed items, changed normalization). Check the token
// still exists before applying its class, so those items fall back to their
// name/base texture instead of rendering a wrong sheet cell.
let tokenSetCache = null;
let tokenSetCacheMap = null;

// Spritesheet tokens used to carry an 8-char hash suffix. Tokens no longer
// include it (which compresses much better); strip it so custom items saved
// with an old token still resolve to the same sprite.
const LEGACY_TOKEN_SUFFIX = /_[0-9a-f]{8}$/;

export function normalizeSpriteToken(token) {
    if (typeof token !== 'string') return token;
    return token.replace(LEGACY_TOKEN_SUFFIX, '');
}

export function isKnownSpriteToken(map, token) {
    if (!map || !token) return false;
    if (tokenSetCacheMap !== map) {
        tokenSetCache = new Set(Object.values(map));
        tokenSetCacheMap = map;
    }
    if (tokenSetCache.has(token)) return true;
    const normalized = normalizeSpriteToken(token);
    return normalized !== token && tokenSetCache.has(normalized);
}

function tierOf(name) {
    const m = /-(\d+)$/.exec(name);
    return m ? Number(m[1]) : 0;
}
