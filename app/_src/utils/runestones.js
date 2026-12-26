import { getRunestoneAltUrlMap, getRunestoneAssetVersion } from '../../../lib/runestone-assets.js';

export const RUNESTONE_API_URL = process.env.RUNESTONE_API_URL || 'https://api.playmonumenta.com/runestones';
// Cards change infrequently, so reuse the server-side API response briefly
// instead of hitting the public API on every request.
const RUNESTONE_REVALIDATE_SECONDS = 300;

const MANA_LETTERS = {
    air: 'A',
    dark: 'D',
    earth: 'E',
    fire: 'F',
    light: 'L',
    water: 'W',
};

const TIER_ACCENTS = {
    Normal: '#96dc96',
    Elite: '#87c3f5',
    Boss: '#ffc83c',
    Token: '#c8c8c8',
};

const RARITY_ACCENTS = {
    Common: '#96dc96',
    Rare: '#87c3f5',
    'Ultra Rare': '#ffc83c',
    Token: '#c8c8c8',
};

// Secret Rare cards use unique frame colours in the atlas.
const SECRET_RARE_ACCENTS = {
    107: '#83668c',
    154: '#bfa2de',
    183: '#73ff73',
    218: '#bfa2de',
    222: '#7eb385',
    238: '#73ff73',
};

const TIER_NAMES = ['Normal', 'Elite', 'Boss', 'Token'];
const TYPE_NAMES = ['Mob', 'Artifact', 'Spell'];

function normalizedName(value, allowed) {
    const text = String(value || '').trim();
    return allowed.find((name) => name.toLowerCase() === text.toLowerCase()) || text;
}

function costFromMana(manaCost) {
    if (!manaCost || typeof manaCost !== 'object') return '';

    const parts = [];
    const nihilo = Number(manaCost.nihilo) || 0;
    if (nihilo > 0) parts.push(String(nihilo));

    for (const [colour, value] of Object.entries(manaCost)) {
        if (colour === 'nihilo') continue;
        const letter = MANA_LETTERS[colour];
        if (!letter) continue;
        const count = Number(value) || 0;
        if (count > 0) parts.push(letter.repeat(count));
    }

    return parts.join('');
}

const MANA_SYMBOLS = new Map([
    ...[...Array(20)].map((_, index) => [0x2460 + index, String(index + 1)]),
    [0x24c3, '1'], // Nihilo
    [0x24b6, 'A'], // Air
    [0x24b9, 'D'], // Dark
    [0x24ba, 'E'], // Earth
    [0x24bb, 'F'], // Fire
    [0x24c1, 'L'], // Light
    [0x24cc, 'W'], // Water
]);

function normalizeDescription(description) {
    return [...String(description || '')]
        .map((character) => {
            const symbol = MANA_SYMBOLS.get(character.codePointAt(0));
            return symbol ? `{${symbol}}` : character;
        })
        .join('')
        .replace(/\r\n/g, '\n')
        .replace(/\n{2,}/g, '\n')
        .trim();
}

function accentFor(raw, tier) {
    const rarity = String(raw.rarity || '').trim();

    if (rarity.toLowerCase() === 'secret rare' && SECRET_RARE_ACCENTS[raw.id]) {
        return SECRET_RARE_ACCENTS[raw.id];
    }

    return (
        RARITY_ACCENTS[rarity] ||
        RARITY_ACCENTS[normalizedName(rarity, Object.keys(RARITY_ACCENTS))] ||
        TIER_ACCENTS[tier] ||
        '#b7a47e'
    );
}

export function normalizeRunestoneCard(raw) {
    if (!raw || raw.id == null) return null;

    const tier = normalizedName(raw.tier, TIER_NAMES);
    const type = normalizedName(raw.type, TYPE_NAMES);
    const rarity = String(raw.rarity || '').trim();

    return {
        id: Number(raw.id),
        name: String(raw.name || ''),
        description: normalizeDescription(raw.description),
        mana_cost: raw.mana_cost || {},
        cost: costFromMana(raw.mana_cost),
        power: raw.power ?? null,
        health: raw.health ?? null,
        type,
        tier,
        tierRaw: `${tier} ${type}`.trim(),
        rarity: raw.rarity || null,
        obtainable: raw.obtainable ?? null,
        species: Array.isArray(raw.species) ? raw.species.map(String) : [],
        accent: accentFor(raw, tier),
        rainbow: rarity.toLowerCase() === 'secret rare',
    };
}

function extractCards(payload) {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.cards)) return payload.cards;
    if (Array.isArray(payload?.data?.cards)) return payload.data.cards;
    return [];
}

export function normalizeRunestoneCards(payload) {
    return extractCards(payload).map(normalizeRunestoneCard).filter(Boolean);
}

const RUNESTONE_CACHE_TTL_MS = RUNESTONE_REVALIDATE_SECONDS * 1000;

let runestoneCache = null; // { cards, expiresAt, assetVersion }
let runestoneInFlight = null; // { assetVersion, promise }

export function invalidateRunestoneCardsCache() {
    runestoneCache = null;
}

async function loadRunestoneCards() {
    const response = await fetch(RUNESTONE_API_URL, {
        headers: { Accept: 'application/json' },
        next: { revalidate: RUNESTONE_REVALIDATE_SECONDS },
        signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
        throw new Error(`Runestone API returned ${response.status}`);
    }

    const payload = await response.json();
    const altsByCard = getRunestoneAltUrlMap();
    return normalizeRunestoneCards(payload).map((card) => ({
        ...card,
        alts: (altsByCard.get(card.id) || []).map((alt) => ({
            id: alt.id,
            label: alt.label,
            url: alt.url,
            fullCard: alt.fullCard,
        })),
    }));
}

export async function fetchRunestoneCards() {
    const assetVersion = getRunestoneAssetVersion();
    if (
        runestoneCache &&
        runestoneCache.assetVersion === assetVersion &&
        Date.now() < runestoneCache.expiresAt
    ) {
        return { cards: runestoneCache.cards, error: false };
    }
    if (runestoneInFlight && runestoneInFlight.assetVersion === assetVersion) {
        return runestoneInFlight.promise;
    }

    const staleCards = runestoneCache ? runestoneCache.cards : null;
    const inFlight = { assetVersion, promise: null };
    const promise = loadRunestoneCards()
        .then((cards) => {
            if (getRunestoneAssetVersion() === assetVersion) {
                runestoneCache = { cards, expiresAt: Date.now() + RUNESTONE_CACHE_TTL_MS, assetVersion };
            }
            return { cards, error: false };
        })
        .catch((error) => {
            console.error('[runestones] Could not load cards from the API:', error);
            if (staleCards) return { cards: staleCards, error: false };
            return { cards: [], error: true };
        })
        .finally(() => {
            if (runestoneInFlight === inFlight) runestoneInFlight = null;
        });
    inFlight.promise = promise;
    runestoneInFlight = inFlight;
    return promise;
}
