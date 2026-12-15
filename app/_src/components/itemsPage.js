'use client';

import styles from '../styles/Items.module.css';
import ItemTile from './items/itemTile';
import MasterworkableItemTile from './items/masterworkableItemTile';
import CharmTile from './items/charmTile';
import ConsumableTile from './items/consumableTile';
import BuildListPanel from './items/buildListPanel';
import SearchForm from './items/searchForm';
import React from 'react';
import InfiniteScroll from './infiniteScroll';
import TranslatableText from './translatableText';
import SpookyArt from './spookyArt';
import Link from 'next/link';
import { useHideSkins } from './items/hideSkinsContext';
import skinNames from '../data/skins.json';
import { groupMasterworkItems } from '../utils/itemList';
import { isGearItem } from '../utils/itemSlots';
import { isQuestItem, getQuestIds } from '../utils/items/questItems';

// Skin variants confirmed from the Monumenta wiki "Skins" sections.
const SKIN_NAMES = new Set(skinNames);

// Items whose location marks them as skin variants.
const SKIN_LOCATIONS = new Set([
    'Abyssalskin',
    'Storied Skin',
    'Eternity Skin',
    'Sketched',
    'Halloween Skin',
    'Holiday Skin',
    'Threadwarped Skin',
    'Divine Skin',
    'Greed Skin',
    'Mythic Reliquary',
    'Titanic Skin',
    'Remorseful Skin',
    'Challenger',
]);

// Skinned items whose location looks ordinary (checked against the wiki).
const SKIN_EXCEPTIONS = new Set(['Phantasm', "Refit King's Crown", 'Sacrificial Dagger']);

// Arena of Terth charms that also drop in the Malevolent Reverie dungeon, so
// they are still obtainable and should survive the "Hide unobtainable" toggle.
const MALEVOLENT_REVERIE_CHARMS = new Set([
    'Speed Charm',
    'Earth Charm (green_dye)',
    'Blood Charm',
    'Life Charm (yellow_dye)',
]);

// Quest items carry a "* Quest Item *" lore marker and a "#Q<id>I<index>"
// code. The id can be decimal (Q154), hex (QAF), carry letter suffixes
// (Q103n), omit the I separator (Q22801), or be wrapped in <obfuscated> tags.
// Shared with the quest-name lookup and the Quest filter.

function extractFilterValues(data, baseKey) {
    return Object.keys(data)
        .filter((key) => key.includes(baseKey))
        .map((key) => data[key]);
}

function getStatValue(value) {
    if (value === undefined || value === null) {
        return undefined;
    }
    if (typeof value === 'object' && 'value' in value) {
        return value.value;
    }
    return value;
}

// Type-group filters: selecting one of these matches every item type in the group.
const TYPE_GROUPS = {
    ALL_OFFHANDS: ['Offhand', 'Offhand Sword', 'Offhand Shield'],
    ALL_MELEE_MAINHANDS: [
        'Mainhand',
        'Mainhand Shield',
        'Mainhand Sword',
        'Axe',
        'Pickaxe',
        'Trident',
        'Scythe',
        'Shovel',
    ],
    ALL_MAINHANDS: [
        'Mainhand',
        'Mainhand Shield',
        'Mainhand Sword',
        'Axe',
        'Pickaxe',
        'Trident',
        'Scythe',
        'Shovel',
        'Bow',
        'Snowball',
        'Crossbow',
        'Wand',
        'Alchemist Bag',
    ],
};

// Charm skill -> charm stat prefixes. The Elemental Spirits spec skill is
// named "Fire Elemental Spirit" by the API but affects the fire, ice and
// generic spirit stats, so one filter entry matches both elements.
const CHARM_SKILL_STAT_TOKENS = {
    fire_elemental_spirit: ['elemental_spirits', 'fire_elemental_spirit', 'ice_elemental_spirit'],
};

// Human-readable ability text for a charm (stat names + values), used to let
// free-text searches match charm abilities.
function buildCharmAbilityText(item) {
    if (!item?.stats) return '';
    const parts = [];
    for (const [stat, v] of Object.entries(item.stats)) {
        const value = typeof v === 'object' && v !== null ? v.value : v;
        if (value === undefined || value === null) continue;
        const human = stat
            .split('_')
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(' ');
        parts.push(`${Number(value) > 0 ? '+' : ''}${value} ${human} (${stat})`);
    }
    return parts.join(', ');
}

let charmAbilityCache = null;
function getCharmAbilityTextMap(itemData) {
    if (charmAbilityCache && charmAbilityCache.data === itemData) return charmAbilityCache.map;
    const map = new Map();
    for (const key of Object.keys(itemData)) {
        if (itemData[key].type === 'Charm') map.set(key, buildCharmAbilityText(itemData[key]).toLowerCase());
    }
    charmAbilityCache = { data: itemData, map };
    return map;
}

function getRelevantItems(data, itemData, hideSkins) {
    let items = Object.keys(itemData);
    items = items.filter((name) => itemData[name].base_item != 'Written Book');

    // "Hide skinned items": drop skin variants by wiki-confirmed name
    // (skins.json), skin-marked location, or known exception items.
    if (hideSkins) {
        items = items.filter((name) => {
            const item = itemData[name];
            if (SKIN_NAMES.has(item.name)) return false;
            if (SKIN_LOCATIONS.has(item.location)) return false;
            if (SKIN_EXCEPTIONS.has(item.name)) return false;
            // Royal Armory: the Queen's items (and Refit King's Crown) are the
            // skins; the King's items are the base.
            if (item.name.startsWith('Queen') && item.location === 'Royal Armory') return false;
            return true;
        });
    }

    if (data.searchName) {
        // Check if the user inputted any "|" to search for multiple item names at once.
        let names = data.searchName.split('|').map((name) => name.toLowerCase().trim());
        const charmAbilityText = getCharmAbilityTextMap(itemData);
        items = items.filter((key) => {
            let result = false;
            names.forEach((term) => {
                if (itemData[key].name.toLowerCase().includes(term)) {
                    result = true;
                    return;
                }
                // Charms can also be found by their ability text.
                const ability = charmAbilityText.get(key);
                if (ability && ability.includes(term)) {
                    result = true;
                }
            });
            return result;
        });
    }

    if (data.searchLore) {
        items = items.filter((name) => itemData[name].lore?.toLowerCase().includes(data.searchLore.toLowerCase()));
    }

    // Quest filter: the dropdown lists quests confirmed by the wiki mapping
    // (data/quests.json), so it matches the code exactly. Unconfirmed codes are
    // still reachable through the free-text Quest ID filter below.
    const wantedQuests = extractFilterValues(data, 'questSelect');
    if (wantedQuests.length > 0) {
        const wanted = new Set(wantedQuests.map((value) => String(value).trim().toLowerCase()));
        items = items.filter((name) => getQuestIds(itemData[name]).some((id) => wanted.has(id.toLowerCase())));
    }

    // Quest ID filter: the query matches a substring of any "#Q<id>I<index>"
    // code on the item (e.g. "154", "Q154", "q154i01", "AF").
    let wantedQuestIds = extractFilterValues(data, 'questIdSelect');
    if (wantedQuestIds.length > 0) {
        const query = String(wantedQuestIds[0])
            .trim()
            .toLowerCase()
            .replace(/^#/, '')
            .replace(/^q/, '')
            .replace(/i\d+$/, '');
        if (query) {
            items = items.filter((name) => getQuestIds(itemData[name]).some((id) => id.toLowerCase().includes(query)));
        }
    }

    let wantedItemTypes = extractFilterValues(data, 'itemTypeSelect');
    if (wantedItemTypes.length > 0) {
        items = items.filter((name) => {
            const type = itemData[name].type;
            // Type-group tokens expand to several item types; plain entries match directly.
            return wantedItemTypes.some((w) => (TYPE_GROUPS[w] ? TYPE_GROUPS[w].includes(type) : w === type));
        });
    }

    let wantedRegions = extractFilterValues(data, 'regionSelect');
    if (wantedRegions.length > 0) {
        items = items.filter((name) => wantedRegions.includes(itemData[name].region));
    }
    let wantedEffects = extractFilterValues(data, 'effectSelect');

    function toCamelCase(str) {
        return str
            .toLowerCase()
            .split(' ')
            .map((word, i) => (i === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
            .join('');
    }

    if (wantedEffects.length > 0) {
        const wantedEffectKeys = wantedEffects.map(toCamelCase);

        items = items.filter(
            (name) =>
                itemData[name].effects &&
                wantedEffectKeys.some((wantedKey) =>
                    itemData[name].effects.some(
                        (effectObj) => effectObj.EffectType.toLowerCase() === wantedKey.toLowerCase()
                    )
                )
        );
    }

    let wantedTiers = extractFilterValues(data, 'tierSelect');
    if (wantedTiers.length > 0) {
        items = items.filter((name) => wantedTiers.includes(itemData[name].tier));
    }

    let wantedLocations = extractFilterValues(data, 'locationSelect');
    if (wantedLocations.length > 0) {
        items = items.filter((name) => wantedLocations.includes(itemData[name].location));
    }

    let wantedPois = extractFilterValues(data, 'poiSelect');
    if (wantedPois.length > 0) {
        items = items.filter((name) => itemData[name].extras?.poi && wantedPois.includes(itemData[name].extras.poi));
    }

    let wantedClasses = extractFilterValues(data, 'classSelect');
    if (wantedClasses.length > 0) {
        items = items.filter((name) => wantedClasses.includes(itemData[name].class_name));
    }

    let wantedBaseItems = extractFilterValues(data, 'baseItemSelect');
    if (wantedBaseItems.length > 0) {
        items = items.filter((name) => wantedBaseItems.includes(itemData[name].base_item));
    }

    // Charm power filters (operator + value pairs, e.g. power >= 8)
    let powerOps = extractFilterValues(data, 'charmPowerOperatorSelect');
    let powerVals = extractFilterValues(data, 'charmPowerValueSelect');
    if (powerOps.length > 0) {
        powerOps.forEach((op, i) => {
            const target = Number(powerVals[i]);
            if (isNaN(target)) return;
            items = items.filter((name) => {
                const power = Number(itemData[name].power);
                switch (op) {
                    case '>':
                        return power > target;
                    case '>=':
                        return power >= target;
                    case '<':
                        return power < target;
                    case '<=':
                        return power <= target;
                    case '!=':
                        return power !== target;
                    default:
                        return power === target;
                }
            });
        });
    }

    // NOT filters (exclude items whose selected field contains the typed value)
    let notCategories = extractFilterValues(data, 'notCategorySelect');
    let notValues = extractFilterValues(data, 'notValue');
    const notFieldMap = {
        'Item Type': (item) => item.type,
        Tier: (item) => item.tier,
        Location: (item) => item.location,
        Region: (item) => item.region,
        'Base Item': (item) => item.base_item,
        'Charm Class': (item) => item.class_name,
        POI: (item) => item.extras?.poi,
    };
    if (notCategories.length > 0) {
        notCategories.forEach((cat, i) => {
            const term = String(notValues[i] || '')
                .trim()
                .toLowerCase();
            const getter = notFieldMap[cat];
            if (!getter || !term) return;
            items = items.filter((name) => {
                const val = getter(itemData[name]);
                return !(val !== undefined && val !== null && String(val).toLowerCase().includes(term));
            });
        });
    }

    // Quick-hide unobtainable items: key items, obfuscated items (Gallery of Fear
    // and Darkest Depths), and Arena of Terth items. The Malevolent Reverie
    // charms are real drops even though their location is Arena of Terth.
    if (data.hideUnobtainable) {
        items = items.filter((name) => {
            const item = itemData[name];
            const arenaUnobtainable =
                item.location === 'Arena of Terth' && !MALEVOLENT_REVERIE_CHARMS.has(name);
            return item.tier !== 'Key' && item.tier !== 'Obfuscated' && !arenaUnobtainable;
        });
    }

    // Quick-hide quest items (lore-marked "* Quest Item *").
    if (data.hideQuestItems) {
        items = items.filter((name) => !isQuestItem(itemData[name]));
    }

    // Quick-hide non-gear items: anything that can't be equipped (materials,
    // consumables, books, ...), dungeon keys, and anything with no stats at all.
    if (data.hideNonGear) {
        items = items.filter((name) => {
            const item = itemData[name];
            if (!isGearItem(item)) return false;
            const stats = item.stats;
            if (!stats) return false;
            return Object.values(stats).some((value) => {
                const v = getStatValue(value);
                return typeof v === 'number' ? v !== 0 : Boolean(v);
            });
        });
    }

    // Reverse to give higher sorting priority to the earliest filters
    let wantedCharmStats = extractFilterValues(data, 'charmStatSelect').reverse();
    if (wantedCharmStats.length > 0) {
        wantedCharmStats.forEach((stat) => {
            let attributeName = stat
                .split(' ')
                .map((part) => part.toLowerCase())
                .join('_');
            attributeName = attributeName.includes('_%')
                ? attributeName.replace('_%', '_percent')
                : (attributeName += '_flat');
            items = items.filter(
                (name) => itemData[name].type == 'Charm' && itemData[name].stats[attributeName] != undefined
            );
            items = items.sort(
                (item1, item2) =>
                    (itemData[item2].stats[attributeName].value || 0) -
                    (itemData[item1].stats[attributeName].value || 0)
            );
        });
    }

    // Reverse to give higher sorting priority to the earliest filters
    let wantedCharmSkills = extractFilterValues(data, 'charmSkillSelect').reverse();
    if (wantedCharmSkills.length > 0) {
        wantedCharmSkills.forEach((skill) => {
            // The Elemental Spirits spec skill is named "Fire Elemental Spirit"
            // in the API but covers the fire, ice and generic spirit charm
            // stats, so match all three prefixes.
            const token = skill.toLowerCase().replace(/[^a-z0-9]+/g, '_');
            const tokens = CHARM_SKILL_STAT_TOKENS[token] || [token];
            // Stat keys keep some punctuation that the skill token drops (e.g.
            // "sage's_insight_decay_duration_flat"), so normalize both sides
            // before comparing instead of only the skill name.
            const statToken = (stat) => stat.toLowerCase().replace(/[^a-z0-9]+/g, '_');
            items = items.filter(
                (name) =>
                    itemData[name].type == 'Charm' &&
                    itemData[name].stats &&
                    Object.keys(itemData[name].stats).some((stat) => {
                        const normalized = statToken(stat);
                        return tokens.some((t) => normalized === t || normalized.startsWith(t + '_'));
                    })
            );
        });
    }

    // Reverse to give higher sorting priority to the earliest filters
    let wantedItemStats = extractFilterValues(data, 'itemStatSelect').reverse();
    if (wantedItemStats.length > 0) {
        wantedItemStats.forEach((stat) => {
            let attributeName = stat.toLowerCase().replaceAll(' ', '_');
            items = items.filter(
                (name) => itemData[name].stats != undefined && typeof itemData[name].stats[attributeName] != 'undefined'
            );
            items = items.sort((item1, item2) => {
                const value2 = Number(getStatValue(itemData[item2].stats[attributeName]) || 0);
                const value1 = Number(getStatValue(itemData[item1].stats[attributeName]) || 0);
                return value2 - value1;
            });
        });
    }

    // Group up masterwork tiers by their name into a single entry (shared
    // logic with the coverage/landing count - see utils/itemList.js).
    groupMasterworkItems(items, itemData);

    return items;
}

export default function ItemsPage({ itemData, itemHistory, searchOptions = null, totalCount = null }) {
    const { hidden: hideSkins } = useHideSkins();
    // The latest search form data (name/lore/filters/toggles). The visible list
    // is derived from it; filtering the whole item database is the expensive
    // part of a search, so it reads the deferred copy: the click/keystroke that
    // changed a filter paints first and the list follows a frame later.
    const [filterData, setFilterData] = React.useState({});
    const deferredFilterData = React.useDeferredValue(filterData);
    const relevantItems = React.useMemo(
        () => getRelevantItems(deferredFilterData, itemData, hideSkins),
        [deferredFilterData, itemData, hideSkins]
    );
    const [itemsToShow, setItemsToShow] = React.useState(20);
    const itemsToLoad = 20;

    // Masterwork variants share a display name but keep separate history, so
    // group their records by masterwork level for MasterworkableItemTile.
    const historyByMasterwork = React.useMemo(() => {
        const out = {};
        for (const [key, records] of Object.entries(itemHistory || {})) {
            const item = itemData[key];
            if (!item || item.masterwork == null) continue;
            (out[item.name] ||= {})[item.masterwork] = records;
        }
        return out;
    }, [itemHistory, itemData]);

    function handleChange(data) {
        setFilterData(data);
        setItemsToShow(itemsToLoad);
    }

    const showMoreItems = React.useCallback(() => {
        setItemsToShow((s) => s + itemsToLoad);
    }, []);

    return (
        <div className={styles.container}>
            <main className={styles.main}>
                <h1>
                    <TranslatableText identifier="items.title"></TranslatableText>
                </h1>
                <SearchForm update={handleChange} itemData={itemData} options={searchOptions}></SearchForm>
                <BuildListPanel></BuildListPanel>
                <h4 className={styles.resultCount}>
                    <TranslatableText identifier="items.searchForm.itemsFound"></TranslatableText>{' '}
                    {Object.keys(deferredFilterData).length === 0
                        ? (totalCount ?? relevantItems.length)
                        : relevantItems.length}
                </h4>
                <div className={styles.historyLinkRow}>
                    <Link href="/items/changes" className={styles.historyLink}>
                        <TranslatableText identifier="items.changes.link"></TranslatableText>
                    </Link>
                    <Link href="/classes/changes" className={styles.historyLink}>
                        <TranslatableText identifier="classes.changes.link"></TranslatableText>
                    </Link>
                </div>
                {relevantItems.length === 0 ? (
                    <div className={styles.emptyState}>
                        <SpookyArt
                            name="spooky_assets_0011"
                            width={128}
                            style={{ display: 'block', margin: '0 auto 10px' }}
                        />
                        <b>
                            <TranslatableText identifier="items.noItemsFound"></TranslatableText>
                        </b>
                        <br />
                        <TranslatableText identifier="items.noItemsFoundHint"></TranslatableText>
                    </div>
                ) : (
                    <InfiniteScroll
                        className={styles.itemsContainer}
                        dataLength={itemsToShow}
                        next={showMoreItems}
                        hasMore={itemsToShow < relevantItems.length}
                    >
                        {relevantItems.slice(0, itemsToShow).map((name) => {
                            if (typeof name == 'object') {
                                return (
                                    <MasterworkableItemTile
                                        key={`${name[0].name}-${name[0].masterwork}`}
                                        name={name[0].name}
                                        item={name}
                                        itemData={itemData}
                                        historyByMasterwork={historyByMasterwork[name[0].name]}
                                        showListButton
                                        showFavouriteButton
                                    ></MasterworkableItemTile>
                                );
                            }
                            if (itemData[name].type == 'Charm') {
                                return (
                                    <CharmTile
                                        key={name}
                                        name={itemData[name].name}
                                        item={itemData[name]}
                                        history={itemHistory?.[name]}
                                        showListButton
                                        showFavouriteButton
                                    ></CharmTile>
                                );
                            }
                            if (itemData[name].type == 'Consumable' && itemData[name].effects != undefined) {
                                return (
                                    <ConsumableTile
                                        key={name}
                                        name={name}
                                        item={itemData[name]}
                                        history={itemHistory?.[name]}
                                        showListButton
                                    ></ConsumableTile>
                                );
                            }
                            return (
                                <ItemTile
                                    key={name}
                                    name={name}
                                    item={itemData[name]}
                                    history={itemHistory?.[name]}
                                    showListButton
                                    showFavouriteButton
                                ></ItemTile>
                            );
                        })}
                    </InfiniteScroll>
                )}
            </main>
        </div>
    );
}
