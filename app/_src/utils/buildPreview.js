// Link-preview helpers for the builder (used for og:/twitter: metadata server-side).
import { decodeBuildParam } from './builder/buildUrlCodec';
import CharmShortener from './builder/charmShortener';
import { stripSeahorseShortcode } from './buildEmoji';

function parseCharmPreview(charmValue, itemData) {
    if (!charmValue || charmValue === 'None') return { totalPower: 0, items: [] };
    if (!itemData) return { totalPower: 0, items: [] };

    try {
        const charmKeys = CharmShortener.parseCharmData(String(charmValue), itemData);
        const items = charmKeys
            .map((k) => itemData[k])
            .filter(Boolean)
            .map((c) => {
                const power = Number(c.power);
                return {
                    name: c.name,
                    power: Number.isFinite(power) ? power : null,
                    tier: c.tier || null,
                    class_name: c.class_name || null,
                };
            });

        const totalPower = charmKeys
            .map((k) => Number(itemData[k]?.power))
            .filter((p) => Number.isFinite(p))
            .reduce((sum, p) => sum + p, 0);

        return { totalPower, items };
    } catch (e) {
        return { totalPower: 0, items: [] };
    }
}

// The token stores Darkest Depths as region 2 and Celestial Zenith as region
// 3 (the builder maps 'dd'/'cz' onto those). They're only distinguishable
// from plain Isles/Ring when the build actually has CZ/DD abilities, so the
// label depends on hasCz.
export function getRegionLabel(region, hasCz = false) {
    if (hasCz) {
        if (region === 2) return 'Darkest Depths';
        if (region === 3) return 'Celestial Zenith';
    }
    if (region === 1) return 'Valley';
    if (region === 2) return 'Isles';
    if (region === 3) return 'Ring';
    return null;
}

export function getLinkPreviewData(build, itemData, skillsData) {
    const decoded = decodeBuildParam(build, itemData);
    if (!decoded) return null;

    try {
        const params = new URLSearchParams(decoded);
        const itemKey = (shortKey, fallback = 'None') => params.get(shortKey) || fallback;

        const items = {
            mainhand: itemKey('m'),
            offhand: itemKey('o'),
            helmet: itemKey('h'),
            chestplate: itemKey('c'),
            leggings: itemKey('l'),
            boots: itemKey('b'),
        };

        for (const key of Object.keys(items)) {
            if (!items[key] || !Object.keys(itemData).includes(items[key])) items[key] = 'None';
        }

        const charmValue = params.get('charm') || 'None';
        const charmPreview = parseCharmPreview(charmValue, itemData);

        const nameValue = params.get('name') || null;
        // Token names are client-supplied and can be arbitrarily long in
        // hand-made/legacy tokens; display names are capped like stored ones.
        let displayName = null;
        if (nameValue) {
            try {
                displayName = decodeURIComponent(nameValue).slice(0, 50);
            } catch (e) {
                displayName = nameValue.slice(0, 50);
            }
        }

        let className = params.get('cl') || null;
        // The binary token omits stats at their defaults, so a Ring build has
        // no region param at all. Number(null) would be 0, which would break
        // every region check - default to 3 when absent.
        const regionRaw = params.get('region');
        const region =
            regionRaw === null || regionRaw === ''
                ? 3
                : Number.isFinite(Number(regionRaw))
                  ? Number(regionRaw)
                  : 3;
        const ascRaw = params.get('asc');
        const ascension = Number.isFinite(Number(ascRaw)) ? Number(ascRaw) : 0;

        const skills = [];
        const skRaw = params.get('sk');
        if (skRaw) {
            for (const part of skRaw.split(',')) {
                const [id, pts] = part.split(':');
                const points = Number(pts);
                if (id && Number.isInteger(points) && points > 0) skills.push({ id, points });
            }
        }
        let spec = params.get('sp') || null;
        const specSkills = [];
        const sskRaw = params.get('ssk');
        if (sskRaw) {
            for (const part of sskRaw.split(',')) {
                const [id, pts] = part.split(':');
                const points = Number(pts);
                if (id && Number.isInteger(points) && points > 0) specSkills.push({ id, points });
            }
        }
        const enhancements = [];
        const enRaw = params.get('en');
        if (enRaw) {
            for (const key of enRaw.split(',')) {
                if (key) enhancements.push(key);
            }
        }
        // Celestial Zenith / Depths abilities (names only - rarity is gone,
        // everything is always Twisted; legacy "Name:rarity" parses to name).
        const czAbilities = [];
        const czRaw = params.get('cz');
        if (czRaw) {
            for (const part of czRaw.split(',')) {
                const name = part.split(':')[0];
                if (name) czAbilities.push(name);
            }
        }
        const czMode =
            czAbilities.length > 0 || params.get('czmode') === '1' || params.get('czmode') === 'true';
        // Resolve display names from the current skills data when available.
        // Tokens store skill ids, so this is also where class updates are
        // applied: an id the catalog no longer knows (a removed/renamed skill,
        // or a spec skill left behind by a respec) has no display name and is
        // dropped instead of being shown under its raw id or an old name.
        if (skillsData && Array.isArray(skillsData.classes)) {
            const classData = className
                ? skillsData.classes.find((c) => (c.className || '').toLowerCase() == className.toLowerCase())
                : null;
            // A class/spec that no longer exists cannot own any skills; clear
            // the labels too so a removed catalog entry never lingers on a card.
            if (className && !classData) {
                className = null;
                spec = null;
            }
            for (const skill of skills) {
                const match = classData ? classData.skills.find((s) => s.scoreboardId == skill.id) : null;
                if (match) {
                    skill.name = match.displayName;
                    skill.shortName = match.shortName;
                }
            }
            const specData = classData && spec ? classData.specs?.find((s) => s.specName == spec) : null;
            if (classData && spec && !specData) spec = null;
            for (const skill of specSkills) {
                const match = specData ? specData.specSkills.find((s) => s.scoreboardId == skill.id) : null;
                if (match) {
                    skill.name = match.displayName;
                    skill.shortName = match.shortName;
                }
            }
            for (let i = 0; i < enhancements.length; i++) {
                const id = enhancements[i];
                const match = classData ? classData.skills.find((s) => s.scoreboardId == id) : null;
                enhancements[i] = { id, name: match ? match.displayName : id };
            }
            for (let i = skills.length - 1; i >= 0; i--) {
                if (!skills[i].name) skills.splice(i, 1);
            }
            for (let i = specSkills.length - 1; i >= 0; i--) {
                if (!specSkills[i].name) specSkills.splice(i, 1);
            }
        }

        return {
            name: displayName,
            items,
            charms: charmPreview,
            className,
            skills,
            spec,
            specSkills,
            enhancements,
            czAbilities,
            czMode,
            ascension,
            region,
            // Human-readable region for DD/CZ builds ("Darkest Depths" /
            // "Celestial Zenith"); null for plain Valley/Isles/Ring, where
            // callers keep showing the compact "R1".."R3" form.
            regionLabel: czMode ? getRegionLabel(region, true) : null,
        };
    } catch (e) {
        return null;
    }
}

// Discord wraps long embed descriptions itself, so charm names just join in one line.
// `infusions` (optional) is a slot -> infusion-name map from the DB state.
export function getLinkPreviewDescription(build, itemData, skillsData, infusions) {
    const data = getLinkPreviewData(build, itemData, skillsData);
    if (!data) return '';

    const i = data.items;

    const formatItem = (itemKey) => {
        if (!itemKey || itemKey === 'None') return 'None';
        const displayName = itemData?.[itemKey]?.name || itemKey;
        // The card image already marks EX items with a purple tag, so the
        // text description must not repeat the prefix.
        return displayName.replace(/^EX\s+/, '');
    };

    const charmInline =
        data.charms.items.length === 0
            ? '🧿 Charms: None'
            : `🧿 Charms (${data.charms.totalPower}★): ${data.charms.items
                  .map((charm) => (charm.power != null ? `${charm.name} ${charm.power}★` : charm.name))
                  .join(', ')}`;    // The card image already shows class/spec/skills; the text keeps only gear + charms.
    const EMOJI = {
        mainhand: '⚔️',
        offhand: '🛡️',
        helmet: '⛑️',
        chestplate: '🦺',
        leggings: '👖',
        boots: '🥾',
    };

    const parts = [
        `${EMOJI.mainhand} ${formatItem(i.mainhand)}`,
        `${EMOJI.offhand} ${formatItem(i.offhand)}`,
        `${EMOJI.helmet} ${formatItem(i.helmet)}`,
        `${EMOJI.chestplate} ${formatItem(i.chestplate)}`,
        `${EMOJI.leggings} ${formatItem(i.leggings)}`,
        `${EMOJI.boots} ${formatItem(i.boots)}`,
    ];

    // Valley (1) and Isles (2) - including Darkest Depths - have no charms.
    if (data.region > 2) {
        parts.push(charmInline);
    }

    if (data.czAbilities.length > 0) {
        parts.push(`🔮 CZ: ${data.czAbilities.join(', ')}`);
    }

    if (data.ascension > 0) {
        parts.push(`🪜 Ascension ${data.ascension}`);
    }

    if (infusions && Object.keys(infusions).length > 0) {
        const names = Object.values(infusions).filter((v) => v && v !== 'None');
        if (names.length > 0) {
            parts.push(`✨ Infusions: ${names.join(', ')}`);
        }
    }

    // Discord renders newlines in embed descriptions.
    return parts.join('\n');
}

// The build name shown when the user hasn't typed one: "R3 Swordsage build" /
// "R1 Rogue build" (region 1-3, spec name if picked, otherwise the class),
// or "Darkest Depths Berserker build" for the special regions.
export function getEffectiveBuildName(data, buildName) {
    const explicitName = data?.name || (buildName && buildName !== 'Monumenta Builder' ? buildName : null);
    if (explicitName) return explicitName;
    if (data?.className) {
        const region = [1, 2, 3].includes(data.region) ? data.region : 3;
        const regionName = data.regionLabel || `R${region}`;
        return `${regionName} ${data.spec || data.className} build`;
    }
    return null;
}

export function getLinkPreviewTitle(build, itemData, buildName, skillsData) {
    const data = getLinkPreviewData(build, itemData, skillsData);
    const name = stripSeahorseShortcode(getEffectiveBuildName(data, buildName));
    return (name ? name + ' - ' : '') + 'Monumenta Builder';
}

// --- Shared skill/infusion sets (lib/sts-builds.js) ---
//
// Saved sets are plain JSON snapshots, not build tokens, so their payload is
// mapped onto the same shape getLinkPreviewData produces; the embed's
// SkillPanel/InfusionPanel can then render them unchanged.

export function getSetPreviewData(set, skillsData) {
    const payload = (set && set.payload) || {};
    const className = (set && set.className) || payload.cl || null;
    const spec = (set && set.spec) || payload.sp || null;
    const classData =
        className && skillsData && Array.isArray(skillsData.classes)
            ? skillsData.classes.find((c) => (c.className || '').toLowerCase() === String(className).toLowerCase())
            : null;
    const specData = classData && spec ? classData.specs?.find((s) => s.specName === spec) : null;
    const nameOf = (id) => {
        const match =
            classData?.skills?.find((s) => s.scoreboardId === id) ||
            specData?.specSkills?.find((s) => s.scoreboardId === id);
        return match ? match.displayName || match.name : id;
    };
    const parsePoints = (raw) =>
        Object.entries(raw && typeof raw === 'object' ? raw : {})
            .map(([id, points]) => ({ id, points: Number(points) }))
            .filter((s) => s.id && Number.isFinite(s.points) && s.points > 0)
            .map((s) => ({ ...s, name: nameOf(s.id) }));

    return {
        className,
        spec,
        skills: parsePoints(payload.sk),
        specSkills: parsePoints(payload.ssk),
        enhancements: Object.keys(payload.en || {}).map((id) => ({ id, name: nameOf(id) })),
        czAbilities: Object.keys(payload.cz || {}),
        infusions: payload.infusions && typeof payload.infusions === 'object' ? payload.infusions : null,
        points: payload.points && typeof payload.points === 'object' ? payload.points : null,
        revelation: Boolean(payload.revelation),
    };
}

const SET_SLOT_SHORT = {
    mainhand: 'MH',
    offhand: 'OH',
    helmet: 'HELM',
    chestplate: 'CHEST',
    leggings: 'LEGS',
    boots: 'BOOTS',
};

// Discord embed description for a shared set (skills or delve infusions).
export function getSetPreviewDescription(set, skillsData) {
    const data = getSetPreviewData(set, skillsData);
    const parts = [];
    if (set && set.kind === 'delve') {
        const entries = Object.entries(data.infusions || {}).filter(([, name]) => name && name !== 'None');
        if (entries.length > 0) {
            parts.push(
                `✨ Infusions: ${entries
                    .map(([slot, name]) => {
                        const level = data.points && data.points[slot];
                        return `${SET_SLOT_SHORT[slot] || slot} ${name}${level ? ` (Lv ${level})` : ''}`;
                    })
                    .join(', ')}`
            );
        }
        if (data.revelation) parts.push('🌟 Revelation');
        if (parts.length === 0) parts.push('An infusion set for the Monumenta builder.');
    } else {
        if (data.className) {
            const human = data.className.charAt(0).toUpperCase() + data.className.slice(1);
            parts.push(`🎓 ${human}${data.spec ? ` / ${data.spec}` : ''}`);
        }
        if (data.skills.length > 0) {
            parts.push(`⚔️ Skills: ${data.skills.map((s) => `${s.name} ${s.points}`).join(', ')}`);
        }
        if (data.specSkills.length > 0) {
            parts.push(`✨ Spec: ${data.specSkills.map((s) => `${s.name} ${s.points}`).join(', ')}`);
        }
        if (data.enhancements.length > 0) {
            parts.push(`💚 Enhanced: ${data.enhancements.map((e) => e.name).join(', ')}`);
        }
        if (data.czAbilities.length > 0) {
            parts.push(`🔮 CZ: ${data.czAbilities.join(', ')}`);
        }
        if (parts.length === 0) parts.push('A skill set for the Monumenta builder.');
    }
    return parts.join('\n');
}
