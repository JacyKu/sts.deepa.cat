'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import BuildEmojiText from './buildEmojiText';
import MarkdownText from './markdownText';
import { stripSeahorseShortcode } from '../utils/buildEmoji';
import styles from '../styles/Database.module.css';
import { formatDateString } from '../utils/dateFormat';
import itemsStyles from '../styles/Items.module.css';
import { getMappedSpriteClass, normalizeSpriteToken } from '../utils/items/spritesheetMap';
import { getSpriteStyle, hasSpriteClass } from '../utils/items/spritePositions';
import { displayTier } from '../utils/items/tierDisplay';
import { locationText } from '../utils/items/locationDisplay';
import { useLocationIds } from './items/locationIdsContext';
import { useItemSpriteMap } from './useItemSpriteMap';
import { getMinecraftTextureKey } from '../utils/items/minecraftFallback';
import { loadSkills, loadCz } from '../utils/siteDataClient';
import { useCardItemsFirst } from './items/cardItemsFirstContext';
import { useLowResource } from './lowResourceContext';
import Enchants from './items/enchants';
import CharmFormatter from '../utils/items/charmFormatter';
import { useInView } from './inView';
import { useTranslation } from './useTranslation';
import { resolveAvatarUrl } from '../utils/avatarUrl';

let spriteClassNames = null;
function collectSpriteClassNames() {
    const names = new Set();
    try {
        for (const sheet of document.styleSheets) {
            let rules;
            try {
                rules = sheet.cssRules;
            } catch (e) {
                continue;
            }
            if (!rules) continue;
            for (const rule of rules) {
                const text = rule && rule.selectorText;
                if (!text) continue;
                if (/^\.[A-Za-z0-9_][A-Za-z0-9_-]*$/.test(text)) names.add(text.slice(1));
            }
        }
    } catch (e) {}
    return names;
}

// Per-build-item detail lookup cache, shared across cards.
const itemDetailCache = new Map();

// Tooltips for the card chips need the skills/CZ data (full names +
// descriptions). Fetched once per page load and shared across cards.
let buildDetailPromise = null;

// Strip the formatting glyphs the raw skill/class descriptions use.
function cleanDescription(desc) {
    return String(desc || '')
        .replace(/[\u25B6\u25AA\u25CF\u2022\u25A0\u25C6\u2605\u2606]/g, '\n')
        .replace(/[\u{1F5E1}]/gu, '')
        .replace(/\(\s*\)/g, '')
        .split('\n')
        .map((line) => line.replace(/^[\u25C6\u00B7\u2013\u2014\s]+/, '').trim())
        .filter(Boolean)
        .join('\n');
}

// Replaces #{Common|Uncommon|...} templates in CZ/Depths ability descriptions
// with the value for the Twisted level - rarity is gone, everything is Twisted.
function formatCzDescription(desc, t) {
    const KEYBINDS = {
        'key.attack': t('builder.keybinds.leftButton'),
        'key.use': t('builder.keybinds.rightButton'),
        'key.swapOffhand': t('builder.keybinds.swap'),
        'key.drop': t('builder.keybinds.drop'),
    };
    return String(desc || '')
        .replace(/#\{([^}]+)\}/g, (match, group) => {
            const values = group.split('|');
            const v = values[values.length - 1];
            return v === undefined ? match : v;
        })
        .replace(/key\.\w+/g, (match) => KEYBINDS[match] || match);
}

export function preloadBuildDetails() {
    loadBuildDetails();
}

function loadBuildDetails() {
    if (!buildDetailPromise) {
        buildDetailPromise = Promise.all([loadSkills().catch(() => null), loadCz().catch(() => null)]).then(
            ([skills, cz]) => {
                const skill = new Map();
                const klass = new Map();
                const spec = new Map();
                for (const c of (skills && skills.classes) || []) {
                    if (c.className) {
                        const passive = c.classPassive;
                        klass.set(
                            c.className,
                            cleanDescription(
                                passive && Array.isArray(passive.descriptions) ? passive.descriptions[0] : ''
                            )
                        );
                    }
                    for (const s of c.skills || []) {
                        if (s.name && !skill.has(s.name)) {
                            skill.set(s.name, {
                                displayName: s.displayName || s.name,
                                description: cleanDescription(s.simpleDescription),
                            });
                        }
                    }
                    for (const sp of c.specs || []) {
                        const first = (sp.specSkills || [])[0];
                        if (sp.specName && !spec.has(sp.specName)) {
                            spec.set(sp.specName, first ? cleanDescription(first.simpleDescription) : '');
                        }
                        for (const s of sp.specSkills || []) {
                            if (s.name && !skill.has(s.name)) {
                                skill.set(s.name, {
                                    displayName: s.displayName || s.name,
                                    description: cleanDescription(s.simpleDescription),
                                });
                            }
                        }
                    }
                }
                const czAbilities = new Map();
                for (const t of (cz && cz.trees) || []) {
                    for (const a of t.skills || []) {
                        czAbilities.set(a.name, { zenith: a.zenith_description, depths: a.depths_description });
                    }
                }
                return { skill, klass, spec, cz: czAbilities };
            }
        );
    }
    return buildDetailPromise;
}

// One build card in the public database / favourites / my-builds grids.
// The optional children render inside the card (after the bottom row), so
// pages like "My Builds" can embed management buttons in the card itself.
// `onAddCompare` (database page) shows the "add to comparison" picker
// button below the layout-swap button; `compareActive` marks it selected.
function BuildCard({ build, user, base, onToggleFavourite, onAddCompare, compareActive, children, eager = false }) {
    const t = useTranslation();
    const router = useRouter();
    const { itemsFirst: globalItemsFirst } = useCardItemsFirst();
    const { useIds: locationIds } = useLocationIds();
    // The card's swap button overrides the global setting for this card only;
    // null follows the global default set on the settings page.
    const [layoutOverride, setLayoutOverride] = React.useState(null);
    const itemsFirst = layoutOverride === null ? globalItemsFirst : layoutOverride;
    const { lowRes } = useLowResource();
    const [favBusy, setFavBusy] = React.useState(false);
    const [copiedLink, setCopiedLink] = React.useState(false);
    const copiedLinkTimer = React.useRef(null);
    const [expanded, setExpanded] = React.useState(false);
    const [sideOpen, setSideOpen] = React.useState(false);
    const [side, setSide] = React.useState('right');
    const spriteMap = useItemSpriteMap();
    const [openItem, setOpenItem] = React.useState(null);
    const [detail, setDetail] = React.useState(null);
    const [buildDetails, setBuildDetails] = React.useState(null);
    const [isTouch, setIsTouch] = React.useState(false);
    // Portal tooltip for chips inside the scrolling side panel: rendered to
    // document.body so it always overlays the card/panel edges instead of
    // being clipped by the panel's overflow.
    const [tip, setTip] = React.useState(null); // { left, top, s }
    const hoverTimer = React.useRef(null);
    const cardRef = React.useRef(null);
    const { inView, minHeight } = useInView(cardRef, { eager });

    React.useEffect(() => {
        // Touch devices have no hover: the card expands on the first tap and
        // shows its items inline instead of the hover side panel.
        setIsTouch(
            typeof window !== 'undefined' &&
                Boolean(window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches)
        );
    }, []);

    React.useEffect(
        () => () => {
            if (copiedLinkTimer.current) clearTimeout(copiedLinkTimer.current);
        },
        []
    );

    React.useEffect(() => {
        let active = true;
        loadBuildDetails().then((d) => {
            if (active) setBuildDetails(d);
        });
        return () => {
            active = false;
        };
    }, []);

    // Animate the side panel in on the frame after it mounts.
    React.useEffect(() => {
        if (!expanded) return;
        const id = requestAnimationFrame(() => setSideOpen(true));
        return () => {
            cancelAnimationFrame(id);
            setSideOpen(false);
        };
    }, [expanded]);

    // Offscreen cards render an empty placeholder before any of the expensive
    // per-build work below (JSON parsing, sprite lookups, chip tooltips) -
    // /builds renders every owned build at once and re-renders on each
    // keystroke.
    if (!inView) {
        return (
            <Link
                ref={cardRef}
                href={base + build.url}
                className={`${styles.card}${expanded ? ` ${styles.cardExpanded}` : ''}`}
                style={{ minHeight }}
            />
        );
    }

    function onCardEnter() {
        if (isTouch) return;
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
        hoverTimer.current = setTimeout(() => {
            const rect = cardRef.current?.getBoundingClientRect();
            setSide(rect && rect.right + 340 > window.innerWidth - 8 ? 'left' : 'right');
            setExpanded(true);
        }, 400);
    }

    function onCardLeave() {
        if (isTouch) return;
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
        hoverTimer.current = null;
        setExpanded(false);
        setOpenItem(null);
        setDetail(null);
        setTip(null);
    }

    // Touch devices: the first tap on the card expands the items instead of
    // navigating; once expanded, tapping the card's upper area opens the build
    // page (item rows stop propagation in their own click handler).
    function onCardClick(event) {
        // Any interactive child (buttons, inputs, labels, author link) must
        // never fall through to opening the build page. Most children stop the
        // event themselves; this is a final safety net.
        const target = event.target;
        const interactive =
            target && typeof target.closest === 'function'
                ? target.closest('button, input, select, textarea, label, a[href]')
                : null;
        if (interactive) {
            event.stopPropagation();
            return;
        }
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }
        if (!isTouch || expanded) {
            event.preventDefault();
            router.push(base + build.url);
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        setExpanded(true);
    }

    function onRowClick(i, item) {
        if (openItem === i) {
            setOpenItem(null);
            setDetail(null);
            return;
        }
        setOpenItem(i);
        // Custom items are not in the static items API; their stats come with
        // the build annotation instead.
        const custom = customByName.get(item.n);
        if (custom) {
            setDetail({
                name: custom.name,
                type: custom.type,
                base_item: custom.baseItem,
                stats: custom.stats,
                statColors: custom.statColors,
                isCustomItem: true,
            });
            return;
        }
        const cacheKey = `${item.n}|${item.pw || ''}`;
        const cached = itemDetailCache.get(cacheKey);
        if (cached) {
            setDetail(cached);
            return;
        }
        const query = new URLSearchParams({ name: item.n });
        if (item.c) {
            query.set('type', 'charm');
            query.set('power', String(item.pw || ''));
        }
        fetch(`/api/v2/items?${query}`)
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((data) => {
                if (data.item) {
                    itemDetailCache.set(cacheKey, data.item);
                    setDetail(data.item);
                }
            })
            .catch(() => {});
    }

    // Author avatars are usually a Discord CDN hash, but accounts that picked
    // their Minecraft head as profile picture store a (relative) image URL.
    function avatarUrl(id, avatar) {
        return resolveAvatarUrl(id, avatar);
    }

    function toggleFavourite(event) {
        event.preventDefault();
        event.stopPropagation();
        if (favBusy) return;
        // Only signed-in Discord users may like builds; the server enforces
        // this too (401). Without a session the button does nothing.
        if (!user) return;
        setFavBusy(true);
        fetch(`/api/v2/builds/${build.id}/favourite`, {
            method: build.myFavourite ? 'DELETE' : 'POST',
        })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then(() => onToggleFavourite && onToggleFavourite(build.id, !build.myFavourite))
            .catch(() => {})
            .finally(() => setFavBusy(false));
    }

    // Copy this build's short link (/b/v<version>/<id>). The card itself is a link, so
    // the button stops the click from navigating.
    function copyBuildLink(event) {
        event.preventDefault();
        event.stopPropagation();
        const url = window.location.origin + base + build.url;
        if (!navigator.clipboard) {
            window.alert(t('builder.errors.clipboardCopyFailed'));
            return;
        }
        navigator.clipboard.writeText(url).then(
            () => {
                setCopiedLink(true);
                if (copiedLinkTimer.current) clearTimeout(copiedLinkTimer.current);
                copiedLinkTimer.current = setTimeout(() => setCopiedLink(false), 1600);
            },
            () => {}
        );
    }

    const displayName = build.name || t('builds.unnamed');
    const avatar = avatarUrl(build.authorId, build.authorAvatar);

    // Chip hover tooltips: full name + description for the class, spec and
    // ability chips (abilities are stored as abbreviations).
    const chipTooltipStyle = { display: 'inline-flex', alignItems: 'center', gap: 5 };
    const classInfo = buildDetails && build.class ? buildDetails.klass.get(build.class) : null;
    const specInfo = buildDetails && build.spec ? buildDetails.spec.get(build.spec) : null;
    const skillInfo = (s) => (buildDetails ? buildDetails.skill.get(s.f) : null);
    const czInfo = (s) => (buildDetails ? buildDetails.cz.get(s.f) : null);
    const czDescription = (s) => {
        const info = czInfo(s);
        if (!info) return null;
        const raw = build.region === 'Darkest Depths' ? info.depths : info.zenith;
        return formatCzDescription(raw, t);
    };

    let skills = [];
    if (build.skillsJson || build.skills_json) {
        try {
            const parsed = JSON.parse(build.skillsJson || build.skills_json);
            skills = (Array.isArray(parsed) ? parsed : []).map((s) => {
                if (typeof s === 'string') {
                    // Legacy rows stored plain skill names - abbreviate them.
                    const words = s.split(/\s+/).filter(Boolean);
                    const n =
                        words.length >= 2
                            ? (words[0][0] + words[1][0]).toUpperCase()
                            : (words[0] || '?')[0].toUpperCase();
                    return { n, f: s, g: 'b', e: 0 };
                }
                return s;
            });
        } catch (e) {
            skills = [];
        }
    }

    // Embed chip colors: base / spec / enhanced / CZ (always Twisted).
    const SKILL_COLORS = { b: '#C084FC', s: '#7CC4FF' };
    const CZ_COLOR = '#703663';
    const skillColor = (s) => (s.g === 'c' ? CZ_COLOR : s.e ? '#7EE787' : SKILL_COLORS[s.g] || SKILL_COLORS.b);
    const czIcon = (s) =>
        `${base}/images/cz/${String(s.f || s.n)
            .toLowerCase()
            .replace(/ /g, '_')
            .replace(/'/g, '')}.png`;
    const skillIcon = (s) =>
        `${base}/images/skills/${String(s.f || s.n)
            .toLowerCase()
            .replace(/ /g, '_')
            .replace(/'/g, '')}.png`;
    const treeIcon = (t) => `${base}/images/cz/${String(t).toLowerCase().replace(/ /g, '_').replace(/'/g, '')}.png`;

    let items = [];
    if (build.itemsJson || build.items_json) {
        try {
            const parsed = JSON.parse(build.itemsJson || build.items_json);
            items = (Array.isArray(parsed) ? parsed : []).map((s) => (typeof s === 'string' ? { n: s } : s));
        } catch (e) {
            items = [];
        }
    }

    // Custom items the build references (annotated by the builds API from the
    // token's item hashes) and whether the author left notes. Builds saved
    // before custom items were kept in items_json still get the missing ones
    // merged into the item list here, so the card can show the custom item and
    // its texture. The notes themselves open below the card on hover.
    const customItems = Array.isArray(build.customItems) ? build.customItems : [];
    const customByName = new Map(customItems.map((item) => [item.name, item]));
    const hasNotes = typeof build.notes === 'string' && build.notes.trim().length > 0;
    const missingCustom = customItems.filter((item) => item.slot && !items.some((entry) => entry.n === item.name));
    if (missingCustom.length > 0) {
        const SLOT_ORDER = ['mainhand', 'offhand', 'helmet', 'chestplate', 'leggings', 'boots'];
        const bySlot = new Map(items.filter((entry) => entry.sl && !entry.c).map((entry) => [entry.sl, entry]));
        for (const item of missingCustom) {
            bySlot.set(item.slot, { n: item.name, b: item.baseItem || undefined, sl: item.slot });
        }
        const equipment = SLOT_ORDER.map((slot) => bySlot.get(slot)).filter(Boolean);
        const rest = items.filter((entry) => entry.c || !entry.sl);
        items = [...equipment, ...rest];
    }

    // Sprite class resolution mirrors the items page: explicit map entry, else
    // a minecraft texture keyed by the base item. Charms fall back to their
    // class default texture on the charmsheet (tier/class/power based), like
    // charmTile does. Before the map has loaded, render a plain placeholder.
    const SLOT_LABELS = {
        mainhand: 'items.type.mainhand',
        offhand: 'items.type.offhand',
        helmet: 'items.type.helmet',
        chestplate: 'items.type.chestplate',
        leggings: 'items.type.leggings',
        boots: 'items.type.boots',
    };
    function doesStyleExist(className) {
        if (spriteClassNames === null) spriteClassNames = collectSpriteClassNames();
        return spriteClassNames.has(className);
    }
    function charmDefaultClass(item) {
        const tier = item.t || 'Base';
        const cls = item.c || 'Generalist';
        const power = item.pw || 1;
        let image;
        if (tier === 'Epic') {
            image = `Epic-Charm-${power}`;
        } else {
            const prefix = cls === 'Alchemist' ? 'Alch' : cls === 'Generalist' ? 'Gen' : cls;
            image = `${prefix}-Charm${tier === 'Base' ? '' : `-${tier}`}-${power}`;
        }
        return `monumenta-${image}`;
    }
    function itemSprite(item) {
        // Custom items render their own texture when the referenced token is
        // part of the spritesheet; otherwise they fall back like unknown items.
        const custom = customByName.get(item.n);
        if (custom && custom.textureToken && hasSpriteClass(`monumenta-${custom.textureToken}`)) {
            return `monumenta-items monumenta-${normalizeSpriteToken(custom.textureToken)}`;
        }
        const mapped = getMappedSpriteClass(spriteMap, item.n);
        if (mapped && (hasSpriteClass(mapped) || doesStyleExist(mapped))) return `monumenta-items ${mapped}`;
        if (spriteMap) {
            if (item.c) {
                const named = `monumenta-${item.n
                    .replaceAll(' ', '-')
                    .replaceAll('_', '-')
                    .replaceAll("'", '')
                    .trim()}`;
                if (doesStyleExist(named)) return `monumenta-charms ${named}`;
                return `monumenta-charms ${charmDefaultClass(item)}`;
            }
            return `minecraft minecraft-${getMinecraftTextureKey(item.b)}`;
        }
        return null;
    }
    const itemStars = (item, isCustom) => {
        if (item.c) {
            return (Number(item.pw) || 0) > 0 ? (
                <span className={styles.previewStars}>{'★'.repeat(Number(item.pw) || 0)}</span>
            ) : null;
        }
        if (item.sl && SLOT_LABELS[item.sl]) {
            return (
                <span className={`${styles.previewSlot}${isCustom ? ` ${styles.customItem}` : ''}`}>
                    {t(SLOT_LABELS[item.sl])}
                </span>
            );
        }
        return null;
    };

    function renderItemRow(item, i) {
        const cls = itemSprite(item);
        const isCustom = customByName.has(item.n);
        return (
            <div key={i} className={styles.previewRowWrap}>
                <div
                    className={`${styles.previewRow}${openItem === i ? ` ${styles.previewRowOpen}` : ''}`}
                    data-route-loading-ignore=""
                    onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onRowClick(i, item);
                    }}
                >
                    <span className={styles.previewIcon}>
                        {lowRes ? (
                            <span className={styles.previewLowRes} aria-hidden="true" />
                        ) : cls ? (
                            <span
                                className={`${styles.previewSprite} ${cls}`}
                                style={getSpriteStyle(cls)}
                                aria-hidden="true"
                            />
                        ) : null}
                    </span>
                    <span className={styles.previewInfo}>
                        <span className={`${styles.previewName}${isCustom ? ` ${styles.customItem}` : ''}`}>
                            {item.n}
                        </span>
                        {itemStars(item, isCustom)}
                    </span>
                </div>
                {openItem === i && detail && (
                    <div className={styles.itemDetail}>
                        <div className={styles.itemDetailName}>{detail.name || item.n}</div>
                        <div className={styles.itemDetailInfo}>
                            {detail.type ? detail.type.replace('<M>', '') : ''}
                            {detail.type && detail.base_item ? ' - ' : ''}
                            {detail.base_item || ''}
                        </div>
                        {detail.type === 'Charm' ? (
                            <>
                                <div className={styles.itemDetailInfo}>
                                    <span className={styles.previewStars}>{'★'.repeat(Number(item.pw) || 0)}</span>
                                    {detail.class_name ? ` - ${detail.class_name}` : ''}
                                </div>
                                {CharmFormatter.formatCharm(detail.stats, detail.statColors)}
                            </>
                        ) : (
                            <Enchants item={detail} />
                        )}
                        <div className={styles.itemDetailInfo}>
                            {detail.region ? `${detail.region} ` : ''}
                            {displayTier(detail.tier) || ''}
                        </div>
                        <div className={styles.itemDetailInfo}>{locationText(detail, locationIds)}</div>
                    </div>
                )}
            </div>
        );
    }

    // Compact icon strip used on the card face when items take the inline
    // slot (either via the "items first" toggle, or because the build has no
    // skills to show). Small sprites with a slot-type abbreviation under
    // each (charm power stars for charms), and the item name on hover.
    const SLOT_ABBR = {
        mainhand: 'builds.slotAbbr.mainhand',
        offhand: 'builds.slotAbbr.offhand',
        helmet: 'builds.slotAbbr.helmet',
        chestplate: 'builds.slotAbbr.chestplate',
        leggings: 'builds.slotAbbr.leggings',
        boots: 'builds.slotAbbr.boots',
    };
    function renderItemStrip() {
        // Charms always start on their own line: the card is just wide
        // enough for seven charm icons (the charm cap), so the whole charm
        // set fits on one wrapped line instead of mixing with equipment.
        const equipment = items.filter((item) => !item.c);
        const charms = items.filter((item) => item.c);
        const renderIcon = (item, i) => {
            const cls = itemSprite(item);
            const isCustom = customByName.has(item.n);
            return (
                <span key={i} className={`${styles.itemStripWrap} ${itemsStyles.enchantTooltip}`}>
                    <span className={styles.itemStripIcon}>
                        {lowRes ? (
                            <span className={styles.stripLowRes} aria-hidden="true" />
                        ) : cls ? (
                            <span
                                className={`${styles.previewSprite} ${cls}`}
                                style={getSpriteStyle(cls)}
                                aria-hidden="true"
                            />
                        ) : null}
                    </span>
                    <span className={`${styles.itemStripLabel}${isCustom ? ` ${styles.customItem}` : ''}`}>
                        {item.c ? '★'.repeat(Math.min(5, Number(item.pw) || 0)) : item.sl && t(SLOT_ABBR[item.sl])}
                    </span>
                    <span className={itemsStyles.enchantTooltipText}>
                        <span className={isCustom ? styles.customItem : undefined} style={{ fontWeight: 600 }}>
                            {item.n}
                        </span>
                        {item.b && item.b !== item.n && (
                            <span style={{ display: 'block', marginTop: 3 }}>{item.b}</span>
                        )}
                    </span>
                </span>
            );
        };
        return (
            <div className={styles.itemStrip}>
                {equipment.map(renderIcon)}
                {charms.length > 0 && <span className={styles.itemStripBreak} aria-hidden="true" />}
                {charms.map(renderIcon)}
            </div>
        );
    }

    // Skill chip. Inline on the card face it shows the two-letter
    // abbreviation with a hover tooltip; the extended side panel passes
    // `full` so the full skill name is displayed instead, and its tooltip is
    // rendered through a portal (the panel clips absolutely-positioned
    // tooltips at its edges).
    function renderSkillChip(s, i, full) {
        return (
            <span
                key={i}
                className={`${styles.skillChip}${full ? ` ${styles.skillChipFull}` : ` ${itemsStyles.enchantTooltip}`}`}
                style={{ color: skillColor(s) }}
                onMouseEnter={
                    full
                        ? (e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              setTip({ left: rect.left + rect.width / 2, top: rect.top - 6, s });
                          }
                        : undefined
                }
                onMouseLeave={full ? () => setTip(null) : undefined}
            >
                {s.g === 'c' ? (
                    <img
                        className={`${styles.classIcon} ${styles.frameCrop}`}
                        src={czIcon(s)}
                        alt=""
                        width={24}
                        height={24}
                        loading={eager ? 'eager' : 'lazy'}
                        decoding="async"
                        onError={(e) => {
                            e.currentTarget.style.display = 'none';
                        }}
                    />
                ) : (
                    <img
                        className={styles.classIcon}
                        src={skillIcon(s)}
                        alt=""
                        width={24}
                        height={24}
                        loading={eager ? 'eager' : 'lazy'}
                        decoding="async"
                        onError={(e) => {
                            e.currentTarget.style.display = 'none';
                        }}
                    />
                )}
                <span className={styles.skillAbbr}>{full ? s.f : s.n}</span>
                {Number(s.p) > 0 && (
                    <span className={styles.skillPoints}>
                        {s.p}
                        {s.e ? '*' : ''}
                    </span>
                )}
                {!full && (
                    <span className={itemsStyles.enchantTooltipText}>
                        <span style={{ fontWeight: 600 }}>{s.f}</span>
                        {(s.g === 'c' ? czDescription(s) : skillInfo(s)?.description) && (
                            <span style={{ display: 'block', marginTop: 3, whiteSpace: 'pre-line' }}>
                                {s.g === 'c' ? czDescription(s) : skillInfo(s).description}
                            </span>
                        )}
                    </span>
                )}
            </span>
        );
    }

    // Layout: default shows the skill chips on the card and the items in the
    // hover panel; the "items first" toggle swaps them. A build with no
    // skills falls back to the item strip so the card isn't empty.
    const showItemStrip = itemsFirst || skills.length === 0;
    // Whether the hover side extension has anything to show; the notes panel
    // only stretches over it when it is actually open.
    const sideHasContent = itemsFirst ? skills.length > 0 : items.length > 0;

    return (
        <article
            ref={cardRef}
            role="link"
            tabIndex={0}
            data-route-href={base + build.url}
            className={`${styles.card}${expanded ? ` ${styles.cardExpanded}` : ''}`}
            onMouseEnter={onCardEnter}
            onMouseLeave={onCardLeave}
            onClick={onCardClick}
            onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    router.push(base + build.url);
                }
            }}
        >
            <div className={styles.cardTop}>
                <div className={styles.cardTitle} title={stripSeahorseShortcode(displayName)}>
                    <BuildEmojiText text={displayName} />
                </div>
                <span className={styles.cardTopBtns}>
                    <button
                        type="button"
                        className={`${styles.favBtn}${build.myFavourite ? ` ${styles.favBtnOn}` : ''}`}
                        onClick={toggleFavourite}
                        aria-label={t('builds.toggleFavourite')}
                    >
                        <span className={itemsStyles.enchantTooltip} style={chipTooltipStyle}>
                            <svg viewBox="0 0 512 512" width="15" height="15" aria-hidden="true">
                                <path
                                    fill={build.myFavourite ? 'currentColor' : 'none'}
                                    stroke="currentColor"
                                    strokeWidth="36"
                                    d="M47.6 300.4 228.3 469.1c7.5 7 17.4 10.9 27.7 10.9s20.2-3.9 27.7-10.9L464.4 300.4c30.4-28.3 47.6-68 47.6-109.5v-5.8c0-69.9-50.5-129.5-119.4-141C347 36.5 300.6 51.4 268 84L256 96.5 244 84c-32.6-32.6-79-47.5-124.6-39.9C50.5 55.6 0 115.2 0 185.1v5.8c0 41.5 17.2 81.2 47.6 109.5z"
                                />
                            </svg>
                            <span className={styles.favCount}>{build.favouriteCount || 0}</span>
                            <span className={itemsStyles.enchantTooltipText}>
                                {build.myFavourite
                                    ? t('builds.removeFromFavourites')
                                    : user
                                      ? t('builds.addToFavourites')
                                      : t('builds.loginToFavourite')}
                            </span>
                        </span>
                    </button>
                    <button
                        type="button"
                        className={styles.swapLayoutBtn}
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setLayoutOverride(!itemsFirst);
                        }}
                        aria-label={t('builds.swapCardLayout')}
                    >
                        <span className={itemsStyles.enchantTooltip} style={chipTooltipStyle}>
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                                <path d="M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z" />
                            </svg>
                            <span className={itemsStyles.enchantTooltipText}>
                                {itemsFirst ? t('builds.showSkillsOnCard') : t('builds.showItemsOnCard')}
                            </span>
                        </span>
                    </button>
                    <button
                        type="button"
                        className={`${styles.copyLinkBtn}${copiedLink ? ` ${styles.copyLinkBtnDone}` : ''}`}
                        onClick={copyBuildLink}
                        aria-label={t('builds.copyLink')}
                    >
                        <span className={itemsStyles.enchantTooltip} style={chipTooltipStyle}>
                            <svg
                                viewBox="0 0 24 24"
                                width="15"
                                height="15"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                            >
                                {copiedLink ? (
                                    <path d="M4 12.5l5 5L20 6.5" />
                                ) : (
                                    <>
                                        <rect x="9" y="9" width="11" height="11" rx="1.5" />
                                        <path d="M5 15V5.5A1.5 1.5 0 0 1 6.5 4H16" />
                                    </>
                                )}
                            </svg>
                            <span className={itemsStyles.enchantTooltipText}>
                                {copiedLink ? t('common.copied') : t('builds.copyLink')}
                            </span>
                        </span>
                    </button>
                    {onAddCompare && (
                        <button
                            type="button"
                            className={`${styles.compareLayoutBtn}${
                                compareActive ? ` ${styles.compareLayoutBtnOn}` : ''
                            }`}
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onAddCompare(build);
                            }}
                            aria-label={t('compare.addToComparison')}
                            title={compareActive ? t('compare.removeFromComparison') : t('compare.addToComparison')}
                        >
                            <span className={itemsStyles.enchantTooltip} style={chipTooltipStyle}>
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                                    <path d="M3 5h14v2H3zM3 9h10v2H3zM3 13h14v2H3zM3 17h10v2H3z" />
                                    <path d="M19 6v12h2V6zM17 8h6v2h-6zM17 14h6v2h-6z" opacity="0" />
                                    <path d="M19 5l3 3-3 3V9h-2a1 1 0 0 1 0-2h2V5zM19 19v-2h-2a1 1 0 0 1 0-2h2v-2l3 3-3 3z" />
                                </svg>
                                <span className={itemsStyles.enchantTooltipText}>
                                    {compareActive ? t('compare.removeFromComparison') : t('compare.addToComparison')}
                                </span>
                            </span>
                        </button>
                    )}
                </span>
            </div>

            <div className={styles.cardTags}>
                {build.class && (
                    <span className={styles.classTag} style={{ color: 'var(--accent, #9C59D1)' }}>
                        <span className={itemsStyles.enchantTooltip} style={chipTooltipStyle}>
                            <img
                                className={styles.classIcon}
                                src={`${base}/images/classes/${build.class.toLowerCase()}.png`}
                                alt=""
                                width={24}
                                height={24}
                                loading={eager ? 'eager' : 'lazy'}
                                decoding="async"
                            />
                            {build.class}
                            {classInfo && (
                                <span className={itemsStyles.enchantTooltipText}>
                                    <span style={{ fontWeight: 600 }}>{build.class}</span>
                                    {classInfo && (
                                        <span style={{ display: 'block', marginTop: 3, whiteSpace: 'pre-line' }}>
                                            {classInfo}
                                        </span>
                                    )}
                                </span>
                            )}
                        </span>
                        {build.spec && (
                            <>
                                <span className={styles.tagSep}>·</span>
                                <span className={itemsStyles.enchantTooltip} style={chipTooltipStyle}>
                                    <img
                                        className={styles.classIcon}
                                        src={`${base}/images/classes/${build.spec.toLowerCase()}.png`}
                                        alt=""
                                        width={24}
                                        height={24}
                                        loading={eager ? 'eager' : 'lazy'}
                                        decoding="async"
                                    />
                                    {build.spec}
                                    {specInfo && (
                                        <span className={itemsStyles.enchantTooltipText}>
                                            <span style={{ fontWeight: 600 }}>{build.spec}</span>
                                            {specInfo && (
                                                <span
                                                    style={{ display: 'block', marginTop: 3, whiteSpace: 'pre-line' }}
                                                >
                                                    {specInfo}
                                                </span>
                                            )}
                                        </span>
                                    )}
                                </span>
                            </>
                        )}
                    </span>
                )}
                {!build.class && build.spec && (
                    <span className={`${styles.tag} ${itemsStyles.enchantTooltip}`} style={chipTooltipStyle}>
                        {build.spec}
                        {specInfo && (
                            <span className={itemsStyles.enchantTooltipText}>
                                <span style={{ fontWeight: 600 }}>{build.spec}</span>
                                <span style={{ display: 'block', marginTop: 3, whiteSpace: 'pre-line' }}>
                                    {specInfo}
                                </span>
                            </span>
                        )}
                    </span>
                )}
                {build.region && <span className={styles.tag}>{build.region}</span>}
                {build.tree && (
                    <span className={styles.classTag}>
                        <img
                            className={styles.classIcon}
                            src={treeIcon(build.tree)}
                            alt=""
                            width={26}
                            height={26}
                            loading={eager ? 'eager' : 'lazy'}
                            decoding="async"
                            onError={(e) => {
                                e.currentTarget.style.display = 'none';
                            }}
                        />
                        {build.tree}
                    </span>
                )}
                {customItems.length > 0 && (
                    <span
                        className={`${styles.cardIndicator} ${styles.cardIndicatorCustom} ${itemsStyles.enchantTooltip}`}
                        style={chipTooltipStyle}
                    >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                            <path d="M12 2l1.6 4.4L18 8l-4.4 1.6L12 14l-1.6-4.4L6 8l4.4-1.6L12 2zm6.2 10l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9.9-2.4zM6 14l.9 2.4 2.4.9-2.4.9L6 20.6l-.9-2.4-2.4-.9 2.4-.9L6 14z" />
                        </svg>
                        <span className={itemsStyles.enchantTooltipText}>{t('builds.usesCustomItems')}</span>
                    </span>
                )}
                {hasNotes && (
                    <span
                        className={`${styles.cardIndicator} ${styles.cardIndicatorNotes} ${itemsStyles.enchantTooltip}`}
                        style={chipTooltipStyle}
                    >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                            <path d="M5 3h9l5 5v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm8 1.5V9h4.5L13 4.5zM7 12h10v2H7v-2zm0 4h10v2H7v-2z" />
                        </svg>
                        <span className={itemsStyles.enchantTooltipText}>{t('builds.hasNotes')}</span>
                    </span>
                )}
            </div>

            {!itemsFirst && skills.length > 0 && (
                <div className={styles.skillsRow}>{skills.map((s, i) => renderSkillChip(s, i))}</div>
            )}

            {showItemStrip && items.length > 0 && renderItemStrip()}

            <div className={styles.cardMeta}>
                {build.ascension > 0 && (
                    <span className={styles.metaItem}>
                        {t('builds.ascension')} {build.ascension}
                    </span>
                )}
            </div>

            <div className={styles.cardBottom}>
                {build.authorName &&
                    (() => {
                        const authorContent = (
                            <>
                                {avatar && (
                                    <img
                                        className={styles.avatar}
                                        src={avatar}
                                        alt=""
                                        width={24}
                                        height={24}
                                        loading={eager ? 'eager' : 'lazy'}
                                        decoding="async"
                                    />
                                )}
                                {build.authorName}
                            </>
                        );
                        return build.authorProfile ? (
                            <Link
                                href={`${base}/u/${encodeURIComponent(build.authorProfile)}`}
                                className={`${styles.author} ${styles.authorLink}`}
                                title={build.authorName}
                                onClick={(event) => event.stopPropagation()}
                            >
                                {authorContent}
                            </Link>
                        ) : (
                            <span className={styles.author} title={build.authorName}>
                                {authorContent}
                            </span>
                        );
                    })()}
                <span className={styles.date}>{formatDateString(build.updatedAt || build.createdAt)}</span>
            </div>

            {children}

            {isTouch && expanded && (itemsFirst ? skills.length > 0 : items.length > 0) && (
                <div className={styles.mobileItems}>
                    {(itemsFirst ? skills : items).map(
                        itemsFirst ? (s, i) => renderSkillChip(s, i, true) : renderItemRow
                    )}
                </div>
            )}

            {isTouch && expanded && hasNotes && (
                <div className={styles.mobileNotes}>
                    <div className={styles.cardNotesLabel}>{t('builds.notes')}</div>
                    <div className={styles.cardNotesBody}>
                        <MarkdownText text={build.notes} />
                    </div>
                </div>
            )}

            {!isTouch && expanded && (itemsFirst ? skills.length > 0 : items.length > 0) && (
                <div
                    className={`${styles.cardSide} ${side === 'left' ? styles.cardSideLeft : styles.cardSideRight}${sideOpen ? ` ${styles.cardSideOpen}` : ''}`}
                >
                    {(itemsFirst ? skills : items).map(
                        itemsFirst ? (s, i) => renderSkillChip(s, i, true) : renderItemRow
                    )}
                </div>
            )}

            {!isTouch && expanded && hasNotes && (
                <div
                    className={`${styles.cardNotes} ${
                        side === 'left' ? styles.cardNotesLeft : styles.cardNotesRight
                    }${sideOpen ? ` ${styles.cardNotesOpen}` : ''}${sideHasContent ? ` ${styles.cardNotesWide}` : ''}`}
                >
                    <div className={styles.cardNotesLabel}>{t('builds.notes')}</div>
                    <div className={styles.cardNotesBody}>
                        <MarkdownText text={build.notes} />
                    </div>
                </div>
            )}

            {tip &&
                createPortal(
                    <div className={styles.cardTip} style={{ left: tip.left, top: tip.top }}>
                        <span style={{ fontWeight: 600 }}>{tip.s.f}</span>
                        {(tip.s.g === 'c' ? czDescription(tip.s) : skillInfo(tip.s)?.description) && (
                            <span style={{ display: 'block', marginTop: 3, whiteSpace: 'pre-line' }}>
                                {tip.s.g === 'c' ? czDescription(tip.s) : skillInfo(tip.s).description}
                            </span>
                        )}
                    </div>,
                    document.body
                )}
        </article>
    );
}

export default React.memo(BuildCard);
