export const LOFY_MARKET_URL = 'https://lofy.fly.dev/market';

const REGION_TAGS = {
    Valley: 'Region 1 Equipment',
    Isles: 'Region 2 Equipment',
    Ring: 'Region 3 Equipment',
};

const LOCATION_TAGS = {
    // Dungeons
    'Halls of Wind and Blood': 'Halls of Wind and Blood',
    'Fallen Menagerie': 'Fallen Menagerie',
    'Plagueroot Temple': 'Plagueroot Temple',
    'Arcane Rivalry': 'Arcane Rivalry',
    'Vernal Nightmare': 'Vernal Nightmare',
    'The Black Willows': 'Black Willows',
    'Alchemy Labs': 'Alchemy Labs',
    'Malevolent Reverie': 'Malevolent Reverie',
    'Ephemeral Corridors': 'Ephemeral Corridors',
    "Salazar's Folly": "Salazar's Folly",
    'Harmonic Arboretum': 'Harmonic Arboretum',
    'Valley of Forgotten Pharaohs': 'Valley of the Forgotten Pharaohs',
    'Palace of Mirrors': 'Palace of Mirrors',
    'The Scourge of Lunacy': 'The Scourge of Lunacy',
    'The Grasp of Avarice': 'The Grasp of Avarice',
    'The Echoes of Oblivion': 'The Echoes of Oblivion',
    'City of Shifting Waters': 'City of Shifting Waters',
    'The Fallen Forum': 'Fallen Forum',
    'Darkest Depths': 'Darkest Depths',
    'The Celestial Zenith': 'Celestial Zenith',
    "Silver Knight's Tomb": "Silver Knight's Tomb",
    "Coven's Gambit": "Coven's Gambit",
    'Cradle of the Broken God': 'Cradle of the Broken God',
    'Phyrrys, City of Fallen Stars': 'Phyrrys, City of Fallen Stars',
    "The Wanderer's Fortune": "Wanderer's Fortune",
    // Strikes
    'Verdant Remnants': 'Verdant Remnants',
    'Forsworn Sanctum': 'Forsworn Sanctum',
    'Sealed Remorse': 'Sealed Remorse',
    'The Black Mist': 'Black Mist',
    'P.O.R.T.A.L.': 'P.O.R.T.A.L.',
    "Masquerader's Ruin": "Masquerader's Ruin",
    'Sanguine Halls': 'Sanguine Halls',
    'Marina Noir': 'Marina Noir',
    'Gallery of Fear': 'Gallery of Fear',
    // Bosses and related content
    "Kaul's Judgment": 'Kaul',
    "Azacor's Malice": 'Azacor',
    "Hekawt's Fury": 'Hekawt',
    Hexfall: 'Hexfall',
    "The Godspore's Domain": 'Godspore',
    'The Headless Horseman': 'Horseman',
    "Aurora's Endgame": 'Aurora',
    // Overworld
    "King's Valley": 'Region 1 Equipment',
    'King\'s Valley Overworld': 'Valley Overworld',
    "King's Valley Explorer": 'Valley Explorer',
    'Celsian Isles': 'Region 2 Equipment',
    'Celsian Isles Overworld': 'Isles Overworld',
    'Celsian Isles Explorer': 'Isles Explorer',
    "Architect's Ring": 'Region 3 Equipment',
    "Architect's Ring Overworld": "Architect's Ring",
    'The Wolfswood': 'Wolfswood',
    "Pelias' Keep": "Pelias' Keep",
    'Star Point': 'Star Point',
    // Content
    "Silver Knight's Remnants": "Silver Knight's Remnants",
    'Diamenean Hunts': 'Diamenean Hunts',
    "Architect's Ring Fishing": 'Ring Fishing',
    "Monarch's Cozy Casino": 'Casino',
    'Sticks and Stones Tavern': 'Casino',
    "Rock's Little Casino": 'Casino',
    'Dungeon Delves': 'Delves',
    'Seasonal Pass': 'Seasonal Pass',
    'Winter Event': 'Event',
    'Halloween Event': 'Event',
    'Valentine Event': 'Event',
    'Easter Event': 'Event',
    'April Fools Event': 'Event',
};

const EQUIPMENT_TYPES = new Set([
    'mainhand',
    'offhand',
    'helmet',
    'chestplate',
    'leggings',
    'boots',
    'mainhand sword',
    'offhand sword',
    'mainhand shield',
    'offhand shield',
    'wand',
    'bow',
    'crossbow',
    'axe',
    'scythe',
    'pickaxe',
    'shovel',
    'trident',
    'charm',
]);

export function lofyMarketUrl({ query, tag, tags, match } = {}) {
    const params = new URLSearchParams();
    const search = typeof query === 'string' ? query.trim() : '';
    if (search) params.set('q', search);
    const tagList = Array.from(new Set([tag, ...(tags || [])].filter(Boolean)));
    for (const value of tagList) params.append('tag', value);
    if (match && tagList.length > 1) params.set('match', match);
    const queryString = params.toString();
    return queryString ? `${LOFY_MARKET_URL}?${queryString}` : LOFY_MARKET_URL;
}

export function itemMarketTag(item) {
    if (!item) return '';
    const locationTag = LOCATION_TAGS[item.location];
    if (locationTag) return locationTag;
    const type = String(item.type || '')
        .toLowerCase()
        .replace(/<.*>/g, '')
        .trim();
    if (EQUIPMENT_TYPES.has(type)) return REGION_TAGS[item.region] || '';
    return '';
}

export function itemMarketUrl(item) {
    const tag = itemMarketTag(item);
    return tag ? lofyMarketUrl({ tag }) : '';
}
