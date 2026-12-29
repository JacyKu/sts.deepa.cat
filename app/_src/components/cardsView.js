'use client';

import React from 'react';
import styles from '../styles/Cards.module.css';
import { useTranslation } from './useTranslation';
import SelectInput from './items/selectInput';
import { Button, Input, Muted, Page, Title } from './ui';
import { RunestoneAssetVersionProvider, useRunestoneAssetUrl } from './runestoneAssetVersion';
import KeywordTooltipLayer from './keywordTooltip';
import RunestoneArtMenu from './runestoneArtMenu';
import { readStoredCardArt, writeStoredCardArt } from '../utils/runestoneArtPreferences';
import { NIHILO_MANA_TYPE, cardHasManaType } from '../utils/runestoneDeck';

const TIER_ORDER = ['Normal', 'Elite', 'Boss', 'Token'];
const TYPE_ORDER = ['Mob', 'Artifact', 'Spell'];
const COST_IMAGE_BASE = '/runestone-cards/cost';
const ART_IMAGE_BASE = '/runestone-cards/art';
const BACK_IMAGE = '/runestone-cards/back/card-back.webp';
const UNSPOILER_STORAGE_KEY = 'sts-cards-unspoiler';
const INITIAL_CARD_COUNT = 48;
const CARD_LOAD_STEP = 36;

const MANA = {
    A: { file: 'air', name: 'Air' },
    D: { file: 'darkness', name: 'Dark' },
    E: { file: 'earth', name: 'Earth' },
    F: { file: 'fire', name: 'Fire' },
    L: { file: 'light', name: 'Light' },
    W: { file: 'water', name: 'Water' },
};

const TIER_HELP = {
    Normal: 'Typical cards. Max 3 copies per deck.',
    Elite: 'Stronger cards. Max 1 copy per deck.',
    Boss: "Your deck's leader. Starts in the Boss Zone; when it dies it returns with an additional +1 mana cost.",
    Token: 'Made by other cards. When these cards leave the field, they disappear.',
};

const TYPE_HELP = {
    Mob: 'Played in the Front or Back Row. Attacks in front of it and blocks while in front.',
    Artifact: 'Played in the Back Row. Remains on the board and provides supportive effects.',
    Spell: 'Played in the Back Row. One-time effect, then sent to the discard pile.',
};

// Colours from the Runestone Codex / handbook dumps. Normal cards use their
// type colour; Elite, Boss and Token cards override it.
const TYPE_COLORS = {
    Mob: '#e6dcc3',
    Artifact: '#8cc2b4',
    Spell: '#d09edb',
};

const TIER_COLORS = {
    Elite: '#b88e4f',
    Boss: '#bd1c1c',
    Token: '#a6a6a6',
};

const NAME_COLOR_OVERRIDES = {
    222: '#318c66', // Light of Salvation
};

const KEYWORD_COLORS = {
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

const KEYWORD_LOOKUP = new Map(
    Object.entries(KEYWORD_COLORS).map(([keyword, color]) => [keyword.toLowerCase(), color])
);

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const KEYWORD_NAMES = [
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

const KEYWORD_REGEX = new RegExp(
    `\\b(${KEYWORD_NAMES.sort((a, b) => b.length - a.length)
        .map(escapeRegExp)
        .join('|')})\\b`,
    'gi'
);

function formatDescription(description) {
    return String(description || '')
        .replace(/\r\n/g, '\n')
        .replace(/\n{2,}/g, '\n')
        .trim();
}

function nameColorFor(card) {
    if (NAME_COLOR_OVERRIDES[card.id]) return NAME_COLOR_OVERRIDES[card.id];
    return TIER_COLORS[card.tier] || TYPE_COLORS[card.type] || 'inherit';
}

function pushKeywordText(nodes, text) {
    if (!text) return;
    for (const piece of text.split(KEYWORD_REGEX)) {
        if (!piece) continue;
        const color = KEYWORD_LOOKUP.get(piece.toLowerCase());
        if (!color) {
            nodes.push(piece);
            continue;
        }
        nodes.push(
            <span key={nodes.length} className={styles.keyword} style={{ '--game-color': color }} data-keyword={piece}>
                {piece}
            </span>
        );
    }
}

function manaValue(cost) {
    const text = String(cost || '');
    const numbers = text.match(/\d+/g) || [];
    return numbers.reduce((total, value) => total + Number(value || 0), 0) + text.replace(/\d/g, '').length;
}

const RARITY_ORDER = ['Secret Rare', 'Ultra Rare', 'Rare', 'Common', 'Token'];

function rarityRank(card) {
    const index = RARITY_ORDER.indexOf(card.rarity);
    return index === -1 ? RARITY_ORDER.length : index;
}

function tokenFor(symbol) {
    if (/\d/.test(symbol)) {
        return { file: `cost_${symbol}`, label: `${symbol} Nihilo` };
    }
    const mana = MANA[symbol];
    return mana ? { file: mana.file, label: mana.name } : null;
}

function costTokens(cost) {
    return [...String(cost || '')].map(tokenFor).filter(Boolean);
}

function ManaText({ text }) {
    const assetUrl = useRunestoneAssetUrl();
    const parts = String(text || '').split(/(\{[^}]+\})/g);
    const nodes = [];
    for (const part of parts) {
        const match = part.match(/^\{([^}]+)\}$/);
        const token = match ? tokenFor(match[1]) : null;
        if (!token) {
            pushKeywordText(nodes, part);
            continue;
        }
        const last = nodes.length - 1;
        if (last >= 0 && typeof nodes[last] === 'string') {
            // Keep the word before a mana symbol on the same line as the
            // symbol, so a wrapped card never starts a line with a lone icon.
            nodes[last] = nodes[last].replace(/ $/, '\u00A0');
        }
        nodes.push(
            <img
                key={nodes.length}
                className={styles.manaIcon}
                src={assetUrl(`${COST_IMAGE_BASE}/${token.file}.png`)}
                alt={token.label}
                title={token.label}
                loading="lazy"
                decoding="async"
            />
        );
    }
    return nodes;
}

// One shared observer for every card instead of hundreds of separate
// IntersectionObservers. Offscreen cards keep their grid-sized article shell
// but unmount the image, text and 3D layers, keeping long lists cheap.
const cardVisibilityCallbacks = new WeakMap();
let cardVisibilityObserver = null;

function observeCardVisibility(node, callback) {
    if (!cardVisibilityObserver) {
        cardVisibilityObserver = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    const registered = cardVisibilityCallbacks.get(entry.target);
                    if (registered) registered(entry.isIntersecting);
                }
            },
            { rootMargin: '600px 0px', threshold: 0 }
        );
    }
    cardVisibilityCallbacks.set(node, callback);
    cardVisibilityObserver.observe(node);
    return () => {
        cardVisibilityCallbacks.delete(node);
        cardVisibilityObserver.unobserve(node);
    };
}

function useCardInView() {
    const ref = React.useRef(null);
    const [inView, setInView] = React.useState(true);

    React.useEffect(() => {
        const node = ref.current;
        if (!node || typeof IntersectionObserver === 'undefined') return undefined;
        return observeCardVisibility(node, setInView);
    }, []);

    return [ref, inView];
}

let reducedMotionQuery = null;

function prefersReducedMotion() {
    if (typeof window === 'undefined') return false;
    if (!reducedMotionQuery && typeof window.matchMedia === 'function') {
        reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    }
    return (
        Boolean(reducedMotionQuery?.matches) ||
        (typeof document !== 'undefined' && document.documentElement.dataset.motion === 'off')
    );
}

const CardTile = React.memo(function CardTile({ card, flipped, onToggle, selectedAltId, onSelectAlt, onShowFront }) {
    const assetUrl = useRunestoneAssetUrl();
    const t = useTranslation();
    const [cardRef, inView] = useCardInView();
    const [artMenuOpen, setArtMenuOpen] = React.useState(false);
    const tokens = costTokens(card.cost);
    const costLabel = tokens.map((token) => token.label).join(', ');
    const description = formatDescription(card.description || '');
    const textSizeClass =
        description.length > 300 ? styles.cardTextVeryLong : description.length > 200 ? styles.cardTextLong : '';
    const nameColor = nameColorFor(card);
    const typeColor = TYPE_COLORS[card.type] || 'inherit';
    const headerClass =
        card.type === 'Artifact'
            ? styles.headerArtifact
            : card.tier === 'Normal' && card.type === 'Spell'
              ? styles.headerSpell
              : '';
    const nameClass =
        card.name.length > 30
            ? styles.cardNameTiny
            : card.name.length > 24
              ? styles.cardNameSmall
              : card.name.length > 18
                ? styles.cardNameCompact
                : '';

    // Coalesce pointer moves into one style update per frame, and skip the
    // tilt entirely for touch input or when motion is reduced. Write only to
    // the elements that change instead of the whole card subtree so low-end
    // devices do not have to restyle every child on each frame.
    const tiltFrameRef = React.useRef(0);
    const pendingTiltRef = React.useRef(null);
    const tiltRef = React.useRef(null);
    const edgeRef = React.useRef(null);
    const frontGlossRef = React.useRef(null);
    const backGlossRef = React.useRef(null);
    const flippedRef = React.useRef(flipped);
    flippedRef.current = flipped;

    React.useEffect(
        () => () => {
            if (tiltFrameRef.current) cancelAnimationFrame(tiltFrameRef.current);
        },
        []
    );

    function handlePointerMove(event) {
        if (event.pointerType === 'touch') return;
        if (prefersReducedMotion()) return;
        pendingTiltRef.current = {
            target: event.currentTarget,
            clientX: event.clientX,
            clientY: event.clientY,
        };
        if (tiltFrameRef.current) return;
        tiltFrameRef.current = requestAnimationFrame(() => {
            tiltFrameRef.current = 0;
            const pending = pendingTiltRef.current;
            pendingTiltRef.current = null;
            if (!pending) return;
            const rect = pending.target.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const x = ((pending.clientX - rect.left) / rect.width) * 100;
            const y = ((pending.clientY - rect.top) / rect.height) * 100;
            const tilt = tiltRef.current;
            if (tilt) {
                tilt.style.transform = `rotateX(${(0.5 - y / 100) * 24}deg) rotateY(${(x / 100 - 0.5) * 24}deg)`;
            }
            const edge = edgeRef.current;
            if (edge) {
                edge.style.setProperty('--edge-angle', `${45 + (x - 50) * 0.35 - (y - 50) * 0.25}deg`);
                edge.style.setProperty('--edge-shift', `${30 + x * 0.4}% ${30 + y * 0.4}%`);
            }
            const gloss = flippedRef.current ? frontGlossRef.current : backGlossRef.current;
            if (gloss) {
                gloss.style.setProperty('--gloss-x', `${x}%`);
                gloss.style.setProperty('--gloss-y', `${y}%`);
            }
        });
    }

    function handlePointerLeave() {
        if (tiltFrameRef.current) {
            cancelAnimationFrame(tiltFrameRef.current);
            tiltFrameRef.current = 0;
        }
        pendingTiltRef.current = null;
        if (tiltRef.current) tiltRef.current.style.transform = '';
        if (edgeRef.current) {
            edgeRef.current.style.setProperty('--edge-angle', '45deg');
            edgeRef.current.style.setProperty('--edge-shift', '50% 50%');
        }
    }

    const selectedAlt = (card.alts || []).find((alt) => alt.id === selectedAltId) || null;
    const cardArtUrl = selectedAlt ? selectedAlt.url : `${ART_IMAGE_BASE}/${card.id}.webp`;
    const frontStyle = {
        '--card-accent': card.accent || '#b7a47e',
        ...(selectedAlt?.fullCard ? { backgroundImage: `url(${assetUrl(selectedAlt.url)})` } : {}),
    };

    function activateCard() {
        if (card.alts && card.alts.length > 0) {
            if (onShowFront) onShowFront(card.id);
            setArtMenuOpen((open) => !open);
            return;
        }
        onToggle(card.id);
    }

    // The accent comes from the card's API rarity; the flat frame uses it so
    // each rarity keeps its in-game frame colour without any 3D geometry.
    return (
        <>
            <article
                ref={cardRef}
                data-keyword-scope=""
                className={`${styles.card} ${headerClass} ${
                    flipped ? styles.cardFlipped : ''
                } ${card.rainbow ? styles.cardRainbow : ''}`}
                style={{ '--card-accent': card.accent || '#b7a47e' }}
                role="button"
                tabIndex={0}
                aria-pressed={flipped}
                aria-label={flipped ? `Hide ${card.name}` : `Reveal ${card.name}`}
                onClick={activateCard}
                onPointerMove={handlePointerMove}
                onPointerLeave={handlePointerLeave}
                onPointerCancel={handlePointerLeave}
                onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        activateCard();
                    }
                }}
            >
                {inView ? (
                    <>
                        <div ref={tiltRef} className={styles.cardTilt}>
                            <div className={styles.cardInner}>
                                <div
                                    className={`${styles.cardFront} ${selectedAlt?.fullCard ? styles.cardFullArt : ''}`}
                                    style={frontStyle}
                                >
                                    <header className={styles.cardHeader}>
                                        <h2
                                            className={`${styles.cardName} ${nameClass}`}
                                            style={
                                                nameColor && nameColor !== 'inherit'
                                                    ? { '--game-color': nameColor }
                                                    : undefined
                                            }
                                            title={card.name}
                                        >
                                            {card.name}
                                        </h2>
                                        <span className={styles.cardCost} role="img" aria-label={costLabel}>
                                            {tokens.map((token, index) => (
                                                <img
                                                    key={`${token.file}-${index}`}
                                                    className={styles.costIcon}
                                                    src={assetUrl(`${COST_IMAGE_BASE}/${token.file}.png`)}
                                                    alt=""
                                                    aria-hidden="true"
                                                    loading="lazy"
                                                    decoding="async"
                                                />
                                            ))}
                                        </span>
                                    </header>
                                    <img
                                        className={styles.cardArt}
                                        src={assetUrl(cardArtUrl)}
                                        alt=""
                                        width={268}
                                        height={208}
                                        loading="lazy"
                                        decoding="async"
                                    />
                                    <div className={styles.cardBody}>
                                        {description ? (
                                            <p className={`${styles.cardText} ${textSizeClass}`}>
                                                <ManaText text={description} />
                                            </p>
                                        ) : null}
                                        <footer className={styles.cardFooter}>
                                            <span className={`${styles.footerStat} ${styles.footerPower}`}>
                                                {card.power !== null ? (
                                                    <>
                                                        <span className={styles.statLabel}>{t('cards.power')}</span>
                                                        <span className={styles.statValue}>{card.power}</span>
                                                    </>
                                                ) : null}
                                            </span>
                                            <div className={styles.cardMeta}>
                                                <span
                                                    className={styles.cardType}
                                                    style={
                                                        typeColor && typeColor !== 'inherit'
                                                            ? { '--game-color': typeColor }
                                                            : undefined
                                                    }
                                                    title={`${TYPE_HELP[card.type] || ''} ${TIER_HELP[card.tier] || ''}`.trim()}
                                                >
                                                    {card.tierRaw || `${card.tier} ${card.type}`}
                                                </span>
                                                {card.species.length ? (
                                                    <span className={styles.species}>{card.species.join(' · ')}</span>
                                                ) : null}
                                            </div>
                                            <span className={`${styles.footerStat} ${styles.footerHealth}`}>
                                                {card.health !== null ? (
                                                    <>
                                                        <span className={styles.statLabel}>{t('cards.health')}</span>
                                                        <span className={styles.statValue}>{card.health}</span>
                                                    </>
                                                ) : null}
                                            </span>
                                        </footer>
                                        <span ref={frontGlossRef} className={styles.cardGloss} aria-hidden="true" />
                                        <span ref={edgeRef} className={styles.cardFlatEdge} aria-hidden="true" />
                                    </div>
                                </div>
                                <div className={styles.cardBack} aria-hidden="true">
                                    <img
                                        className={styles.cardBackImage}
                                        src={assetUrl(BACK_IMAGE)}
                                        alt=""
                                        width={320}
                                        height={480}
                                        draggable={false}
                                        loading="lazy"
                                        decoding="async"
                                    />
                                    <span ref={backGlossRef} className={styles.cardGloss} aria-hidden="true" />
                                </div>
                            </div>
                        </div>
                    </>
                ) : (
                    <span className={styles.cardPlaceholder} aria-hidden="true" />
                )}
            </article>
            {artMenuOpen ? (
                <RunestoneArtMenu
                    card={card}
                    anchor={cardRef}
                    selectedAltId={selectedAltId}
                    onSelect={(altId) => onSelectAlt(card.id, altId)}
                    onClose={() => setArtMenuOpen(false)}
                />
            ) : null}
        </>
    );
});

export default function CardsView(props) {
    return (
        <RunestoneAssetVersionProvider value={props.assetVersion}>
            <CardsViewContent {...props} />
        </RunestoneAssetVersionProvider>
    );
}

function CardsViewContent({ cards, error = false }) {
    const t = useTranslation();
    const [query, setQuery] = React.useState('');
    const [type, setType] = React.useState('all');
    const [manaType, setManaType] = React.useState('all');
    const [tier, setTier] = React.useState('all');
    const [rarity, setRarity] = React.useState('all');
    const [sort, setSort] = React.useState('name');
    const [unspoiler, setUnspoiler] = React.useState(false);
    const [revealedCards, setRevealedCards] = React.useState(() => new Set());
    const [visibleCount, setVisibleCount] = React.useState(INITIAL_CARD_COUNT);
    const [selectedArt, setSelectedArt] = React.useState({});
    const loadMoreRef = React.useRef(null);

    React.useEffect(() => {
        try {
            setUnspoiler(window.localStorage.getItem(UNSPOILER_STORAGE_KEY) === '1');
            setSelectedArt(readStoredCardArt());
        } catch {
            // Storage can be unavailable in private browsing; keep the default.
        }
    }, []);

    function toggleUnspoiler() {
        setUnspoiler((current) => {
            const next = !current;
            try {
                window.localStorage.setItem(UNSPOILER_STORAGE_KEY, next ? '1' : '0');
            } catch {
                // Ignore storage failures.
            }
            setRevealedCards(new Set());
            return next;
        });
    }

    const toggleCard = React.useCallback((cardId) => {
        setRevealedCards((current) => {
            const next = new Set(current);
            if (next.has(cardId)) next.delete(cardId);
            else next.add(cardId);
            return next;
        });
    }, []);

    const showCardFront = React.useCallback(
        (cardId) => {
            setRevealedCards((current) => {
                const isFront = unspoiler ? !current.has(cardId) : current.has(cardId);
                if (isFront) return current;
                const next = new Set(current);
                if (unspoiler) next.delete(cardId);
                else next.add(cardId);
                return next;
            });
        },
        [unspoiler]
    );

    const selectCardAlt = React.useCallback((cardId, altId) => {
        setSelectedArt((current) => {
            const next = { ...current };
            if (altId) next[cardId] = altId;
            else delete next[cardId];
            writeStoredCardArt(next);
            return next;
        });
    }, []);

    const typeOptions = React.useMemo(() => {
        const counts = new Map();
        for (const card of cards) counts.set(card.type, (counts.get(card.type) || 0) + 1);
        return [
            { value: 'all', label: t('cards.allTypes') },
            ...TYPE_ORDER.filter((name) => counts.has(name)).map((name) => ({
                value: name,
                label: `${name} (${counts.get(name)})`,
            })),
        ];
    }, [cards, t]);

    const manaTypeOptions = React.useMemo(() => {
        const counts = new Map();
        const types = [...Object.keys(MANA), NIHILO_MANA_TYPE];
        for (const card of cards) {
            for (const name of types) {
                if (cardHasManaType(card, name)) counts.set(name, (counts.get(name) || 0) + 1);
            }
        }
        return [
            { value: 'all', label: t('cards.allManaTypes') },
            ...Object.keys(MANA)
                .filter((name) => counts.has(name))
                .map((name) => ({
                    value: name,
                    label: `${MANA[name].name} (${counts.get(name)})`,
                })),
            ...(counts.has(NIHILO_MANA_TYPE)
                ? [
                      {
                          value: NIHILO_MANA_TYPE,
                          label: `${t('cards.manaNihilo')} (${counts.get(NIHILO_MANA_TYPE)})`,
                      },
                  ]
                : []),
        ];
    }, [cards, t]);

    const tierOptions = React.useMemo(() => {
        const counts = new Map();
        for (const card of cards) counts.set(card.tier, (counts.get(card.tier) || 0) + 1);
        return [
            { value: 'all', label: t('cards.allTiers') },
            ...TIER_ORDER.filter((name) => counts.has(name)).map((name) => ({
                value: name,
                label: `${name} (${counts.get(name)})`,
            })),
        ];
    }, [cards, t]);

    const rarityOptions = React.useMemo(() => {
        const counts = new Map();
        for (const card of cards) {
            if (!card.rarity) continue;
            counts.set(card.rarity, (counts.get(card.rarity) || 0) + 1);
        }
        const known = RARITY_ORDER.filter((name) => counts.has(name));
        const unknown = [...counts.keys()]
            .filter((name) => !RARITY_ORDER.includes(name))
            .sort((a, b) => a.localeCompare(b));
        return [
            { value: 'all', label: t('cards.allRarities') },
            ...[...known, ...unknown].map((name) => ({
                value: name,
                label: `${name} (${counts.get(name)})`,
            })),
        ];
    }, [cards, t]);

    const visible = React.useMemo(() => {
        const needle = query.trim().toLowerCase().replace(/^#/, '');
        const idQuery = /^\d+$/.test(needle);
        const filtered = cards.filter((card) => {
            if (type !== 'all' && card.type !== type) return false;
            if (!cardHasManaType(card, manaType)) return false;
            if (tier !== 'all' && card.tier !== tier) return false;
            if (rarity !== 'all' && card.rarity !== rarity) return false;
            if (!needle) return true;
            if (idQuery) return String(card.id) === needle;
            return `${card.id} ${card.name} ${card.description} ${card.type} ${card.tier} ${
                card.rarity || ''
            } ${card.species.join(' ')}`
                .toLowerCase()
                .includes(needle);
        });

        return [...filtered].sort((a, b) => {
            if (sort === 'cost') {
                return manaValue(a.cost) - manaValue(b.cost) || a.name.localeCompare(b.name);
            }
            if (sort === 'rarity') {
                return rarityRank(a) - rarityRank(b) || a.name.localeCompare(b.name);
            }
            if (sort === 'power') {
                return (b.power ?? -1) - (a.power ?? -1) || a.name.localeCompare(b.name);
            }
            if (sort === 'health') {
                return (b.health ?? -1) - (a.health ?? -1) || a.name.localeCompare(b.name);
            }
            return a.name.localeCompare(b.name);
        });
    }, [cards, query, type, manaType, tier, rarity, sort]);

    React.useEffect(() => {
        setVisibleCount(INITIAL_CARD_COUNT);
    }, [query, type, manaType, tier, rarity, sort]);

    React.useEffect(() => {
        const node = loadMoreRef.current;
        if (!node || visibleCount >= visible.length) return undefined;
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setVisibleCount((current) => Math.min(current + CARD_LOAD_STEP, visible.length));
                }
            },
            { rootMargin: '600px 0px' }
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [visibleCount, visible.length]);

    const displayed = visible.slice(0, visibleCount);
    const hasMore = visibleCount < visible.length;
    const filtersActive =
        query.trim() !== '' || type !== 'all' || manaType !== 'all' || tier !== 'all' || rarity !== 'all';

    return (
        <Page>
            <Title center className={styles.title}>
                {t('cards.title')}
            </Title>
            <Muted center className={styles.description}>
                {t('cards.description')}
            </Muted>
            <p className={styles.count}>
                {t('cards.showing')
                    .replace('{visible}', String(visible.length))
                    .replace('{total}', String(cards.length))}
            </p>

            <div className={styles.filters}>
                <label className={styles.searchField}>
                    <Input
                        className={styles.input}
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={t('cards.searchPlaceholder')}
                        aria-label={t('cards.search')}
                    />
                </label>
                <div className={styles.filterField}>
                    <SelectInput
                        name="card-type"
                        floatingLabel={t('cards.type')}
                        sortableStats={typeOptions}
                        value={type}
                        onChange={(option) => setType(option ? option.value : 'all')}
                    />
                </div>
                <div className={styles.filterField}>
                    <SelectInput
                        name="card-mana-type"
                        floatingLabel={t('cards.manaType')}
                        sortableStats={manaTypeOptions}
                        value={manaType}
                        onChange={(option) => setManaType(option ? option.value : 'all')}
                    />
                </div>
                <div className={styles.filterField}>
                    <SelectInput
                        name="card-tier"
                        floatingLabel={t('cards.tier')}
                        sortableStats={tierOptions}
                        value={tier}
                        onChange={(option) => setTier(option ? option.value : 'all')}
                    />
                </div>
                <div className={styles.filterField}>
                    <SelectInput
                        name="card-rarity"
                        floatingLabel={t('cards.rarity')}
                        sortableStats={rarityOptions}
                        value={rarity}
                        onChange={(option) => setRarity(option ? option.value : 'all')}
                    />
                </div>
                <div className={styles.filterField}>
                    <SelectInput
                        name="card-sort"
                        floatingLabel={t('cards.sort')}
                        sortableStats={[
                            { value: 'name', label: t('cards.sortName') },
                            { value: 'cost', label: t('cards.sortCost') },
                            { value: 'rarity', label: t('cards.sortRarity') },
                            { value: 'power', label: t('cards.sortPower') },
                            { value: 'health', label: t('cards.sortHealth') },
                        ]}
                        value={sort}
                        onChange={(option) => setSort(option ? option.value : 'name')}
                    />
                </div>
            </div>

            {filtersActive ? (
                <Button
                    variant="ghost"
                    size="sm"
                    className={styles.clear}
                    onClick={() => {
                        setQuery('');
                        setType('all');
                        setManaType('all');
                        setTier('all');
                        setRarity('all');
                    }}
                >
                    {t('cards.clearFilters')}
                </Button>
            ) : null}

            <div className={styles.viewRow}>
                {!unspoiler ? <span className={styles.spoilerHint}>{t('cards.spoilerHint')}</span> : null}
                <Button
                    size="sm"
                    className={`${styles.unspoiler} ${unspoiler ? styles.unspoilerOn : ''}`}
                    aria-pressed={unspoiler}
                    onClick={toggleUnspoiler}
                >
                    {unspoiler ? t('cards.spoiler') : t('cards.unspoiler')}
                </Button>
            </div>

            {visible.length ? (
                <>
                    <div className={styles.grid}>
                        {displayed.map((card) => (
                            <CardTile
                                key={card.id}
                                card={card}
                                flipped={unspoiler ? !revealedCards.has(card.id) : revealedCards.has(card.id)}
                                onToggle={toggleCard}
                                selectedAltId={selectedArt[card.id] || null}
                                onSelectAlt={selectCardAlt}
                                onShowFront={showCardFront}
                            />
                        ))}
                    </div>
                    {hasMore ? (
                        <div ref={loadMoreRef} className={styles.loadMore}>
                            {t('cards.loadingMore')}
                        </div>
                    ) : null}
                </>
            ) : (
                <Muted className={styles.empty}>{error ? t('cards.apiError') : t('cards.noResults')}</Muted>
            )}
            <KeywordTooltipLayer />
        </Page>
    );
}
