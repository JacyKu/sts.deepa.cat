import { getItemData, getSkillsData, getCzData } from './itemsData';
// Raw item types -> the builder slot they equip into, used to group the item
// filter's value dropdown per slot (shared with the items page's gear filter).
import { SLOT_BY_TYPE } from './itemSlots';

let groupsCache = null;
let groupsCacheKey = null;
let filterDataCache = null;
let filterDataCacheKey = null;

// Slot -> sorted list of distinct display names. getItemData returns the same
// object until the data files change, so the reference is a safe cache key.
async function getItemGroups() {
    const itemData = await getItemData();
    if (groupsCache && groupsCacheKey === itemData) return groupsCache;
    const groups = {};
    for (const [itemKey, item] of Object.entries(itemData)) {
        const slot = SLOT_BY_TYPE[item.type];
        if (!slot) continue;
        const name = item.name || itemKey;
        if (!groups[slot]) groups[slot] = [];
        if (!groups[slot].includes(name)) groups[slot].push(name);
    }
    for (const slot of Object.keys(groups)) {
        groups[slot].sort((a, b) => a.localeCompare(b));
    }
    groupsCache = groups;
    groupsCacheKey = itemData;
    return groups;
}

// Class / spec / item-group / skill options shared by the database and My
// Builds pages. Skill names are the full names stored in a build's
// skills_json (displayName, since some passives have no plain `name`).
// `skillMap` groups them per class (base skills + that class's spec skills) so
// the Skill filter can narrow down once a Class filter is chosen. The
// Celestial Zenith / Darkest Depths abilities are class-independent, so they
// only appear in the full `skillOptions` list (no Class filter selected).
export async function getBuildFilterData() {
    const [skillsData, czData, itemGroups] = await Promise.all([getSkillsData(), getCzData(), getItemGroups()]);
    if (
        filterDataCache &&
        filterDataCacheKey &&
        filterDataCacheKey.skillsData === skillsData &&
        filterDataCacheKey.czData === czData &&
        filterDataCacheKey.itemGroups === itemGroups
    ) {
        return filterDataCache;
    }
    // A missing/unreadable data file leaves the filter lists empty instead of
    // throwing (the pages keep rendering without filter options).
    const classes = skillsData && Array.isArray(skillsData.classes) ? skillsData.classes : [];
    const classOptions = classes.map((c) => c.className);
    const specMap = {};
    const skillMap = {};
    const skillNames = new Set();
    for (const c of classes) {
        specMap[c.className] = (c.specs || []).map((s) => s.specName);
        const list = [];
        for (const s of c.skills || []) {
            const label = s.displayName || s.name;
            if (label) list.push(label);
        }
        for (const sp of c.specs || []) {
            for (const s of sp.specSkills || []) {
                const label = s.displayName || s.name;
                if (label) list.push(label);
            }
        }
        skillMap[c.className] = [...new Set(list)].sort((a, b) => a.localeCompare(b));
        for (const label of skillMap[c.className]) skillNames.add(label);
    }
    for (const tree of (czData && czData.trees) || []) {
        for (const s of tree.skills || []) {
            const label = s.displayName || s.name;
            if (label) skillNames.add(label);
        }
    }
    const skillOptions = [...skillNames].sort((a, b) => a.localeCompare(b));
    filterDataCache = { classOptions, specMap, itemGroups, skillOptions, skillMap };
    filterDataCacheKey = { skillsData, czData, itemGroups };
    return filterDataCache;
}
