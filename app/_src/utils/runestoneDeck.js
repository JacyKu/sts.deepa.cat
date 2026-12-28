// Runestone deck building helpers. All calculations are based on the card
// data returned by the public Runestone API (mana costs, descriptions, tiers,
// species). No card stats are duplicated here.

export const DECK_MIN = 27;
export const DECK_MAX = 45;

export const MANA_COLORS = ['A', 'D', 'E', 'F', 'L', 'W'];
export const MANA_INFO = {
    A: { file: 'air', name: 'Air', key: 'air' },
    D: { file: 'darkness', name: 'Dark', key: 'dark' },
    E: { file: 'earth', name: 'Earth', key: 'earth' },
    F: { file: 'fire', name: 'Fire', key: 'fire' },
    L: { file: 'light', name: 'Light', key: 'light' },
    W: { file: 'water', name: 'Water', key: 'water' },
};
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

// Curated from the wording on live cards and the fan tabletop rulebook. The
// public Runestones API does not expose the in-game keyword book entries.
const KEYWORD_DESCRIPTIONS = {
    Absorption: 'Grants temporary Absorption, which absorbs incoming damage before HP is lost.',
    Active: 'An activated ability that can be used during your turn by paying its cost.',
    Adrenaline: 'This Mob can attack on the same turn it is summoned.',
    Aggressive: 'The following ability is active while this Mob is in the Front Row.',
    'Anti-Air': 'Can attack or oppose Flying Mobs.',
    Brawl: 'Each Mob involved deals its ATK to the other as if in combat.',
    Bypass: 'Can attack past the opposing Front Row Mob to strike directly.',
    'Chain Lightning': "This Mob's attacks also arc to other nearby enemy Mobs.",
    Clucking: 'A status effect applied by Jar of Clucks.',
    Corrupted: 'A powerful card with a drawback. A deck may include at most one Corrupted card.',
    Defender: 'This Mob cannot attack.',
    Dreaming: "This Mob cannot attack, oppose, or activate abilities until its owner's next End Phase.",
    'Eagle Eye': 'A status effect applied to enemy Mobs by the Eagle Eye spell.',
    'Fire Immune': 'This Mob is immune to Fire damage.',
    Flying: 'Can only oppose or be opposed by Mobs with Flying or Ranged.',
    Grounded: 'This Flying Mob is forced to the ground and loses Flying.',
    Inferno: 'When this Mob deals damage to another Mob, it sets that Mob On Fire with its Inferno level.',
    Invulnerable: 'This Mob cannot take damage.',
    "Ixume's Call": 'This Back Row Mob can attack as if it were in the Front Row this turn.',
    'Jump Boost': 'This Mob may attack as Unopposed if the opposing Mob has less than N mana value.',
    Knockback: 'Moves the target Front Row Mob into its Back Row slot, if possible.',
    Life: 'Your remaining life total. Gaining or losing Life changes your HP.',
    'Magic Protection': 'Takes N less damage from spells.',
    'Melee Protection': 'Takes N less damage from combat.',
    Negated: "This card's abilities and effects are disabled while Negated.",
    'On Attack': 'Triggers when this Mob attacks, before the attack hits.',
    'On End Phase': 'Triggers during the End Phase.',
    'On Fire': 'At each Upkeep, this Mob takes N Fire damage (the highest Inferno applied, or 1).',
    'On Hurt': 'Triggers when this Mob takes damage in battle, before the attack hits.',
    'On Kill': 'Triggers after this Mob kills an enemy Mob.',
    'On Quest Complete': 'Triggers when this Mob completes a Quest.',
    'On Summon': 'Triggers when this card enters the battlefield.',
    'On Upkeep': 'Triggers during your Upkeep Phase.',
    Poison: 'At each Upkeep, take 1 damage and remove 1 Poison.',
    Quake: 'On Kill, deal N damage to your opponent.',
    Quest: 'A random lane is chosen. Complete it by destroying an enemy Mob there or attacking Unopposed.',
    Ranged: 'Can oppose Flying Mobs without itself having Flying.',
    'Re-Equip': 'Pay the cost on your turn to move this Artifact to another open Back Row slot.',
    Sanctified: 'A temporary protective blessing granted by Sanctified Armor until the end of your next turn.',
    'Stat Decrease Immune': 'Cannot have its ATK or HP decreased by enemy effects.',
    'Stat Modifier': "A bonus or penalty that changes a Mob's ATK or HP.",
    'Summoning Sickness': "This Mob cannot attack or use activated abilities until its controller's next turn.",
    Supportive: 'The following ability is active while this Mob is in the Back Row.',
    'Arcane Strike': 'Marks a Mob as affected by Arcane Strike, a temporary +1/+1 buff.',
    Blighted: 'A stacking blight. A Blighted Mob whose Blighted is at least its HP is destroyed; a Blighted Mob that attacks is sacrificed at the end of the turn.',
    Brawler: 'Enables Brawling, where each involved Mob deals its ATK to the other.',
    "Can't Attack": 'This Mob cannot attack this turn.',
    "Can't Move": 'This Mob cannot be moved between rows or slots.',
    Counter: 'A stacking marker on a card (such as Oink, Bounty, or Blight) used by its abilities.',
    Disarm: "A status that disables the Mob's weapon or equipment.",
    Doom: 'This Mob is destroyed at the end of your turn.',
    'Elemental Arrows': "Allows this Back Row Mob's attacks to apply an elemental effect.",
    Evolve: 'This card can evolve from the listed type or species.',
    Frozen: 'This Mob cannot attack or oppose until a full turn cycle has passed.',
    Hearty: 'On End Phase, this Mob heals N damage.',
    Hellborn: 'This Mob is native to hellfire and immune to Fire damage.',
    'Ignore Protection': 'Damage dealt by this Mob ignores Melee and Magic Protection.',
    Invisible: 'Cannot be targeted by spells or abilities your opponents control.',
    Kicker: 'An optional additional cost; pay it when playing the card for a bonus effect.',
    'Life Drain': 'When this Mob deals damage to another Mob, you gain that much Life.',
    Marked: 'A Mob hit once becomes Marked; hitting it again while Marked destroys it.',
    'Negate Immune': 'Cannot be Negated.',
    'On Death': 'Triggers when this Mob dies.',
    'On Draw': 'Triggers when this card is drawn.',
    'On Sacrifice': 'Triggers when this card is sacrificed.',
    Poisonous: 'Damage dealt by this Mob gives the target N Poison.',
    Possess: 'Takes control of the target Mob.',
    Retreating: 'This Mob can retreat to the Back Row.',
    Scry: 'Look at the top X cards of your deck and put any number on the bottom.',
    'Soul Link': "Links this Artifact's fate to the Possessed Mob.",
    'Sweeping Edge': 'Attacks also deal N damage to enemy Mobs adjacent to the target.',
    Thorns: 'When this Mob is opposed and takes damage from a Mob, deal N damage back.',
    Triage: 'Whenever you would gain Life, gain N additional Life.',
    Winded: 'This Mob is exhausted and cannot attack or use abilities until it recovers.',
};

const KEYWORD_DESCRIPTION_LOOKUP = new Map(
    Object.entries(KEYWORD_DESCRIPTIONS).map(([keyword, description]) => [keyword.toLowerCase(), description])
);

export function keywordDescription(name) {
    return KEYWORD_DESCRIPTION_LOOKUP.get(String(name || '').toLowerCase()) || '';
}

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

export const NIHILO_MANA_TYPE = 'N';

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

export function cardHasManaType(card, manaType) {
    if (!manaType || manaType === 'all') return true;
    const parsed = parseCost(card?.cost);
    if (manaType === NIHILO_MANA_TYPE) {
        return MANA_COLORS.every((color) => parsed[color] === 0);
    }
    return (parsed[manaType] || 0) > 0;
}

export function manaValue(cost) {
    return parseCost(cost).total;
}

function coloredMana(card) {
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
