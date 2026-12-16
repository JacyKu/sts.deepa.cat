// Runestone deck building helpers. All calculations are based on the card
// data returned by the public Runestone API (mana costs, descriptions, tiers,
// species). No card stats are duplicated here.

export const DECK_MIN = 27;
export const DECK_MAX = 45;
export const RUNESTONE_MAX = 10;

export const MANA_COLORS = ['A', 'D', 'E', 'F', 'L', 'W'];
export const MANA_INFO = {
    A: { file: 'air', name: 'Air', key: 'air' },
    D: { file: 'darkness', name: 'Dark', key: 'dark' },
    E: { file: 'earth', name: 'Earth', key: 'earth' },
    F: { file: 'fire', name: 'Fire', key: 'fire' },
    L: { file: 'light', name: 'Light', key: 'light' },
    W: { file: 'water', name: 'Water', key: 'water' },
};
// Colour order used when writing compact runestone strings (e.g. 5FFFDD).
const MANA_DISPLAY_ORDER = ['F', 'W', 'E', 'A', 'L', 'D'];

export const KEYWORD_COLORS = {
    Absorption: '#f0b326',
    Active: '#bfa2de',
    Adrenaline: '#ffde3b',
    Aggressive: '#bf3326',
    'Anti-Air': '#e3992b',
    Brawl: '#b35000',
    Bypass: '#484bd6',
    'Chain Lightning': '#ffeeba',
    Clucking: '#f2c14e',
    Corrupted: '#6b2d5c',
    Defender: '#4771a8',
    Dreaming: '#b48cff',
    'Eagle Eye': '#c9a15b',
    'Fire Immune': '#ffcfc7',
    Flying: '#919191',
    Grounded: '#268035',
    Inferno: '#cf4c00',
    Invulnerable: '#d9c27a',
    "Ixume's Call": '#c8e07a',
    'Jump Boost': '#e9f799',
    Knockback: '#8fb8de',
    Life: '#a6ff80',
    'Magic Protection': '#b07acc',
    'Melee Protection': '#006329',
    Negated: '#6c6c7a',
    'On Attack': '#ffb04a',
    'On End Phase': '#a12282',
    'On Fire': '#cf4c00',
    'On Hurt': '#4964de',
    'On Kill': '#ff7a7a',
    'On Quest Complete': '#fa9214',
    'On Summon': '#78b080',
    'On Upkeep': '#22a15b',
    Poison: '#80a629',
    Quake: '#57350d',
    Quest: '#fa9214',
    Ranged: '#9c7bd6',
    'Re-Equip': '#af80ff',
    Sanctified: '#fff2a8',
    'Stat Decrease Immune': '#ffcfc7',
    'Stat Modifier': '#858585',
    'Summoning Sickness': '#a17100',
    Supportive: '#61bd2f',
};

export const KEYWORD_NAMES = [
    ...new Set([
        ...Object.keys(KEYWORD_COLORS),
        'Arcane Strike',
        'Blighted',
        'Brawler',
        "Can't Attack",
        "Can't Move",
        'Counter',
        'Disarm',
        'Doom',
        'Elemental Arrows',
        'Evolve',
        'Frozen',
        'Hearty',
        'Hellborn',
        'Ignore Protection',
        'Invisible',
        'Kicker',
        'Life Drain',
        'Marked',
        'Negate Immune',
        'On Death',
        'On Draw',
        'On Sacrifice',
        'Poisonous',
        'Possess',
        'Retreating',
        'Scry',
        'Soul Link',
        'Sweeping Edge',
        'Thorns',
        'Triage',
        'Winded',
    ]),
];

function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const KEYWORD_REGEX = new RegExp(
    `\\b(${KEYWORD_NAMES.slice()
        .sort((a, b) => b.length - a.length)
        .map(escapeRegExp)
        .join('|')})\\b`,
    'gi'
);

export function keywordsOf(card) {
    const text = String(card?.description || '');
    const found = [];
    const seen = new Set();
    for (const match of text.matchAll(KEYWORD_REGEX)) {
        const name = KEYWORD_NAMES.find((keyword) => keyword.toLowerCase() === match[0].toLowerCase());
        if (name && !seen.has(name)) {
            seen.add(name);
            found.push(name);
        }
    }
    return found;
}

export function parseCost(cost) {
    const result = { nihilo: 0, A: 0, D: 0, E: 0, F: 0, L: 0, W: 0, total: 0 };
    const text = String(cost || '');
    const numbers = text.match(/\d+/g) || [];
    result.nihilo = numbers.reduce((sum, value) => sum + Number(value || 0), 0);
    for (const char of text.replace(/\d/g, '')) {
        if (Object.prototype.hasOwnProperty.call(MANA_INFO, char)) {
            result[char] += 1;
        }
    }
    result.total = result.nihilo + MANA_COLORS.reduce((sum, color) => sum + result[color], 0);
    return result;
}

export function manaValue(cost) {
    return parseCost(cost).total;
}

export function coloredMana(card) {
    const parsed = parseCost(card?.cost);
    const colors = {};
    for (const color of MANA_COLORS) {
        if (parsed[color] > 0) colors[color] = parsed[color];
    }
    return colors;
}

export function costTokensList(cost) {
    return [...String(cost || '')]
        .map((symbol) => {
            if (/\d/.test(symbol)) {
                return { file: `cost_${symbol}`, label: `${symbol} Nihilo` };
            }
            const mana = MANA_INFO[symbol];
            return mana ? { file: mana.file, label: mana.name } : null;
        })
        .filter(Boolean);
}

export function emptyDistribution() {
    return { nihilo: 0, A: 0, D: 0, E: 0, F: 0, L: 0, W: 0, total: 0 };
}

export function distributionTotal(distribution) {
    if (!distribution) return 0;
    return (
        Number(distribution.nihilo || 0) +
        MANA_COLORS.reduce((sum, color) => sum + Number(distribution[color] || 0), 0)
    );
}

export function normalizeDistribution(distribution) {
    const normalized = emptyDistribution();
    if (!distribution) return normalized;
    normalized.nihilo = Math.max(0, Math.floor(Number(distribution.nihilo) || 0));
    for (const color of MANA_COLORS) {
        normalized[color] = Math.max(0, Math.floor(Number(distribution[color]) || 0));
    }
    normalized.total = distributionTotal(normalized);
    return normalized;
}

export function distributionString(distribution) {
    const dist = normalizeDistribution(distribution);
    let text = dist.nihilo > 0 ? String(dist.nihilo) : '';
    for (const color of MANA_DISPLAY_ORDER) {
        text += color.repeat(dist[color]);
    }
    return text;
}

export function parseDistributionString(value) {
    const text = String(value || '').trim().toUpperCase();
    if (!text) return { distribution: emptyDistribution(), valid: true };
    let nihilo = 0;
    const counts = { A: 0, D: 0, E: 0, F: 0, L: 0, W: 0 };
    let digits = '';
    for (const char of text) {
        if (/\d/.test(char)) {
            digits += char;
            continue;
        }
        if (digits) {
            nihilo += Number(digits);
            digits = '';
        }
        if (char === 'N') {
            nihilo += 1;
        } else if (Object.prototype.hasOwnProperty.call(counts, char)) {
            counts[char] += 1;
        } else if (char !== ' ' && char !== ',') {
            return { distribution: emptyDistribution(), valid: false, error: `Unknown runestone "${char}"` };
        }
    }
    if (digits) nihilo += Number(digits);
    const distribution = normalizeDistribution({ nihilo, ...counts });
    if (distribution.total > RUNESTONE_MAX) {
        return {
            distribution,
            valid: false,
            error: `Only ${RUNESTONE_MAX} runestones can be selected (entered ${distribution.total}).`,
        };
    }
    return { distribution, valid: true };
}

export function copyLimit(card) {
    if (!card) return 0;
    if (card.tier === 'Token') return 0;
    if (card.tier === 'Boss') return 1;
    if (card.tier === 'Elite') return 1;
    return 3;
}

export function isCorrupted(card) {
    return keywordsOf(card).includes('Corrupted');
}

// Builds the recommended runestone colours that can cast every included card
// on its own: max coloured pips per colour across the deck, with the remaining
// runestones filled as Nihilo (generic) up to the 10-runestone cap.
export function recommendedDistribution(entries, excludedIds, bossCard) {
    const included = (entries || []).filter((entry) => !excludedIds?.has(entry.card.id));
    if (included.length === 0) return null;

    const required = { nihilo: 0, A: 0, D: 0, E: 0, F: 0, L: 0, W: 0 };
    let maxTotal = 0;
    for (const entry of included) {
        const cost = parseCost(entry.card.cost);
        for (const color of MANA_COLORS) {
            required[color] = Math.max(required[color], cost[color]);
        }
        required.nihilo = Math.max(required.nihilo, cost.nihilo);
        maxTotal = Math.max(maxTotal, cost.total);
    }

    const coloredTotal = MANA_COLORS.reduce((sum, color) => sum + required[color], 0);
    const distribution = normalizeDistribution({
        ...required,
        nihilo: coloredTotal <= RUNESTONE_MAX ? RUNESTONE_MAX - coloredTotal : 0,
    });
    const issues = [];
    if (coloredTotal > RUNESTONE_MAX) {
        issues.push(
            `Needs ${coloredTotal} coloured runestones across ${MANA_COLORS.filter((c) => required[c] > 0)
                .map((c) => `${required[c]}${c}`)
                .join(', ')}, but only ${RUNESTONE_MAX} runestones are allowed.`
        );
    }
    if (maxTotal > RUNESTONE_MAX) {
        issues.push(`A card costs ${maxTotal} mana, more than the ${RUNESTONE_MAX}-runestone maximum.`);
    }

    const bossColors = bossCard
        ? new Set(MANA_COLORS.filter((color) => parseCost(bossCard.cost)[color] > 0))
        : null;
    if (bossColors) {
        const notFromBoss = MANA_COLORS.filter((color) => required[color] > 0 && !bossColors.has(color));
        if (notFromBoss.length > 0) {
            issues.push(
                `Your Boss cannot generate ${notFromBoss.join(', ')} runestones, so this deck cannot be fully supported.`
            );
        }
    }

    return {
        distribution,
        text: distributionString(distribution),
        feasible: issues.length === 0,
        issues,
        required,
        coloredTotal,
        maxTotal,
    };
}

export function cardCastCheck(card, distribution) {
    const cost = parseCost(card?.cost);
    const dist = normalizeDistribution(distribution);
    const totalDist = dist.total;
    const missing = [];
    for (const color of MANA_COLORS) {
        if (cost[color] > dist[color]) {
            missing.push({ color, need: cost[color] - dist[color] });
        }
    }
    if (cost.total > totalDist) {
        missing.push({ generic: true, need: cost.total - totalDist });
    }
    return {
        possible:
            totalDist > 0 &&
            cost.total <= totalDist &&
            MANA_COLORS.every((color) => cost[color] <= dist[color]),
        cost,
        missing,
    };
}

export function sumCosts(cardCosts) {
    const total = { nihilo: 0, A: 0, D: 0, E: 0, F: 0, L: 0, W: 0, total: 0 };
    for (const cost of cardCosts) {
        const parsed = parseCost(cost);
        for (const key of ['nihilo', ...MANA_COLORS, 'total']) total[key] += parsed[key];
    }
    return total;
}

export function turnCastCheck(cardsInTurn, distribution) {
    const total = sumCosts((cardsInTurn || []).map((card) => card.cost));
    const dist = normalizeDistribution(distribution);
    const missing = [];
    for (const color of MANA_COLORS) {
        if (total[color] > dist[color]) missing.push({ color, need: total[color] - dist[color] });
    }
    if (total.total > dist.total && total.total > 0) {
        missing.push({ generic: true, need: total.total - dist.total });
    }
    return {
        total,
        possible:
            total.total > 0 &&
            total.total <= dist.total &&
            MANA_COLORS.every((color) => total[color] <= dist[color]),
        missing,
    };
}

// How many times the Boss can return and be recast as its Nihilo cost climbs
// by +1 each time, using the entered runestone pool each turn.
export function bossCastCount(bossCard, distribution) {
    if (!bossCard) return null;
    const cost = parseCost(bossCard.cost);
    const dist = normalizeDistribution(distribution);
    if (cost.total === 0) return { count: null, baseCost: cost };
    const colorsOk = MANA_COLORS.every((color) => cost[color] <= dist[color]);
    const count = colorsOk ? Math.max(0, dist.total - cost.total + 1) : 0;
    return { count, baseCost: cost };
}

export function validateDeck(entries) {
    const total = (entries || []).reduce((sum, entry) => sum + entry.copies, 0);
    const nonBoss = (entries || [])
        .filter((entry) => entry.card.tier !== 'Boss')
        .reduce((sum, entry) => sum + entry.copies, 0);
    const bosses = (entries || []).filter((entry) => entry.card.tier === 'Boss');
    const bossCount = bosses.reduce((sum, entry) => sum + entry.copies, 0);
    const eliteCount = (entries || [])
        .filter((entry) => entry.card.tier === 'Elite')
        .reduce((sum, entry) => sum + entry.copies, 0);
    const corruptedCount = (entries || [])
        .filter((entry) => isCorrupted(entry.card))
        .reduce((sum, entry) => sum + entry.copies, 0);

    const issues = [];
    if (total < DECK_MIN) issues.push(`Deck has ${total} cards; ${DECK_MIN}–${DECK_MAX} required (including Boss).`);
    if (total > DECK_MAX) issues.push(`Deck has ${total} cards; maximum is ${DECK_MAX}.`);
    if (bossCount !== 1) issues.push(`Deck needs exactly 1 Boss (currently ${bossCount}).`);
    if (eliteCount > Math.floor(total / 3)) {
        issues.push(`Too many Elite cards: ${eliteCount}; at most 1/3 of the deck (${Math.floor(total / 3)}).`);
    }
    if (corruptedCount > 1) issues.push(`At most 1 Corrupted card is allowed (currently ${corruptedCount}).`);

    return {
        total,
        nonBoss,
        bossCount,
        eliteCount,
        corruptedCount,
        isValid: issues.length === 0,
        issues,
    };
}

function speciesRegex(species) {
    return new RegExp(`\\b${escapeRegExp(species)}s?\\b`, 'i');
}

export function buildSynergies(entries, allSpecies) {
    const uniqueCards = [];
    const seen = new Set();
    for (const entry of entries || []) {
        if (seen.has(entry.card.id)) continue;
        seen.add(entry.card.id);
        uniqueCards.push(entry.card);
    }
    const speciesList = [...new Set((allSpecies || []).filter(Boolean))].sort((a, b) => b.length - a.length);
    const synergies = [];

    for (const source of uniqueCards) {
        const lines = String(source.description || '')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
        const effects = [];
        const effectKeys = new Set();

        for (const line of lines) {
            const mentionedSpecies = speciesList.filter((species) => speciesRegex(species).test(line));
            const hasEffectVerb =
                /\b(friendly|all|other|nearby|target|gain|gains|get|gets|have|has|heal|heals|deal|deals|give|gives|grant|grants|sacrifice|summon|search|destroy|return|move)\b/i.test(
                    line
                );
            if (hasEffectVerb) {
                for (const species of mentionedSpecies) {
                    const key = `species:${species}`;
                    if (effectKeys.has(key)) continue;
                    effectKeys.add(key);
                    const beneficiaries = uniqueCards.filter(
                        (target) =>
                            target.id !== source.id &&
                            Array.isArray(target.species) &&
                            target.species.includes(species) &&
                            (!/\bMobs?\b/i.test(line) || target.type === 'Mob')
                    );
                    effects.push({ kind: 'species', label: species, line, beneficiaries });
                }
            }

            // A species-scoped sentence (e.g. "Friendly Tlaxans have Magic
            // Protection 1") is already covered by the species effect above;
            // the keyword there is granted to the species, not a filter.
            const grantsKeyword =
                /\b(gain|gains|get|gets|have|has|give|gives|grant|grants)\b/i.test(line);
            if (grantsKeyword && mentionedSpecies.length === 0) {
                const kws = keywordsOf({ description: line });
                for (const keyword of kws) {
                    const trimmed = line.trim();
                    if (trimmed.toLowerCase().startsWith(keyword.toLowerCase())) continue;
                    const key = `keyword:${keyword}`;
                    if (effectKeys.has(key)) continue;
                    effectKeys.add(key);
                    const targetType = /Artifacts?\b/i.test(line)
                        ? 'Artifact'
                        : /Spells?\b/i.test(line)
                          ? 'Spell'
                          : /Mobs?\b/i.test(line)
                            ? 'Mob'
                            : null;
                    const keywordFilter = new RegExp(
                        `(\\bwith\\s+(?:[^,.]+\\s+)?${escapeRegExp(keyword)}|^${escapeRegExp(keyword)}\\b)`,
                        'i'
                    ).test(trimmed);
                    // "Friendly Mobs gain Flying" grants the keyword to every
                    // friendly Mob; "Mobs with Flying gain +1/+1" only helps
                    // cards that already have Flying.
                    const beneficiaries = uniqueCards.filter(
                        (target) =>
                            target.id !== source.id &&
                            (!targetType || target.type === targetType) &&
                            (!keywordFilter || keywordsOf(target).includes(keyword))
                    );
                    effects.push({
                        kind: 'keyword',
                        label: keywordFilter ? keyword : `${keyword} (granted)`,
                        line,
                        beneficiaries,
                    });
                }
            }
        }

        if (effects.length > 0) {
            synergies.push({ source, effects });
        }
    }

    return synergies;
}

export function sortCards(cards, sort, direction) {
    const dir = direction === 'desc' ? -1 : 1;
    const keywordSort = (card) => keywordsOf(card)[0] || '';
    const speciesSort = (card) => card.species?.[0] || '';
    const manaTypeKey = (card) => {
        const colors = MANA_COLORS.filter((color) => parseCost(card.cost)[color] > 0);
        return `${colors.join('') || 'N'}`;
    };
    const compare = (a, b) => {
        let value = 0;
        switch (sort) {
            case 'cost':
                value = manaValue(a.cost) - manaValue(b.cost);
                break;
            case 'costDesc':
                value = manaValue(b.cost) - manaValue(a.cost);
                break;
            case 'manaType':
                value = manaTypeKey(a).localeCompare(manaTypeKey(b));
                break;
            case 'species':
                value = speciesSort(a).localeCompare(speciesSort(b));
                break;
            case 'keyword':
                value = keywordSort(a).localeCompare(keywordSort(b));
                break;
            case 'power':
                value = (b.power ?? -1) - (a.power ?? -1);
                break;
            case 'health':
                value = (b.health ?? -1) - (a.health ?? -1);
                break;
            case 'type':
                value = String(a.type).localeCompare(String(b.type));
                break;
            case 'tier':
                value = ['Normal', 'Elite', 'Boss', 'Token'].indexOf(a.tier) - ['Normal', 'Elite', 'Boss', 'Token'].indexOf(b.tier);
                break;
            case 'rarity':
                value = String(a.rarity || '').localeCompare(String(b.rarity || ''));
                break;
            default:
                value = a.name.localeCompare(b.name);
        }
        if (value === 0) value = a.name.localeCompare(b.name);
        return value * dir;
    };
    return [...cards].sort(compare);
}
