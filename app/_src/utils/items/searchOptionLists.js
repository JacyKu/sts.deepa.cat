import extras from '../../data/extras.json';
import quests from '../../data/quests.json';
import { displayTier } from './tierDisplay';
import { locationId } from './locationDisplay';

// Builds the serializable option lists used by the items search form. Kept
// separate from the React component so the server can precompute them for the
// initial HTML without shipping the whole item database to the client.
export function buildSearchOptionLists(itemData) {
    let sortableStats = [];
    let tiers = [];
    let locations = [];
    let pois = [];
    let charmStats = [];
    let baseItems = [];
    let effects = [];
    let charmPowers = [];
    let itemNames = Object.keys(itemData).filter((item) => itemData[item].type != 'Charm');
    let uniqueItemStats = {};
    for (let itemName of itemNames) {
        if (itemData[itemName].stats) {
            Object.keys(itemData[itemName].stats).forEach((stat) => {
                uniqueItemStats[stat] = 1;
            });
        }
    }
    Object.keys(uniqueItemStats).forEach((stat) => {
        sortableStats.push(
            stat
                .split('_')
                .map((part) => part[0].toUpperCase() + part.substring(1))
                .join(' ')
        );
    });
    let uniqueTiers = {};
    Object.keys(itemData)
        .map((item) => itemData[item].tier)
        .filter((tierName) => tierName != undefined)
        .forEach((tierName) => {
            uniqueTiers[tierName] = 1;
        });
    // Remove the Charm tier since there is a checkbox for it.
    delete uniqueTiers.Charm;
    Object.keys(uniqueTiers).forEach((tierName) => tiers.push({ value: tierName, label: displayTier(tierName) }));
    tiers.sort((a, b) => a.label.localeCompare(b.label));
    let charmNames = Object.keys(itemData).filter((item) => itemData[item].type == 'Charm');
    let uniqueCharmAttributes = {};
    for (let charmName of charmNames) {
        Object.keys(itemData[charmName].stats).forEach((attribute) => {
            uniqueCharmAttributes[attribute] = 1;
        });
    }
    Object.keys(uniqueCharmAttributes).forEach((attribute) => {
        charmStats.push(
            attribute
                .split('_')
                .map((part) => part[0].toUpperCase() + part.substring(1))
                .join(' ')
                .replace(' Flat', '')
                .replace(' Percent', ' %')
        );
    });
    let uniqueEffects = {};
    let consumableNames = Object.keys(itemData).filter((item) => itemData[item].type === 'Consumable');
    for (let name of consumableNames) {
        let item = itemData[name];
        if (Array.isArray(item.effects)) {
            item.effects.forEach((effect) => {
                if (effect.EffectType) {
                    uniqueEffects[effect.EffectType] = 1;
                }
            });
        }
    }
    Object.keys(uniqueEffects).forEach((effect) => {
        let formatted = effect.replace('damage', 'Damage');
        formatted = formatted.replace(/([a-z])([A-Z])/g, '$1 $2');
        effects.push(formatted);
    });
    let uniqueLocations = {};
    Object.keys(itemData).forEach((item) => {
        const { location } = itemData[item];
        if (location == undefined) return;
        const id = locationId(itemData[item]);
        if (!(location in uniqueLocations) || (!uniqueLocations[location] && id)) {
            uniqueLocations[location] = id || null;
        }
    });
    Object.keys(uniqueLocations).forEach((locationName) => {
        const id = uniqueLocations[locationName];
        const suffix = id ? ` (${id})` : '';
        const obfuscated = /[A-Za-z]?x{4,}/.test(locationName);
        if (obfuscated) {
            locations.push({ value: locationName, label: `${locationName}${suffix}`, obfuscated: true });
        } else {
            locations.push(id ? { value: locationName, label: `${locationName}${suffix}` } : locationName);
        }
    });
    let uniquePowers = {};
    Object.keys(itemData)
        .filter((item) => itemData[item].type == 'Charm')
        .forEach((item) => {
            const power = itemData[item].power;
            if (power !== undefined && power !== null) {
                uniquePowers[power] = 1;
            }
        });
    Object.keys(uniquePowers)
        .sort((a, b) => a - b)
        .forEach((power) => charmPowers.push(Number(power)));
    let uniqueBaseItems = {};
    Object.keys(itemData)
        .map((item) => itemData[item].base_item)
        .filter((baseItemName) => baseItemName != undefined)
        .forEach((baseItemName) => {
            uniqueBaseItems[baseItemName] = 1;
        });
    Object.keys(uniqueBaseItems).forEach((baseItemName) => baseItems.push(baseItemName));
    let uniquePois = {};
    Object.keys(extras)
        .filter((extra) => extras[extra].poi != undefined)
        .map((extra) => extras[extra].poi)
        .forEach((poiName) => {
            uniquePois[poiName] = 1;
        });
    Object.keys(uniquePois).forEach((poiName) => pois.push(poiName));
    const questOptions = [
        ...(quests.quests || []).map(({ code, name }) => ({ value: code, label: name })),
        ...Object.entries(quests.manual || {}).map(([code, entry]) => ({
            value: code,
            label: typeof entry === 'string' ? entry : entry && entry.name,
        })),
    ]
        .filter((option) => option.value && option.label)
        .sort((a, b) => a.label.localeCompare(b.label));
    return { sortableStats, tiers, locations, pois, charmStats, baseItems, effects, charmPowers, questOptions };
}
