import dynamic from 'next/dynamic';
import styles from '../../styles/CharmSelector.module.css';
import TranslatableText from '../translatableText';
import SelectInput from '../items/selectInput';

const CharmTile = dynamic(() => import('../items/charmTile'));
import { useItemFavourites } from '../items/itemFavouritesContext';
import { useTranslation } from '../useTranslation';
import React from 'react';

// Human-readable ability text for a charm (stat names + values), so the
// selector search can match abilities, not just names.
function charmAbilityText(item) {
    if (!item?.stats) return '';
    const parts = [];
    for (const [stat, v] of Object.entries(item.stats)) {
        const value = typeof v === 'object' && v !== null ? v.value : v;
        if (value === undefined || value === null) continue;
        const human = stat
            .split('_')
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(' ');
        parts.push(`${Number(value) > 0 ? '+' : ''}${value} ${human}`);
    }
    return parts.join(', ');
}

let abilityCache = null;
function getAbilityTextMap(itemData) {
    if (abilityCache && abilityCache.data === itemData) return abilityCache.map;
    const map = new Map();
    for (const key of Object.keys(itemData)) {
        if (itemData[key].type === 'Charm') map.set(key, charmAbilityText(itemData[key]).toLowerCase());
    }
    abilityCache = { data: itemData, map };
    return map;
}

// display name -> charm item key, built once per itemData reference (like
// getAbilityTextMap above) so resolveCharmKey stops scanning the whole item DB.
let charmKeyCache = null;
function getCharmKeyMap(itemData) {
    if (charmKeyCache && charmKeyCache.data === itemData) return charmKeyCache.map;
    const map = new Map();
    for (const key of Object.keys(itemData)) {
        const charm = itemData[key];
        if (charm.type === 'Charm' && charm.name && !map.has(charm.name)) map.set(charm.name, key);
    }
    charmKeyCache = { data: itemData, map };
    return map;
}

// The charm list carries display names, but the item data is keyed by
// full item keys (e.g. "Event Horizon (orange_glazed_terracotta)"), which
// differ from the display name for some charms. Resolve either form.
export function resolveCharmKey(itemData, nameOrKey) {
    if (!nameOrKey) return null;
    if (itemData[nameOrKey]) return nameOrKey;
    return getCharmKeyMap(itemData).get(nameOrKey) || null;
}

// Effect summary: totals of every stat across all equipped charms. A stat
// locked by any charm (🔒) is exclusive: only the locked charm's value counts,
// other charms' contributions to that stat are ignored.
export function computeCharmTotals(itemData, charmNames) {
    const totals = {};
    for (const name of charmNames || []) {
        const key = resolveCharmKey(itemData, name);
        const stats = key ? itemData[key].stats : null;
        if (!stats) continue;
        for (const [stat, obj] of Object.entries(stats)) {
            if (!obj || typeof obj.value !== 'number') continue;
            if (obj.locked) {
                totals[stat] = { value: obj.value, locked: true };
            } else if (totals[stat]?.locked) {
                continue;
            } else {
                totals[stat] = { value: (totals[stat]?.value || 0) + obj.value };
            }
        }
    }
    return Object.fromEntries(Object.entries(totals).filter(([, obj]) => obj.value !== 0));
}

// Monumenta's NBT lore colors for positive and negative lines. On a single
// charm a color follows that charm's own value, but the summary shows the
// summed value, so these two are left to the sign-based fallback
// (CharmFormatter.statStyle) instead; other colors are special and inherited.
const SIGN_STAT_COLORS = new Set(['#4AC2E5', '#D02E28']);

// Per-stat display colors (from the API's NBT lore) for the equipped charms:
// the first charm that provides a stat defines the color of the summed line.
export function computeCharmStatColors(itemData, charmNames) {
    const colors = {};
    for (const name of charmNames || []) {
        const key = resolveCharmKey(itemData, name);
        const statColors = key ? itemData[key].statColors : null;
        if (!statColors) continue;
        for (const [stat, color] of Object.entries(statColors)) {
            if (!color || SIGN_STAT_COLORS.has(String(color).toUpperCase())) continue;
            if (!colors[stat]) colors[stat] = color;
        }
    }
    return colors;
}

// Skill names -> snake tokens ("Hand of Light" -> "hand_of_light"), used to
// match charm stats that name the skill they affect.
function skillTokens(names) {
    const tokens = new Set();
    for (const name of names || []) {
        const snake = String(name)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_|_$/g, '');
        if (snake) tokens.add(snake);
    }
    return tokens;
}

export default function CharmSelector({
    update,
    translatableName,
    itemData,
    hideList,
    charmNames,
    classSkillNames,
    specSkillNames,
    selectedClass,
}) {
    const t = useTranslation();
    const [warn, setWarn] = React.useState(null);
    const warnTimeoutRef = React.useRef();
    // Picking a charm in the dropdown adds it right away (matching the item
    // selectors, which have no separate add step); the picker falls back to
    // "None" so the next charm can be picked immediately.
    const [selectValue, setSelectValue] = React.useState('None');

    // Relevance rule: a charm is offered only if it is a Generalist charm, a
    // charm of the currently selected class, or one of its stats affects a
    // skill of the selected class or specialization. Class-owned charms are
    // always offered even when their stat names don't line up with a skill
    // name (e.g. alchemist potion charms like Oversized Flask). With no class
    // selected every charm is offered.
    const selectedClassName = selectedClass ? String(selectedClass).toLowerCase() : '';
    const relevantTokens = skillTokens([...(classSkillNames || []), ...(specSkillNames || [])]);
    const isCharmRelevant = (key) => {
        const charm = itemData[key];
        if (!charm || charm.type !== 'Charm') return false;
        if (relevantTokens.size === 0) return true;
        if (charm.class_name === 'Generalist') return true;
        if (selectedClassName && charm.class_name && charm.class_name.toLowerCase() === selectedClassName) return true;
        const stats = charm.stats || {};
        return Object.keys(stats).some((stat) => {
            const s = stat.toLowerCase();
            for (const token of relevantTokens) {
                if (s.includes(token)) return true;
            }
            return false;
        });
    };
    const { favouriteSet } = useItemFavourites();
    const charmName = (option) => (typeof option === 'object' ? option.label : itemData[option].name);

    const equippedCharmKeys = React.useMemo(
        () =>
            new Set(
                (charmNames || [])
                    .map((name) => resolveCharmKey(itemData, name))
                    .filter(Boolean)
            ),
        [charmNames, itemData]
    );

    // Pin the user's favourited charms to the top of the selector. Favourites
    // are stored by display name, while options are keyed by full item keys
    // ("Event Horizon (orange_glazed_terracotta)"), so compare against the
    // charm's display name. The sort is stable, so non-favourites keep their
    // original order.
    const charmOptions = React.useMemo(() => {
        const options = Object.keys(itemData)
            .filter(
                (key) =>
                    itemData[key].type === 'Charm' &&
                    isCharmRelevant(key) &&
                    !equippedCharmKeys.has(key)
            )
            // Custom charms may be keyed by id (when the name collides with an
            // existing item); always show the charm's name in the selector.
            .map((key) => (itemData[key].isCustomItem ? { value: key, label: itemData[key].name } : key));
        options.sort((a, b) => Number(favouriteSet.has(charmName(b))) - Number(favouriteSet.has(charmName(a))));
        return options;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [itemData, classSkillNames, specSkillNames, selectedClass, favouriteSet, equippedCharmKeys]);

    const maxPower = 12;
    const entries = charmNames || [];
    const usedPower = entries.reduce((sum, name) => {
        const key = resolveCharmKey(itemData, name);
        return sum + (key ? itemData[key].power || 0 : 0);
    }, 0);

    const abilityTextMap = getAbilityTextMap(itemData);
    const charmFilterOption = (option, input) => {
        const query = input.toLowerCase();
        if (option.label.toLowerCase().includes(query)) return true;
        const ability = abilityTextMap.get(option.value);
        return Boolean(ability && ability.includes(query));
    };

    function showWarn(message) {
        setWarn(message);
        if (warnTimeoutRef.current) clearTimeout(warnTimeoutRef.current);
        warnTimeoutRef.current = setTimeout(() => setWarn(null), 5000);
    }

    function processUpdate(updatedEntries) {
        setWarn(null);
        update(updatedEntries);
    }

    function addEntry(actualName) {
        const charm = actualName ? itemData[actualName] : null;
        if (!charm || charm.type !== 'Charm') return;
        if (!isCharmRelevant(actualName)) return;
        if (entries.some((name) => resolveCharmKey(itemData, name) === actualName)) {
            showWarn(`"${charm.name}" ${t('builder.charms.couldNotAdd')} ${t('builder.charms.alreadyEquipped')}.`);
            return;
        }
        // The 12 power budget is a hard cap: adding a charm that would push
        // the total over it is refused with an explanation instead of being
        // silently ignored.
        if (usedPower + (charm.power || 0) > maxPower) {
            showWarn(
                `"${charm.name}" ${t('builder.charms.couldNotAdd')} ${t('builder.charms.powerLimit')} (${usedPower}/${maxPower}).`
            );
            return;
        }

        // Locked charm stats (🔒) are exclusive: a charm that locks a stat
        // can't be combined with any other charm that carries that stat, in
        // either direction. Block the add and explain why.
        const newStats = charm.stats || {};
        const equipped = new Map(); // stat -> { name, locked }
        entries.forEach((name) => {
            const key = resolveCharmKey(itemData, name);
            const stats = key ? itemData[key]?.stats : null;
            if (!stats) return;
            for (const [stat, obj] of Object.entries(stats)) {
                if (obj && typeof obj.value === 'number')
                    equipped.set(stat, { name: itemData[key].name, locked: Boolean(obj.locked) });
            }
        });
        for (const [stat, obj] of Object.entries(newStats)) {
            if (!obj || typeof obj.value !== 'number') continue;
            const other = equipped.get(stat);
            if (!other) continue;
            if (other.locked || obj.locked) {
                showWarn(
                    `"${charm.name}" ${t('builder.charms.couldNotAdd')} ${t('builder.charms.lockedConflict')} "${other.name}" (${stat.replace(/_/g, ' ')}).`
                );
                return;
            }
        }

        processUpdate([...entries, actualName]);
    }

    function charmSelected(option) {
        if (option && option.value && option.value !== 'None') addEntry(option.value);
        setSelectValue('None');
    }

    return (
        <div className={`${styles.listSelectorContainer} p-1`}>
            <p className={`${styles.name} m-0 mb-1`}>
                <TranslatableText identifier={translatableName}></TranslatableText>
            </p>
            <div className={`${styles.listSelectorInputs} justify-content-center`}>
                <span className={styles.entryInput}>
                    <SelectInput
                        name="charm"
                        noneOption={true}
                        value={selectValue}
                        onChange={charmSelected}
                        sortableStats={charmOptions}
                        filterOption={charmFilterOption}
                        favouriteMatch={(option) => {
                            const key = resolveCharmKey(itemData, option.label);
                            return Boolean(key) && favouriteSet.has(itemData[key].name);
                        }}
                    ></SelectInput>
                </span>
            </div>
            <div
                className={`${styles.powerStars} justify-content-center`}
                role="status"
                aria-label={`${usedPower} of ${maxPower} charm points used, ${Math.max(maxPower - usedPower, 0)} unused`}
            >
                <span className={styles.powerCount}>
                    <span className={styles.usedPowerCount}>{Math.min(usedPower, maxPower)}</span>
                    <span className={styles.powerCountDivider}>/</span>
                    <span>{maxPower}</span>
                </span>
                <span className={styles.powerStarRail} aria-hidden="true">
                    <span className={styles.activeStars}>{'★'.repeat(Math.min(usedPower, maxPower))}</span>
                    <span className={styles.unusedStars}>{'☆'.repeat(Math.max(maxPower - usedPower, 0))}</span>
                </span>
            </div>
            {warn && (
                <div className={`${styles.charmLockedWarn} mt-1`} role="alert">
                    {warn}
                </div>
            )}
            {!hideList && (
                <div className={styles.listSelectorList}>
                    {entries.map((entry, index) => {
                        const entryKey = resolveCharmKey(itemData, entry);
                        if (!entryKey) return null;
                        return (
                            <span
                                key={index}
                                className={styles.entry}
                                onClick={() => processUpdate(entries.filter((_, i) => i != index))}
                            >
                                <CharmTile
                                    key={entryKey}
                                    name={itemData[entryKey].name}
                                    item={itemData[entryKey]}
                                ></CharmTile>
                            </span>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
