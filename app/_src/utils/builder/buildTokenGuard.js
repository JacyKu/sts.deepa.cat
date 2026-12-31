// Validation for client-supplied build tokens.
//
// The codec accepts three token shapes: plain legacy querystrings
// (`m=...&charm=...`), compressed legacy (`z:...`), and the binary format
// (`v1_...`). Only the binary format constrains what can be put in it, and
// even that carries free-form class/spec/skill/charm/stat strings, so a
// hand-crafted token can smuggle unknown items, malformed charm names (which
// crash the builder), wild stat values, or unbounded names into the database.
//
// Storage path: legacy tokens are rewritten to their sanitized form (unknown
// values are dropped, the token keeps working); a clean binary token is kept
// byte-for-byte, while a binary token the sanitizer had to trim (unresolvable
// items, spec skills captured before a respec, a stale catalog) is stored as
// that sanitized form instead of rejecting a build the mod legitimately made.
//
// Display path: stored rows may already contain junk, so the same sanitizer
// runs when a build is opened and the builder receives the sanitized token.
import fs from 'node:fs';
import path from 'node:path';
import { decodeBuildParam, getBuildItemSlots, fnv1a32 } from './buildUrlCodec';

const BINARY_PREFIX = 'v1_';

const ITEM_SHORT_KEYS = ['m', 'o', 'h', 'c', 'l', 'b'];

// Same order and defaults as the binary decoder, so a clean binary token
// rebuilds byte-for-byte and can be compared directly.
const STAT_KEYS = ['health', 'tenacity', 'vitality', 'vigor', 'focus', 'perspicacity', 'region'];
const STAT_DEFAULTS = { health: 100, tenacity: 0, vitality: 0, vigor: 0, focus: 0, perspicacity: 0, region: 3 };
const STAT_MAX = { health: 1000, tenacity: 100, vitality: 100, vigor: 100, focus: 100, perspicacity: 100, region: 3 };

const MAX_NAME = 50;
const MAX_SKILL_TOTAL = 10;
const MAX_SPEC_TOTAL = 4;
const MAX_ENHANCEMENTS = 3;
const MAX_ASCENSION = 18;
const MAX_CHARMS = 12;
const MAX_CZ_ABILITIES = 30;

let czAbilityNames = null;

// The known Celestial Zenith / Darkest Depths ability names. czAbilities.json
// is optional data: a missing or corrupt file must not fail module load (which
// would take every route importing this guard down with it), so it is read
// lazily and a failure leaves the set empty - unknown CZ abilities are then
// dropped from stored tokens instead of the whole build being rejected.
function knownCzAbilities() {
    if (czAbilityNames) return czAbilityNames;
    czAbilityNames = new Set();
    try {
        const raw = fs.readFileSync(path.join(process.cwd(), 'public', 'items', 'czAbilities.json'), 'utf8');
        const data = JSON.parse(raw);
        for (const tree of data.trees || []) {
            for (const skill of tree.skills || []) {
                if (skill && skill.name) czAbilityNames.add(skill.name);
            }
        }
    } catch (error) {
        console.error(`[build-token] czAbilities.json unavailable: ${error && error.message ? error.message : error}`);
    }
    return czAbilityNames;
}

function hasItem(itemData, name) {
    return Boolean(itemData) && Object.prototype.hasOwnProperty.call(itemData, name);
}

function findClass(skillsData, className) {
    if (!skillsData || !Array.isArray(skillsData.classes) || !className) return null;
    const wanted = String(className).toLowerCase();
    return skillsData.classes.find((c) => (c.className || '').toLowerCase() === wanted) || null;
}

// Mirrors CharmShortener.parseCharmData (which the builder runs on restore):
// every entry must resolve to a real charm, and fields the builder reads
// blindly (the class letter) must exist.
function charmValueIsValid(value, itemData) {
    if (!value || value === 'None') return true;
    const entries = String(value).split(',');
    if (entries.length > MAX_CHARMS) return false;
    return entries.every((entry) => {
        const fields = entry.split('-');
        if (fields.length < 4) return false;
        const prefix = fields[0].replaceAll('_', ' ');
        const suffix = fields[1].replaceAll('_', ' ');
        const power = Number(fields[2]);
        const classLetter = fields[3];
        if (!Number.isFinite(power) || !classLetter) return false;
        return Object.keys(itemData).some((name) => {
            const item = itemData[name];
            return (
                item &&
                item.type === 'Charm' &&
                typeof item.name === 'string' &&
                typeof item.class_name === 'string' &&
                item.class_name.length > 0 &&
                item.name.substring(0, 3) === prefix &&
                item.name.includes(suffix) &&
                item.power == power &&
                item.class_name[0] === classLetter
            );
        });
    });
}

function parsePointEntries(raw) {
    const entries = [];
    for (const part of String(raw || '').split(',')) {
        const idx = part.indexOf(':');
        if (idx <= 0) continue;
        const id = part.slice(0, idx);
        const points = Number(part.slice(idx + 1));
        if (!id || !Number.isInteger(points) || points <= 0) continue;
        entries.push([id, points]);
    }
    return entries;
}

// Keeps only known ids, in order, within a total point budget. Entries that
// would push the build over the budget are dropped.
function limitPointEntries(entries, knownIds, budget) {
    const out = [];
    let total = 0;
    for (const [id, points] of entries) {
        if (!knownIds.has(id) || total + points > budget) continue;
        total += points;
        out.push([id, points]);
    }
    return out;
}

function limitList(values, known, max) {
    const out = [];
    for (const value of values) {
        if (!value || !known.has(value) || out.includes(value)) continue;
        out.push(value);
        if (out.length >= max) break;
    }
    return out;
}

// Rebuilds a legacy querystring with only known, in-range values. Returns
// { ok: false } when the payload is not a build at all (no equipment slot).
function sanitizeLegacyString(decoded, itemData, skillsData) {
    let params;
    try {
        params = new URLSearchParams(decoded);
    } catch (e) {
        return { ok: false };
    }
    if (!params.has('m')) return { ok: false };

    let legacy = '';
    for (const shortKey of ITEM_SHORT_KEYS) {
        const raw = params.get(shortKey);
        const value = raw && (raw === 'None' || hasItem(itemData, raw)) ? raw : 'None';
        legacy += `${shortKey}=${encodeURIComponent(value)}&`;
    }

    const charm = params.get('charm');
    legacy += `charm=${encodeURIComponent(charmValueIsValid(charm, itemData) ? charm : 'None')}`;

    const name = params.get('name');
    if (name) legacy += `&name=${encodeURIComponent(name.slice(0, MAX_NAME))}`;

    const classRaw = params.get('cl');
    const classData = findClass(skillsData, classRaw);
    if (classData) legacy += `&cl=${encodeURIComponent(classRaw)}`;

    const classIds = new Set((classData?.skills || []).map((s) => s.scoreboardId));
    if (classData) {
        const skills = limitPointEntries(parsePointEntries(params.get('sk')), classIds, MAX_SKILL_TOTAL);
        if (skills.length > 0) legacy += `&sk=${skills.map(([id, points]) => `${id}:${points}`).join(',')}`;
    }

    for (const key of STAT_KEYS) {
        const raw = params.get(key);
        if (raw === null || raw === '') continue;
        const value = Number(raw);
        if (!Number.isInteger(value) || value === STAT_DEFAULTS[key] || value < 0 || value > STAT_MAX[key]) continue;
        legacy += `&${key}=${value}`;
    }

    if (classData) {
        const specRaw = params.get('sp');
        const specData = specRaw ? classData.specs?.find((s) => s.specName === specRaw) : null;
        if (specData) legacy += `&sp=${encodeURIComponent(specRaw)}`;
        const specIds = new Set((specData?.specSkills || []).map((s) => s.scoreboardId));
        const specSkills = limitPointEntries(parsePointEntries(params.get('ssk')), specIds, MAX_SPEC_TOTAL);
        if (specSkills.length > 0) {
            legacy += `&ssk=${specSkills.map(([id, points]) => `${id}:${points}`).join(',')}`;
        }
    }

    const enhancements = limitList((params.get('en') || '').split(','), classIds, MAX_ENHANCEMENTS);
    if (enhancements.length > 0) legacy += `&en=${enhancements.join(',')}`;

    const cz = limitList(
        (params.get('cz') || '').split(',').map((part) => part.split(':')[0]),
        knownCzAbilities(),
        MAX_CZ_ABILITIES
    );
    if (cz.length > 0) legacy += `&cz=${encodeURIComponent(cz.join(','))}`;

    const czMode = params.get('czmode');
    if (czMode === '1' || czMode === 'true') legacy += '&czmode=1';

    const asc = params.get('asc');
    if (asc !== null && asc !== '') {
        const value = Number(asc);
        if (Number.isInteger(value) && value > 0 && value <= MAX_ASCENSION) legacy += `&asc=${value}`;
    }

    return { ok: true, legacy };
}

function sanitizedLegacyFor(token, itemData, skillsData) {
    const decoded = decodeBuildParam(token, itemData);
    if (!decoded || typeof decoded !== 'string') return null;
    const result = sanitizeLegacyString(decoded, itemData, skillsData);
    if (!result.ok) return null;
    return { decoded, legacy: result.legacy };
}

// Binary tokens store item *hashes*, so an item the item data cannot resolve
// (an unknown item, or another player's custom item for a signed-out saver)
// simply decodes to "None" - the legacy-string comparison cannot see that
// loss. Compare the stored hashes with the decoded names instead.
function binaryItemsResolved(token, decoded) {
    const slots = getBuildItemSlots(token);
    if (!slots || slots.length === 0) return true;
    let params;
    try {
        params = new URLSearchParams(decoded);
    } catch (e) {
        return false;
    }
    const hashBySlot = new Map(slots.map((s) => [s.slot, s.hash]));
    for (const [slot, short] of [
        ['mainhand', 'm'],
        ['offhand', 'o'],
        ['helmet', 'h'],
        ['chestplate', 'c'],
        ['leggings', 'l'],
        ['boots', 'b'],
    ]) {
        const stored = hashBySlot.get(slot) || 0;
        const value = params.get(short) || 'None';
        const expected = value === 'None' ? 0 : fnv1a32(value);
        if (expected !== stored) return false;
    }
    return true;
}

// Token to store: legacy payloads are normalized to their sanitized form; a
// binary token that is already clean is kept byte-for-byte, any other binary
// token is stored as its sanitized legacy form.
export function sanitizeBuildTokenForStorage(token, itemData, skillsData) {
    if (typeof token !== 'string' || !token || token.length > 2048) return { ok: false, token: null };
    const result = sanitizedLegacyFor(token, itemData, skillsData);
    if (!result) return { ok: false, token: null };
    // The skill catalog could not be loaded: nothing class/skill-related can
    // be verified, so keep the token as sent rather than stripping a real
    // build's class and abilities down to nothing.
    if (!skillsData) return { ok: true, token };
    if (token.startsWith(BINARY_PREFIX)) {
        const itemsResolved = binaryItemsResolved(token, result.decoded);
        if (result.legacy === result.decoded && itemsResolved) return { ok: true, token };
        // The sanitizer only ever drops or normalizes values (unknown items,
        // skills or charms, spec skills captured before a respec, a stale
        // skill catalog, out-of-range stats), and the mod can legitimately
        // mint some of those from its cache - so a mismatch is stored as the
        // sanitized legacy form instead of refusing a real build. Malformed
        // payloads (no equipment slot) are still rejected above.
        return { ok: true, token: result.legacy };
    }
    return { ok: true, token: result.legacy === result.decoded ? token : result.legacy };
}

// Token to render: never returns junk, even for rows saved before the checks
// above existed.
export function sanitizeBuildTokenForDisplay(token, itemData, skillsData) {
    if (typeof token !== 'string' || !token) return token;
    const result = sanitizedLegacyFor(token, itemData, skillsData);
    if (!result) return token;
    // Without the skill catalog the sanitizer would strip class/skills from the
    // rendered token (and a re-save would then lose them for good), so keep it.
    if (!skillsData) return token;
    return result.legacy === result.decoded ? token : result.legacy;
}
