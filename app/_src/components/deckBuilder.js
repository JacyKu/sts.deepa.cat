'use client';

import React from 'react';
import Select from 'react-select';
import styles from '../styles/DeckBuilder.module.css';
import cardStyles from '../styles/Cards.module.css';
import KeywordTooltipLayer from './keywordTooltip';
import { filterBadWords } from '../utils/badWords';
import RedXOverlay, { useRedX } from './redXOverlay';
import { Button, ErrorText, Input, Muted, Page, selectStyles, selectTheme } from './ui';
import { RunestoneAssetVersionProvider, useRunestoneAssetUrl } from './runestoneAssetVersion';
import RunestoneArtMenu from './runestoneArtMenu';
import DeckRevisionHistory from './deckRevisionHistory';
import { readStoredCardArt, writeStoredCardArt } from '../utils/runestoneArtPreferences';
import {
    DECK_MAX,
    DECK_MIN,
    KEYWORD_COLORS,
    KEYWORD_NAMES,
    MANA_COLORS,
    MANA_INFO,
    NIHILO_MANA_TYPE,
    cardHasManaType,
    copyLimit,
    costTokensList,
    isCorrupted,
    keywordsOf,
    parseCost,
    sortCards,
    validateDeck,
} from '../utils/runestoneDeck';

const COST_IMAGE_BASE = '/runestone-cards/cost';
const ART_IMAGE_BASE = '/runestone-cards/art';
const BACK_IMAGE = '/runestone-cards/back/card-back.webp';
const STORAGE_KEY = 'sts-runestone-deck-v2';
const LEGACY_STORAGE_KEY = 'sts-runestone-deck-v1';
const INITIAL_POOL_CARD_COUNT = 48;
const POOL_CARD_LOAD_STEP = 36;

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
const NAME_COLOR_OVERRIDES = { 222: '#318c66' };

const KEYWORD_LOOKUP = new Map(Object.entries(KEYWORD_COLORS).map(([key, color]) => [key.toLowerCase(), color]));
const KEYWORD_PATTERN = new RegExp(
    `\\b(${[...KEYWORD_NAMES]
        .sort((a, b) => b.length - a.length)
        .map((keyword) => keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('|')})\\b`,
    'gi'
);

function cardNameColor(card) {
    if (NAME_COLOR_OVERRIDES[card.id]) return NAME_COLOR_OVERRIDES[card.id];
    return TIER_COLORS[card.tier] || TYPE_COLORS[card.type] || 'inherit';
}

function formatCardDescription(description) {
    return String(description || '')
        .replace(/\r\n/g, '\n')
        .replace(/\n{2,}/g, '\n')
        .trim();
}

function cardHeaderClass(card) {
    if (card.type === 'Artifact') return cardStyles.headerArtifact;
    if (card.tier === 'Normal' && card.type === 'Spell') return cardStyles.headerSpell;
    return '';
}

function cardNameSizeClass(name) {
    const length = String(name || '').length;
    if (length > 30) return cardStyles.cardNameTiny;
    if (length > 24) return cardStyles.cardNameSmall;
    if (length > 18) return cardStyles.cardNameCompact;
    return '';
}

function cardTextSizeClass(text) {
    const length = String(text || '').length;
    if (length > 300) return cardStyles.cardTextVeryLong;
    if (length > 200) return cardStyles.cardTextLong;
    return '';
}

function pushKeywordText(nodes, text) {
    let last = 0;
    let match;
    KEYWORD_PATTERN.lastIndex = 0;
    while ((match = KEYWORD_PATTERN.exec(text))) {
        if (match.index > last) nodes.push(text.slice(last, match.index));
        const word = match[0];
        const color =
            KEYWORD_LOOKUP.get(word.toLowerCase()) ||
            KEYWORD_COLORS[KEYWORD_NAMES.find((keyword) => keyword.toLowerCase() === word.toLowerCase())];
        nodes.push(
            <span
                key={`keyword-${nodes.length}`}
                className={cardStyles.keyword}
                style={{ '--game-color': color }}
                data-keyword={word}
            >
                {word}
            </span>
        );
        last = match.index + word.length;
    }
    if (last < text.length) nodes.push(text.slice(last));
}

function manaToken(symbol) {
    if (/^\d+$/.test(symbol)) return { file: `cost_${symbol}`, label: `${symbol} Nihilo` };
    const info = MANA_INFO[symbol];
    return info ? { file: info.file, label: info.name } : null;
}

function CardDescription({ text }) {
    const assetUrl = useRunestoneAssetUrl();
    const parts = String(text || '').split(/(\{[^}]+\})/g);
    const nodes = [];
    for (const part of parts) {
        if (!part) continue;
        const match = part.match(/^\{([^}]+)\}$/);
        const token = match ? manaToken(match[1]) : null;
        if (!token) {
            pushKeywordText(nodes, part);
            continue;
        }
        nodes.push(
            <img
                key={`mana-${nodes.length}`}
                className={cardStyles.manaIcon}
                src={assetUrl(`${COST_IMAGE_BASE}/${token.file}.png`)}
                alt={token.label}
                title={token.label}
            />
        );
    }
    return nodes;
}

function ManaCost({ cost, className = '' }) {
    const assetUrl = useRunestoneAssetUrl();
    const tokens = costTokensList(cost);
    if (!tokens.length) return <span className={`${styles.cost} ${className}`}>0</span>;
    return (
        <span className={`${styles.cost} ${className}`} title={tokens.map((token) => token.label).join(', ')}>
            {tokens.map((token, index) => (
                <img
                    key={`${token.file}-${index}`}
                    className={styles.costIcon}
                    src={assetUrl(`${COST_IMAGE_BASE}/${token.file}.png`)}
                    alt={token.label}
                />
            ))}
        </span>
    );
}

function encodeDeckPayload(payload) {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeDeckPayload(token) {
    try {
        const normalized = token.replace(/-/g, '+').replace(/_/g, '/');
        const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
        const binary = atob(padded);
        const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
        return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
        return null;
    }
}

function extractToken(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    const queryMatch = text.match(/[?&](?:d|deck)=([^&\s]+)/);
    if (queryMatch) return queryMatch[1];
    const commandMatch = text.match(/(?:^|\s)([A-Za-z0-9_-]{16,})$/);
    if (commandMatch) return commandMatch[1];
    if (/^[A-Za-z0-9_-]{16,}$/.test(text)) return text;
    return '';
}

function parseDeckCommand(value) {
    const text = String(value || '').trim();
    const match = text.match(/^\/?runestonebag\s+import\s*\[([\s\S]*)\]\s*$/i);
    if (!match) return null;
    const tokens = match[1]
        .split(/[,\s]+/)
        .map((token) => token.trim())
        .filter(Boolean);
    if (tokens.some((token) => !/^\d+$/.test(token))) return null;
    return tokens.map(Number);
}

// The in-game /runestonebag command only understands the base numeric card
// ID. Alternative art has its own site-only ID, so never leak that into the
// import/export command even when a deck has alt art selected.
function inGameCardId(card) {
    const id = Number(card?.id);
    return Number.isInteger(id) && id > 0 ? id : null;
}

function parseDeckReference(value) {
    const text = String(value || '').trim();
    if (!text) return null;
    const urlMatch = text.match(/(?:\/runestones\/builder|\/cards\/deck|\/d)\/([A-Za-z0-9]{4,16})(?:[?#]([^\s#]*))?/i);
    if (urlMatch) {
        let revision = null;
        const query = urlMatch[2] || '';
        const match = query.match(/(?:^|&)v=(\d+)(?:&|$)/);
        if (match) revision = Number(match[1]);
        return { id: urlMatch[1], revision };
    }
    if (/^[A-Za-z0-9]{4,16}$/.test(text)) return { id: text, revision: null };
    return null;
}

export default function DeckBuilder(props) {
    return (
        <RunestoneAssetVersionProvider value={props.assetVersion}>
            <DeckBuilderContent {...props} />
        </RunestoneAssetVersionProvider>
    );
}

const MANA_TYPE_FILTER_OPTIONS = [
    { value: 'all', label: 'All mana types' },
    ...MANA_COLORS.map((color) => ({ value: color, label: MANA_INFO[color].name })),
    { value: NIHILO_MANA_TYPE, label: 'Nihilo' },
];

const SORT_OPTIONS = [
    { value: 'name', label: 'Name' },
    { value: 'cost', label: 'Mana cost (low to high)' },
    { value: 'costDesc', label: 'Mana cost (high to low)' },
    { value: 'manaType', label: 'Mana type' },
    { value: 'species', label: 'Species' },
    { value: 'keyword', label: 'Keyword' },
    { value: 'type', label: 'Card type' },
    { value: 'tier', label: 'Tier' },
    { value: 'rarity', label: 'Rarity' },
    { value: 'power', label: 'Power' },
    { value: 'health', label: 'Health' },
];

function filterOptions(values, allLabel) {
    return [{ value: 'all', label: allLabel }, ...values.map((value) => ({ value, label: value }))];
}

function FilterSelect({ id, label, value, onChange, options }) {
    return (
        <div className={styles.selectField}>
            <label className={styles.fieldLabel} htmlFor={id}>
                {label}
            </label>
            <Select
                classNamePrefix="sts-select"
                inputId={id}
                instanceId={id}
                value={options.find((option) => option.value === value) || options[0] || null}
                options={options}
                onChange={(option) => onChange(option ? option.value : 'all')}
                isSearchable={false}
                isClearable={false}
                menuPosition="absolute"
                menuPlacement="auto"
                theme={selectTheme}
                styles={selectStyles}
            />
        </div>
    );
}

const DECK_NAME_MAX = 50;
const DECK_NAME_COMMIT_DELAY = 300;

// Keeps typing local to the title field and commits the name to the page
// state after a short idle (or on blur). Setting deckName in the parent on
// every keystroke re-renders the whole card pool and deck grid.
function DeckTitleInput({ value, onCommit, onDirty, onFiltered }) {
    const [text, setText] = React.useState(value);
    const timerRef = React.useRef(null);
    const latestRef = React.useRef(value);
    const committedRef = React.useRef(value);

    React.useEffect(() => {
        latestRef.current = value;
        committedRef.current = value;
        setText(value);
    }, [value]);

    React.useEffect(
        () => () => {
            if (timerRef.current) window.clearTimeout(timerRef.current);
        },
        []
    );

    function cancelPending() {
        if (timerRef.current) {
            window.clearTimeout(timerRef.current);
            timerRef.current = null;
        }
    }

    function commitLatest() {
        cancelPending();
        const next = latestRef.current;
        if (next === committedRef.current) return;
        committedRef.current = next;
        onCommit(next);
    }

    return (
        <div className={styles.pageTitleWrap}>
            <Input
                className={styles.pageTitleInput}
                value={text}
                onChange={(event) => {
                    const { cleaned, found } = filterBadWords(event.target.value);
                    if (found) onFiltered?.();
                    const next = (found ? cleaned : event.target.value).slice(0, DECK_NAME_MAX);
                    latestRef.current = next;
                    setText(next);
                    onDirty();
                    cancelPending();
                    timerRef.current = window.setTimeout(() => {
                        timerRef.current = null;
                        commitLatest();
                    }, DECK_NAME_COMMIT_DELAY);
                }}
                onBlur={commitLatest}
                placeholder="Deck name"
                maxLength={DECK_NAME_MAX}
                aria-label="Deck name"
            />
            <span className={styles.pageTitleCounter} aria-hidden="true">
                {text.length}/{DECK_NAME_MAX}
            </span>
        </div>
    );
}

function DeckBuilderContent({ cards, error = false, savedDeck = null }) {
    const assetUrl = useRunestoneAssetUrl();
    const { showRedX, triggerRedX } = useRedX();
    const [deck, setDeck] = React.useState({});
    const [deckName, setDeckName] = React.useState('');
    const [standardRules, setStandardRules] = React.useState(true);
    const [cardArt, setCardArt] = React.useState({});
    const [artMenu, setArtMenu] = React.useState(null);
    const [saved, setSaved] = React.useState(true);
    const [loaded, setLoaded] = React.useState(false);
    const [notice, setNotice] = React.useState('');
    const [addedNotice, setAddedNotice] = React.useState(null);
    const [resetConfirm, setResetConfirm] = React.useState(false);
    const [importText, setImportText] = React.useState('');
    const [activeDeckId, setActiveDeckId] = React.useState(savedDeck?.id || null);
    const [deckRevision, setDeckRevision] = React.useState(savedDeck?.revision || null);
    const [latestRevision, setLatestRevision] = React.useState(
        savedDeck?.currentRevision ?? savedDeck?.revision ?? null
    );
    const [ownsDeck, setOwnsDeck] = React.useState(Boolean(savedDeck?.canEdit));
    const [saving, setSaving] = React.useState(false);
    const [savedAnonymously, setSavedAnonymously] = React.useState(
        Boolean(savedDeck && savedDeck.canEdit && !savedDeck.savedToAccount)
    );
    const [loggedIn, setLoggedIn] = React.useState(false);
    const [historyOpen, setHistoryOpen] = React.useState(false);
    const [canManageRevisions, setCanManageRevisions] = React.useState(
        Boolean(savedDeck?.canManageRevisions)
    );
    const [revisionHistoryPublic, setRevisionHistoryPublic] = React.useState(
        Boolean(savedDeck?.revisionHistoryPublic)
    );
    const [isPublic, setIsPublic] = React.useState(Boolean(savedDeck?.isPublic));
    const [anonymous, setAnonymous] = React.useState(Boolean(savedDeck?.anonymous));
    const [publiciseState, setPubliciseState] = React.useState(null);
    const [ownedCardIds, setOwnedCardIds] = React.useState(() => new Set());
    const [ownedLoaded, setOwnedLoaded] = React.useState(false);
    const [ownedOnly, setOwnedOnly] = React.useState(false);
    const [ownedBusyIds, setOwnedBusyIds] = React.useState(() => new Set());
    const [query, setQuery] = React.useState('');
    const [typeFilter, setTypeFilter] = React.useState('all');
    const [manaTypeFilter, setManaTypeFilter] = React.useState('all');
    const [tierFilter, setTierFilter] = React.useState('all');
    const [rarityFilter, setRarityFilter] = React.useState('all');
    const [speciesFilter, setSpeciesFilter] = React.useState('all');
    const [keywordFilter, setKeywordFilter] = React.useState('all');
    const [sort, setSort] = React.useState('name');
    const [direction, setDirection] = React.useState('asc');
    const [spoilers, setSpoilers] = React.useState(false);
    const [onlyUsable, setOnlyUsable] = React.useState(true);
    const [visiblePoolCount, setVisiblePoolCount] = React.useState(INITIAL_POOL_CARD_COUNT);
    const loadedRef = React.useRef(false);
    const deckNameRef = React.useRef('');
    const noticeTimer = React.useRef(null);
    const addedNoticeTimer = React.useRef(null);
    const resetTimerRef = React.useRef(null);
    const searchRef = React.useRef(null);
    const poolLoadMoreRef = React.useRef(null);

    const cardById = React.useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
    const allSpecies = React.useMemo(
        () => [...new Set(cards.flatMap((card) => card.species || []))].sort((a, b) => a.localeCompare(b)),
        [cards]
    );
    const allKeywords = React.useMemo(() => {
        const set = new Set();
        for (const card of cards) {
            for (const keyword of keywordsOf(card)) set.add(keyword);
        }
        return [...set].sort((a, b) => a.localeCompare(b));
    }, [cards]);

    function showNotice(text) {
        setNotice(text);
        if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
        noticeTimer.current = window.setTimeout(() => setNotice(''), 3500);
    }

    function showAddedNotice(card, copies, limit) {
        setAddedNotice({ id: card.id, name: card.name, copies, limit });
        if (addedNoticeTimer.current) window.clearTimeout(addedNoticeTimer.current);
        addedNoticeTimer.current = window.setTimeout(() => setAddedNotice(null), 1600);
    }

    function applyDeckName(next) {
        const value = String(next ?? '').slice(0, DECK_NAME_MAX);
        deckNameRef.current = value;
        setDeckName(value);
    }

    function applyStoredPayload(payload) {
        if (!payload || typeof payload !== 'object') return false;
        const nextDeck = {};
        const rawDeck = payload.deck || payload.d || {};
        for (const [id, copies] of Object.entries(rawDeck)) {
            const card = cardById.get(Number(id));
            if (!card) continue;
            const count = Math.min(Math.max(0, Math.floor(Number(copies) || 0)), Math.max(1, copyLimit(card)));
            if (count > 0) nextDeck[card.id] = count;
        }
        const nextCardArt = { ...readStoredCardArt() };
        const rawCardArt = payload.cardArt || payload.a;
        if (rawCardArt && typeof rawCardArt === 'object' && !Array.isArray(rawCardArt)) {
            for (const [id, altId] of Object.entries(rawCardArt)) {
                const cardId = Number(id);
                const value = String(altId || '');
                if (cardById.has(cardId) && /^[A-Za-z0-9_-]{1,64}$/.test(value)) {
                    nextCardArt[cardId] = value;
                }
            }
        }
        setDeck(nextDeck);
        setCardArt(nextCardArt);
        applyDeckName(payload.name ?? payload.n ?? '');
        setStandardRules(payload.standardRules !== false && payload.s !== 0 && payload.s !== false);
        return true;
    }

    React.useEffect(() => {
        let handled = false;
        if (savedDeck) {
            handled = applyStoredPayload({ ...savedDeck.state, name: savedDeck.name });
            setActiveDeckId(savedDeck.id);
            setDeckRevision(savedDeck.revision ?? null);
            setLatestRevision(savedDeck.currentRevision ?? savedDeck.revision ?? null);
            setOwnsDeck(Boolean(savedDeck.canEdit));
            setCanManageRevisions(Boolean(savedDeck.canManageRevisions));
            setRevisionHistoryPublic(Boolean(savedDeck.revisionHistoryPublic));
            setIsPublic(Boolean(savedDeck.isPublic));
            setAnonymous(Boolean(savedDeck.anonymous));
            setSavedAnonymously(Boolean(savedDeck.canEdit && !savedDeck.savedToAccount));
        } else {
            try {
                const params = new URLSearchParams(window.location.search);
                const token = params.get('d') || params.get('deck');
                if (token) {
                    const payload = decodeDeckPayload(token);
                    if (applyStoredPayload(payload)) handled = true;
                }
            } catch {
                // ignore malformed URL
            }
            if (!handled) {
                try {
                    const raw = window.localStorage.getItem(STORAGE_KEY);
                    if (raw) {
                        handled = applyStoredPayload(JSON.parse(raw));
                    } else {
                        const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
                        if (legacy) {
                            const parsed = JSON.parse(legacy);
                            handled = applyStoredPayload({ deck: parsed });
                        }
                    }
                } catch {
                    // Storage can be unavailable; start with an empty deck.
                }
            }
            setActiveDeckId(null);
            setDeckRevision(null);
            setLatestRevision(null);
            setOwnsDeck(false);
            setCanManageRevisions(false);
            setRevisionHistoryPublic(false);
            setIsPublic(false);
            setAnonymous(false);
            setPubliciseState(null);
            setHistoryOpen(false);
            setSavedAnonymously(false);
        }
        loadedRef.current = true;
        setLoaded(true);
        setSaved(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cardById, savedDeck]);

    React.useEffect(() => {
        let cancelled = false;
        fetch('/api/auth/session', { credentials: 'same-origin' })
            .then((response) => (response.ok ? response.json() : null))
            .then(async (data) => {
                if (cancelled) return;
                const logged = Boolean(data?.user);
                setLoggedIn(logged);
                if (logged && !savedDeck) setAnonymous(Boolean(data?.user?.anonymous));
                if (!logged) {
                    setOwnedCardIds(new Set());
                    setOwnedLoaded(true);
                    return;
                }
                try {
                    const response = await fetch('/api/v2/account/cards', { credentials: 'same-origin' });
                    const payload = response.ok ? await response.json() : null;
                    if (!cancelled && payload) {
                        setOwnedCardIds(new Set((payload.ownedCardIds || []).map(Number)));
                    }
                } catch {
                    // ignore ownership lookup errors
                } finally {
                    if (!cancelled) setOwnedLoaded(true);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setLoggedIn(false);
                    setOwnedLoaded(true);
                }
            });
        return () => {
            cancelled = true;
        };
    }, []);

    async function toggleOwnedCard(card) {
        if (!loggedIn) return;
        const cardId = Number(card.id);
        if (!Number.isInteger(cardId) || cardId <= 0) return;
        const nextOwned = !ownedCardIds.has(cardId);
        setOwnedCardIds((previous) => {
            const next = new Set(previous);
            if (nextOwned) next.add(cardId);
            else next.delete(cardId);
            return next;
        });
        setOwnedBusyIds((previous) => new Set(previous).add(cardId));
        try {
            const response = await fetch('/api/v2/account/cards', {
                method: 'PUT',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cardId, owned: nextOwned }),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) throw new Error('failed');
            setOwnedCardIds(new Set((data.ownedCardIds || []).map(Number)));
        } catch {
            setOwnedCardIds((previous) => {
                const next = new Set(previous);
                if (nextOwned) next.delete(cardId);
                else next.add(cardId);
                return next;
            });
            showNotice('Could not update owned cards.');
        } finally {
            setOwnedBusyIds((previous) => {
                const next = new Set(previous);
                next.delete(cardId);
                return next;
            });
        }
    }

    React.useEffect(() => {
        if (!loadedRef.current || !loaded) return;
        try {
            window.localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({
                    name: deckName,
                    deck,
                    standardRules,
                    cardArt,
                })
            );
        } catch {
            // Ignore storage errors.
        }
    }, [deck, deckName, standardRules, cardArt, loaded]);

    React.useEffect(
        () => () => {
            if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
        },
        []
    );

    function selectedAltFor(card) {
        if (!card?.alts?.length) return null;
        const altId = cardArt[card.id];
        if (!altId) return null;
        return card.alts.find((alt) => alt.id === altId) || null;
    }

    function openArtMenu(card, anchor) {
        if (!card?.alts?.length) return;
        setArtMenu({ card, anchor });
    }

    function selectCardArt(cardId, altId) {
        setCardArt((previous) => {
            const next = { ...previous };
            if (altId) next[cardId] = altId;
            else delete next[cardId];
            writeStoredCardArt(next);
            return next;
        });
        markDirty();
    }

    const entries = React.useMemo(
        () =>
            Object.entries(deck)
                .map(([id, copies]) => ({ card: cardById.get(Number(id)), copies }))
                .filter((entry) => entry.card && entry.copies > 0)
                .sort((a, b) => {
                    if (a.card.tier === 'Boss' && b.card.tier !== 'Boss') return -1;
                    if (b.card.tier === 'Boss' && a.card.tier !== 'Boss') return 1;
                    return a.card.name.localeCompare(b.card.name);
                }),
        [deck, cardById]
    );

    const bossEntry = entries.find((entry) => entry.card.tier === 'Boss') || null;
    const validation = React.useMemo(() => validateDeck(entries), [entries]);

    const counts = React.useMemo(() => {
        const result = { normal: 0, elite: 0, artifact: 0, spell: 0, total: 0 };
        for (const { card, copies } of entries) {
            result.total += copies;
            if (card.tier === 'Normal') result.normal += copies;
            else if (card.tier === 'Elite' || card.tier === 'Boss') result.elite += copies;
            if (card.type === 'Artifact') result.artifact += copies;
            else if (card.type === 'Spell') result.spell += copies;
        }
        return result;
    }, [entries]);

    const averages = React.useMemo(() => {
        const sums = { total: 0, nihilo: 0, A: 0, D: 0, E: 0, F: 0, L: 0, W: 0 };
        let totalCards = 0;
        for (const { card, copies } of entries) {
            const parsed = parseCost(card.cost);
            totalCards += copies;
            sums.total += parsed.total * copies;
            sums.nihilo += (parsed.nihilo || 0) * copies;
            for (const color of MANA_COLORS) sums[color] += (parsed[color] || 0) * copies;
        }
        const average = totalCards ? sums.total / totalCards : 0;
        const byColor = [];
        if (totalCards && sums.nihilo > 0) {
            byColor.push({ key: 'nihilo', label: 'Nihilo', file: 'cost_1', value: sums.nihilo / totalCards });
        }
        for (const color of MANA_COLORS) {
            if (totalCards && sums[color] > 0) {
                byColor.push({
                    key: color,
                    label: MANA_INFO[color].name,
                    file: MANA_INFO[color].file,
                    value: sums[color] / totalCards,
                });
            }
        }
        return { average, byColor };
    }, [entries]);

    function markDirty() {
        setSaved(false);
        setSavedAnonymously(false);
    }

    function handleSlotHover(event) {
        const el = event.currentTarget;
        const rect = el.getBoundingClientRect();
        const margin = rect.width * 0.22;
        if (rect.left < margin) el.dataset.hoverEdge = 'left';
        else if (window.innerWidth - rect.right < margin) el.dataset.hoverEdge = 'right';
        else delete el.dataset.hoverEdge;
    }

    function canAddCard(card) {
        const current = deck[card.id] || 0;
        const limit = copyLimit(card);
        if (limit === 0 || current >= limit || counts.total >= DECK_MAX) return false;
        if (standardRules) {
            if (card.tier === 'Boss' && bossEntry && bossEntry.card.id !== card.id) return false;
            if (isCorrupted(card) && entries.some((entry) => isCorrupted(entry.card))) return false;
        }
        return true;
    }

    function addCard(card) {
        const current = deck[card.id] || 0;
        const limit = copyLimit(card);
        if (limit === 0) {
            showNotice('Token cards are created by effects and are not added to decks.');
            return;
        }
        if (current >= limit) return;
        if (counts.total >= DECK_MAX) {
            showNotice(`A deck can hold at most ${DECK_MAX} cards.`);
            return;
        }
        if (standardRules) {
            if (card.tier === 'Boss' && bossEntry && bossEntry.card.id !== card.id) {
                showNotice('Only one Boss can be in a deck. Remove the current Boss first.');
                return;
            }
            if (isCorrupted(card) && entries.some((entry) => isCorrupted(entry.card))) {
                showNotice('Only one Corrupted card is allowed in a deck.');
                return;
            }
        }
        const nextCopies = Math.min(limit, current + 1);
        setDeck((previous) => ({ ...previous, [card.id]: Math.min(limit, (previous[card.id] || 0) + 1) }));
        showAddedNotice(card, nextCopies, limit);
        if (card.tier === 'Boss' && tierFilter === 'Boss') setTierFilter('all');
        markDirty();
    }

    function adjustCopies(card, delta) {
        const current = deck[card.id] || 0;
        const limit = copyLimit(card);
        const next = Math.max(0, Math.min(limit, current + delta));
        if (next === current) return;
        if (next > 0 && standardRules) {
            if (card.tier === 'Boss' && bossEntry && bossEntry.card.id !== card.id) return;
            if (isCorrupted(card) && entries.some((entry) => entry.card.id !== card.id && isCorrupted(entry.card))) {
                return;
            }
        }
        setDeck((previous) => {
            const following = { ...previous };
            if (next <= 0) delete following[card.id];
            else following[card.id] = next;
            return following;
        });
        // Removing the last copy keeps the personal art preference for this
        // card, so adding it again later uses the same choice.
        markDirty();
    }

    function clearDeck() {
        if (Object.keys(deck).length === 0 && !deckNameRef.current) {
            setResetConfirm(false);
            return;
        }
        if (!resetConfirm) {
            setResetConfirm(true);
            if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
            resetTimerRef.current = window.setTimeout(() => setResetConfirm(false), 2500);
            return;
        }
        if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
        setResetConfirm(false);
        setDeck({});
        setCardArt(readStoredCardArt());
        applyDeckName('');
        setActiveDeckId(null);
        setDeckRevision(null);
        setLatestRevision(null);
        setOwnsDeck(false);
        setCanManageRevisions(false);
        setRevisionHistoryPublic(false);
        setIsPublic(false);
        setAnonymous(false);
        setPubliciseState(null);
        setHistoryOpen(false);
        setSavedAnonymously(false);
        updateAddressBar(null);
        setSaved(false);
    }

    function resetFilters() {
        setQuery('');
        setTypeFilter('all');
        setManaTypeFilter('all');
        setTierFilter('all');
        setRarityFilter('all');
        setSpeciesFilter('all');
        setKeywordFilter('all');
        setSort('name');
        setDirection('asc');
        setSpoilers(false);
        setOnlyUsable(true);
        setOwnedOnly(false);
    }

    function updateAddressBar(id, version) {
        if (typeof window === 'undefined') return;
        const url = id ? `/runestones/builder/${id}${version ? `?v=${version}` : ''}` : '/runestones/builder';
        window.history.replaceState(null, '', url);
    }

    function serverDeckUrl(id) {
        return `${window.location.origin}/d/${id}`;
    }

    async function saveDeckToServer() {
        const payload = {
            state: {
                deck,
                standardRules,
                ...(Object.keys(cardArt).length > 0 ? { cardArt } : {}),
            },
            name: deckNameRef.current.trim() || null,
            ...(loggedIn && isPublic ? { publicise: true, anonymous } : {}),
        };
        try {
            let response;
            if (activeDeckId && ownsDeck) {
                response = await fetch(`/api/v2/decks/${activeDeckId}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify(payload),
                });
                if (response.status === 403) {
                    response = await fetch('/api/v2/decks', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'same-origin',
                        body: JSON.stringify(payload),
                    });
                }
            } else {
                response = await fetch('/api/v2/decks', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify(payload),
                });
            }
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) {
                if (data?.error === 'profanity') triggerRedX();
                showNotice(
                    data?.error === 'profanity'
                        ? 'Deck name contains blocked words.'
                        : data?.hint || data?.error || 'Could not save deck.'
                );
                return null;
            }
            const savedId = data.id || activeDeckId;
            const version = data.version ?? 1;
            if (savedId) {
                setActiveDeckId(savedId);
                setDeckRevision(version);
                setLatestRevision(version);
                setOwnsDeck(true);
                setCanManageRevisions(true);
                if (data.name !== undefined && data.name !== null) applyDeckName(data.name);
                if (data.isPublic !== undefined) setIsPublic(Boolean(data.isPublic));
                if (data.anonymous !== undefined) setAnonymous(Boolean(data.anonymous));
                setSavedAnonymously(!data.savedToAccount);
                updateAddressBar(savedId, version);
            }
            setSaved(true);
            return { ...data, id: savedId, version };
        } catch {
            showNotice('Could not save deck. Check your connection and try again.');
            return null;
        }
    }

    async function saveDeck() {
        setSaving(true);
        try {
            const result = await saveDeckToServer();
            if (result) {
                showNotice(
                    result.savedToAccount
                        ? 'Deck saved to your account.'
                        : 'Deck saved. Log in to attach it to your account.'
                );
            }
        } finally {
            setSaving(false);
        }
    }

    async function setDeckVisibility(nextPublic, nextAnonymous) {
        if (publiciseState === 'saving') return;
        if (!loggedIn) {
            showNotice('Log in with Discord to publish your deck.');
            return;
        }
        if (!activeDeckId) {
            setIsPublic(nextPublic);
            setAnonymous(nextAnonymous);
            setPubliciseState(null);
            showNotice(
                nextPublic
                    ? 'Deck will be added to the Public Deck Database when you save.'
                    : 'Deck is private.'
            );
            return;
        }
        if (!ownsDeck) return;
        setPubliciseState('saving');
        let profanityHit = false;
        try {
            const response = await fetch(`/api/v2/decks/${encodeURIComponent(activeDeckId)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ publicise: nextPublic, anonymous: nextAnonymous }),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) {
                if (data?.error === 'profanity') {
                    profanityHit = true;
                    triggerRedX();
                    setPubliciseState('profanity');
                    setTimeout(() => setPubliciseState((state) => (state === 'profanity' ? null : state)), 5000);
                } else {
                    setPubliciseState('error');
                    setTimeout(() => setPubliciseState((state) => (state === 'error' ? null : state)), 5000);
                }
                return;
            }
            setIsPublic(Boolean(data.isPublic));
            setAnonymous(Boolean(data.anonymous));
            if (data.version) {
                setDeckRevision(data.version);
                setLatestRevision(data.version);
                updateAddressBar(activeDeckId, data.version);
            }
            setPubliciseState(null);
            showNotice(
                data.isPublic
                    ? 'Deck added to the Public Deck Database.'
                    : 'Deck removed from the Public Deck Database.'
            );
        } catch {
            if (!profanityHit) {
                setPubliciseState('error');
                setTimeout(() => setPubliciseState((state) => (state === 'error' ? null : state)), 5000);
            }
        }
    }

    function copyText(text, message) {
        if (navigator.clipboard?.writeText) {
            navigator.clipboard
                .writeText(text)
                .then(() => showNotice(message))
                .catch(() => showNotice(message));
        } else {
            showNotice(message);
        }
    }

    async function copyBuildLink() {
        let id = activeDeckId;
        let version = deckRevision;
        if (!id || !saved) {
            const result = await saveDeckToServer();
            if (!result) return;
            id = result.id;
            version = result.version ?? deckRevision ?? 1;
        }
        copyText(serverDeckUrl(id), 'Deck link copied.');
    }

    async function copyDiscordLink() {
        let id = activeDeckId;
        let version = deckRevision;
        if (!id || !saved) {
            const result = await saveDeckToServer();
            if (!result) return;
            id = result.id;
            version = result.version ?? deckRevision ?? 1;
        }
        const label = deckNameRef.current.trim() || 'Runestone Deck';
        copyText(`[${label}](${serverDeckUrl(id)})`, 'Discord link copied.');
    }

    function exportInGameCommand() {
        const ids = [];
        for (const { card, copies } of entries) {
            const id = inGameCardId(card);
            if (id === null) continue;
            for (let i = 0; i < copies; i += 1) ids.push(id);
        }
        copyText(`/runestonebag import [${ids.join(',')}]`, 'In-game command copied.');
    }

    async function importDeck() {
        const commandIds = parseDeckCommand(importText);
        if (commandIds) {
            const nextDeck = {};
            let total = 0;
            for (const id of commandIds) {
                const card = cardById.get(Number(id));
                if (!card || total >= DECK_MAX) continue;
                const baseId = inGameCardId(card);
                if (baseId === null) continue;
                const limit = copyLimit(card);
                const current = nextDeck[baseId] || 0;
                if (limit <= 0 || current >= limit) continue;
                nextDeck[baseId] = current + 1;
                total += 1;
            }
            if (Object.keys(nextDeck).length === 0 && commandIds.length > 0) {
                showNotice('No valid cards found in that command.');
                return;
            }
            if (
                applyStoredPayload({
                    deck: nextDeck,
                    name: deckNameRef.current,
                    standardRules,
                })
            ) {
                setActiveDeckId(null);
                setDeckRevision(null);
                setLatestRevision(null);
                setOwnsDeck(false);
                setCanManageRevisions(false);
                setRevisionHistoryPublic(false);
                setIsPublic(false);
                setAnonymous(false);
                setPubliciseState(null);
                setHistoryOpen(false);
                setSavedAnonymously(false);
                updateAddressBar(null);
                setImportText('');
                setSaved(false);
                showNotice('Deck imported.');
            } else {
                showNotice('Could not read that command.');
            }
            return;
        }

        const reference = parseDeckReference(importText);
        if (reference) {
            try {
                const query = reference.revision ? `?v=${reference.revision}` : '';
                const response = await fetch(`/api/v2/decks/${encodeURIComponent(reference.id)}${query}`, {
                    credentials: 'same-origin',
                });
                const data = await response.json().catch(() => null);
                if (!response.ok || !data || !data.state) {
                    showNotice(data?.error || 'Could not read that deck link.');
                    return;
                }
                if (applyStoredPayload({ ...data.state, name: data.name })) {
                    const version = data.revision ?? data.currentRevision ?? 1;
                    setActiveDeckId(data.id);
                    setDeckRevision(version);
                    setLatestRevision(data.currentRevision ?? version);
                    setOwnsDeck(Boolean(data.canEdit));
                    setCanManageRevisions(Boolean(data.canManageRevisions));
                    setRevisionHistoryPublic(Boolean(data.revisionHistoryPublic));
                    setIsPublic(Boolean(data.isPublic));
                    setAnonymous(Boolean(data.anonymous));
                    setPubliciseState(null);
                    setSavedAnonymously(Boolean(data.canEdit && !data.savedToAccount));
                    setImportText('');
                    setSaved(true);
                    updateAddressBar(data.id, version);
                    showNotice('Deck imported.');
                } else {
                    showNotice('That deck link is empty or invalid.');
                }
            } catch {
                showNotice('Could not read that deck link.');
            }
            return;
        }

        const token = extractToken(importText);
        if (!token) {
            showNotice('Enter a /runestonebag import [...] command or a deck link.');
            return;
        }
        const payload = decodeDeckPayload(token);
        if (!payload || typeof payload !== 'object') {
            showNotice('Could not read that deck link.');
            return;
        }
        if (applyStoredPayload(payload)) {
            setActiveDeckId(null);
            setDeckRevision(null);
            setLatestRevision(null);
            setOwnsDeck(false);
            setCanManageRevisions(false);
            setRevisionHistoryPublic(false);
            setIsPublic(false);
            setAnonymous(false);
            setPubliciseState(null);
            setHistoryOpen(false);
            setSavedAnonymously(false);
            updateAddressBar(null);
            setImportText('');
            setSaved(false);
            showNotice('Deck imported.');
        } else {
            showNotice('That deck link is empty or invalid.');
        }
    }

    const poolCards = React.useMemo(() => {
        const needle = query.trim().toLowerCase().replace(/^#/, '');
        const bossColors = bossEntry
            ? new Set(MANA_COLORS.filter((color) => (parseCost(bossEntry.card.cost)[color] || 0) > 0))
            : null;
        const filtered = cards.filter((card) => {
            if (card.tier === 'Token') return false;
            if (typeFilter !== 'all' && card.type !== typeFilter) return false;
            if (!cardHasManaType(card, manaTypeFilter)) return false;
            if (tierFilter !== 'all' && card.tier !== tierFilter) return false;
            if (rarityFilter !== 'all' && card.rarity !== rarityFilter) return false;
            if (speciesFilter !== 'all' && !(card.species || []).includes(speciesFilter)) return false;
            const cardKeywords = keywordsOf(card);
            if (keywordFilter !== 'all' && !cardKeywords.includes(keywordFilter)) return false;
            if (!needle) {
                // still apply usability filters below
            } else if (/^\d+$/.test(needle)) {
                if (String(card.id) !== needle) return false;
            } else if (
                !`${card.id} ${card.name} ${card.description} ${card.type} ${card.tier} ${card.rarity || ''} ${(
                    card.species || []
                ).join(' ')} ${cardKeywords.join(' ')}`
                    .toLowerCase()
                    .includes(needle)
            ) {
                return false;
            }
            if (ownedOnly && !ownedCardIds.has(Number(card.id))) return false;
            if (onlyUsable) {
                const copies = deck[card.id] || 0;
                const limit = copyLimit(card);
                if (copies >= limit) return false;
                if (bossColors) {
                    const parsed = parseCost(card.cost);
                    if (MANA_COLORS.some((color) => (parsed[color] || 0) > 0 && !bossColors.has(color))) return false;
                }
                if (standardRules) {
                    if (card.tier === 'Boss' && bossEntry && bossEntry.card.id !== card.id) return false;
                    if (
                        isCorrupted(card) &&
                        entries.some((entry) => entry.card.id !== card.id && isCorrupted(entry.card))
                    ) {
                        return false;
                    }
                }
            }
            return true;
        });
        return sortCards(filtered, sort, direction);
    }, [
        cards,
        query,
        typeFilter,
        manaTypeFilter,
        tierFilter,
        rarityFilter,
        speciesFilter,
        keywordFilter,
        sort,
        direction,
        onlyUsable,
        ownedOnly,
        ownedCardIds,
        bossEntry,
        standardRules,
        validation,
        entries,
        deck,
    ]);

    // Render the card pool in chunks like the Runestone cards page: a smaller
    // initial batch keeps the builder responsive and more cards load as the
    // end of the list scrolls into view.
    React.useEffect(() => {
        setVisiblePoolCount(INITIAL_POOL_CARD_COUNT);
    }, [
        query,
        typeFilter,
        manaTypeFilter,
        tierFilter,
        rarityFilter,
        speciesFilter,
        keywordFilter,
        sort,
        direction,
        onlyUsable,
        ownedOnly,
        standardRules,
    ]);

    React.useEffect(() => {
        const node = poolLoadMoreRef.current;
        if (!node || visiblePoolCount >= poolCards.length) return undefined;
        if (typeof IntersectionObserver === 'undefined') {
            setVisiblePoolCount(poolCards.length);
            return undefined;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setVisiblePoolCount((current) =>
                        Math.min(current + POOL_CARD_LOAD_STEP, poolCards.length)
                    );
                }
            },
            { rootMargin: '600px 0px' }
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [visiblePoolCount, poolCards.length]);

    const displayedPoolCards = React.useMemo(
        () => poolCards.slice(0, visiblePoolCount),
        [poolCards, visiblePoolCount]
    );
    const hasMorePoolCards = visiblePoolCount < poolCards.length;

    const typeOptions = React.useMemo(
        () => [...new Set(cards.map((card) => card.type).filter(Boolean))].sort(),
        [cards]
    );
    const tierOptions = React.useMemo(
        () => ['Normal', 'Elite', 'Boss'].filter((tier) => cards.some((card) => card.tier === tier)),
        [cards]
    );
    const rarityOptions = React.useMemo(
        () => [...new Set(cards.map((card) => card.rarity).filter(Boolean))].sort(),
        [cards]
    );

    const slotCards = [];
    if (bossEntry) {
        for (let i = 0; i < bossEntry.copies; i += 1) slotCards.push(bossEntry.card);
    }
    for (const { card, copies } of entries) {
        if (card.tier === 'Boss') continue;
        for (let i = 0; i < copies; i += 1) slotCards.push(card);
    }
    const totalCards = slotCards.length;
    const slotCount = Math.min(
        DECK_MAX,
        Math.max(DECK_MIN, Math.ceil((Math.max(1, totalCards) + (totalCards >= DECK_MIN ? 1 : 0)) / 9) * 9)
    );
    const standardIssues = standardRules ? validation.issues : [];

    return (
        <Page className={styles.page}>
            <div className={styles.headerLayout}>
                <div className={styles.titleRow}>
                    <DeckTitleInput
                        value={deckName}
                        onCommit={applyDeckName}
                        onDirty={markDirty}
                        onFiltered={triggerRedX}
                    />
                    <div className={styles.identityBar}>
                        <div className={styles.averageLine}>
                            <span className={styles.fieldLabel}>Average mana cost:</span>
                            <strong>{averages.average.toFixed(1)}</strong>
                            {averages.byColor.map((entry) => (
                                <span key={entry.key} className={styles.averageItem}>
                                    <img
                                        className={styles.inlineMana}
                                        src={assetUrl(`${COST_IMAGE_BASE}/${entry.file}.png`)}
                                        alt={entry.label}
                                        title={entry.label}
                                    />
                                    {entry.value.toFixed(1)}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>
                <aside className={styles.sideSummary}>
                    <h2 className={styles.overviewTitle}>Deck summary</h2>
                    <ul className={styles.summaryList}>
                        <li>
                            <strong>{counts.normal}x</strong> Normal cards
                        </li>
                        <li>
                            <strong>{counts.elite}x</strong> Elites &amp; Bosses
                        </li>
                        <li>
                            <strong>{counts.artifact}x</strong> Artifacts
                        </li>
                        <li>
                            <strong>{counts.spell}x</strong> Spells
                        </li>
                        <li className={styles.summaryTotal}>
                            <strong>{counts.total}x</strong> Total
                        </li>
                    </ul>
                    <p className={styles.gridCount}>
                        {totalCards}/{DECK_MAX} cards. ({DECK_MIN} minimum required)
                    </p>
                </aside>
                <div className={styles.importBox}>
                    <div className={styles.importRow}>
                        <Input
                            className={styles.input}
                            value={importText}
                            onChange={(event) => setImportText(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') importDeck();
                            }}
                            placeholder="/runestonebag import [1,2] or deck link"
                            aria-label="Import deck command or deck link"
                        />
                        <Button className={styles.importButton} onClick={importDeck}>
                            Import
                        </Button>
                    </div>
                    <div className={styles.importActions}>
                        <label className={styles.rulesToggle}>
                            <input
                                type="checkbox"
                                checked={standardRules}
                                onChange={(event) => {
                                    setStandardRules(event.target.checked);
                                    markDirty();
                                }}
                            />
                            Standard deck rules
                        </label>
                    </div>
                </div>
            </div>
            {standardIssues.length > 0 ? (
                <div className={styles.errorBanner} role="alert">
                    {standardIssues.join(' ')}
                </div>
            ) : null}
            <div className={styles.topActions}>
                <Button variant="action" onClick={saveDeck} disabled={saved || saving}>
                    {saving ? 'Saving...' : saved ? 'Saved' : 'Save deck'}
                </Button>
                <Button variant="action" onClick={copyBuildLink}>
                    Copy deck link
                </Button>
                <Button variant="action" onClick={copyDiscordLink}>
                    Copy link for Discord
                </Button>
                <Button variant="action" onClick={exportInGameCommand}>
                    Export in-game cmd
                </Button>
                {activeDeckId && (canManageRevisions || revisionHistoryPublic) ? (
                    <Button variant="action" onClick={() => setHistoryOpen(true)} disabled={saving}>
                        Versions
                    </Button>
                ) : null}
                <Button variant="reset" onClick={clearDeck}>
                    {resetConfirm ? 'Confirm' : 'Reset'}
                </Button>
            </div>

            {loggedIn && !savedDeck?.deleted && (!activeDeckId || ownsDeck) ? (
                <div className={styles.publiciseRow}>
                    <button
                        type="button"
                        className={`${styles.publiciseBtn}${isPublic ? ` ${styles.publiciseOn}` : ''}`}
                        onClick={() => setDeckVisibility(!isPublic, anonymous)}
                        disabled={publiciseState === 'saving' || saving}
                        title={
                            isPublic
                                ? 'Remove your deck from the Public Deck Database.'
                                : 'Add your deck to the Public Deck Database for others to browse and copy.'
                        }
                    >
                        {publiciseState === 'saving' ? 'Saving...' : isPublic ? 'Make private' : 'Publicise'}
                    </button>
                    {isPublic ? (
                        <label className={styles.anonCheck}>
                            <input
                                type="checkbox"
                                checked={anonymous}
                                onChange={(event) => setDeckVisibility(true, event.target.checked)}
                                disabled={publiciseState === 'saving'}
                            />
                            Post anonymously
                        </label>
                    ) : null}
                    {!activeDeckId ? (
                        <span className={styles.publiciseHint}>
                            The deck will be published when you save it.
                        </span>
                    ) : null}
                    {publiciseState === 'profanity' ? (
                        <span className={styles.publiciseError}>Deck name contains blocked words.</span>
                    ) : null}
                    {publiciseState === 'error' ? (
                        <span className={styles.publiciseError}>
                            Could not update the deck&apos;s visibility. Try again.
                        </span>
                    ) : null}
                </div>
            ) : null}

            {error ? <ErrorText className={styles.error}>Could not load Runestone cards.</ErrorText> : null}
            {notice ? (
                <Muted as="div" className={styles.notice} role="status">
                    {notice}
                </Muted>
            ) : null}

            {savedAnonymously ? (
                <div className={styles.saveWarning} role="status">
                    <strong>Saved, but not to your account!</strong>{' '}
                    {loggedIn ? (
                        'Save again to attach it to your account.'
                    ) : (
                        <>
                            <a
                                href={`/api/auth/discord/login?next=${encodeURIComponent(
                                    activeDeckId ? `/runestones/builder/${activeDeckId}` : '/runestones/builder'
                                )}`}
                            >
                                Log in
                            </a>{' '}
                            to save it to your account.
                        </>
                    )}
                </div>
            ) : null}

            <div className={styles.deckMain}>
                {entries.length === 0 ? (
                    <p className={styles.muted}>
                        Your deck is empty. Add cards below or click an empty slot to find a card. Normal cards allow 3
                        copies; Elite and Boss cards allow 1.
                    </p>
                ) : null}
                <div className={styles.deckGrid}>
                    {Array.from({ length: slotCount }).map((_, index) => {
                        const card = slotCards[index] || null;
                        const isBossSlot = index === 0 && !bossEntry;
                        if (!card) {
                            const isExtra = index >= DECK_MIN;
                            return (
                                <button
                                    key={`empty-${index}`}
                                    type="button"
                                    className={`${styles.slot} ${styles.slotEmpty}${
                                        isBossSlot ? ` ${styles.slotBossRequired}` : ''
                                    }${isExtra ? ` ${styles.slotEmptyExtra}` : ''}`}
                                    onClick={() => {
                                        if (isBossSlot) setTierFilter('Boss');
                                        searchRef.current?.focus();
                                    }}
                                    title={isBossSlot ? 'Boss slot (required)' : 'Add a card'}
                                >
                                    <span className={styles.emptyPlus}>+</span>
                                    {isBossSlot ? <span className={styles.emptyLabel}>Boss</span> : null}
                                    {isExtra && index === DECK_MIN ? (
                                        <span className={styles.emptyLabel}>Extra slots</span>
                                    ) : null}
                                </button>
                            );
                        }
                        const headerBackground =
                            card.type === 'Artifact'
                                ? '#ae4c3e'
                                : card.tier === 'Normal' && card.type === 'Spell'
                                  ? '#508ca8'
                                  : undefined;
                        const description = formatCardDescription(card.description);
                        const canDuplicate = canAddCard(card);
                        const selectedAlt = selectedAltFor(card);
                        const slotArtUrl = selectedAlt ? selectedAlt.url : `${ART_IMAGE_BASE}/${card.id}.webp`;
                        return (
                            <div
                                key={`slot-${index}-${card.id}`}
                                data-keyword-scope=""
                                data-slot-card={card.id}
                                className={`${styles.slot} ${styles.slotCard}${
                                    selectedAlt?.fullCard ? ` ${styles.slotFullArt}` : ''
                                }`}
                                style={{
                                    '--slot-accent': card.accent || '#b7a47e',
                                    ...(selectedAlt?.fullCard
                                        ? { backgroundImage: `url(${assetUrl(selectedAlt.url)})` }
                                        : {}),
                                }}
                                tabIndex={0}
                                onMouseEnter={handleSlotHover}
                                onFocus={handleSlotHover}
                            >
                                <div className={styles.slotActions}>
                                    {canDuplicate ? (
                                        <button
                                            type="button"
                                            className={styles.slotDuplicate}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                addCard(card);
                                            }}
                                            aria-label={`Duplicate ${card.name}`}
                                            title="Duplicate copy"
                                        >
                                            +
                                        </button>
                                    ) : null}
                                    <button
                                        type="button"
                                        className={styles.slotRemove}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            adjustCopies(card, -1);
                                        }}
                                        aria-label={`Remove ${card.name}`}
                                        title="Remove copy"
                                    >
                                        &times;
                                    </button>
                                </div>
                                <div className={styles.slotTop}>
                                    <div
                                        className={styles.slotHeader}
                                        style={
                                            headerBackground
                                                ? {
                                                      background: headerBackground,
                                                      borderBottomColor: 'rgba(0, 0, 0, 0.25)',
                                                  }
                                                : undefined
                                        }
                                    >
                                        <span
                                            className={styles.slotName}
                                            style={{
                                                ...(cardNameColor(card) && cardNameColor(card) !== 'inherit'
                                                    ? { '--game-color': cardNameColor(card) }
                                                    : {}),
                                                ...(headerBackground ? { '--game-color-mix': '100%' } : {}),
                                            }}
                                            title={card.name}
                                        >
                                            {card.name}
                                        </span>
                                        <ManaCost cost={card.cost} className={styles.slotCost} />
                                    </div>
                                    <img
                                        className={styles.slotArt}
                                        src={assetUrl(slotArtUrl)}
                                        alt=""
                                        loading="lazy"
                                        decoding="async"
                                    />
                                </div>
                                <div className={styles.slotDetails}>
                                    <div className={styles.slotDetailsInner}>
                                        <div className={styles.slotDetailsContent}>
                                            {description ? (
                                                <p className={styles.slotDescription}>
                                                    <CardDescription text={description} />
                                                </p>
                                            ) : null}
                                            <div className={styles.slotFooter}>
                                                {card.power != null || card.health != null ? (
                                                    <div className={styles.slotStatsRow}>
                                                        {card.power != null ? (
                                                            <span className={styles.slotStat}>
                                                                <span className={styles.slotStatLabel}>Power</span>
                                                                <span
                                                                    className={`${styles.slotStatValue} ${styles.slotPowerValue}`}
                                                                >
                                                                    {card.power}
                                                                </span>
                                                            </span>
                                                        ) : (
                                                            <span />
                                                        )}
                                                        {card.health != null ? (
                                                            <span
                                                                className={`${styles.slotStat} ${styles.slotStatRight}`}
                                                            >
                                                                <span className={styles.slotStatLabel}>Health</span>
                                                                <span
                                                                    className={`${styles.slotStatValue} ${styles.slotHealthValue}`}
                                                                >
                                                                    {card.health}
                                                                </span>
                                                            </span>
                                                        ) : (
                                                            <span />
                                                        )}
                                                    </div>
                                                ) : null}
                                                <div className={styles.slotIdentity}>
                                                    <span
                                                        className={styles.slotCardType}
                                                        style={{ color: TYPE_COLORS[card.type] || 'inherit' }}
                                                    >
                                                        {card.tierRaw || `${card.tier} ${card.type}`}
                                                    </span>
                                                    {card.species?.length ? (
                                                        <span className={styles.slotSpecies}>
                                                            {card.species.join(' / ')}
                                                        </span>
                                                    ) : null}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
                <p className={styles.helpText}>Empty slots after 27 cards add rows up to {DECK_MAX} cards.</p>
            </div>

            <section className={styles.poolSection}>
                <div className={styles.poolHeader}>
                    <h2 className={styles.sectionHeading}>Card pool</h2>
                    <span className={styles.poolCount}>
                        {poolCards.length} cards
                        {loggedIn && ownedLoaded ? ` / ${ownedCardIds.size} owned` : ''}
                        {loggedIn ? (
                            <a className={styles.ownedPageLink} href="/runestones/owned">
                                Manage owned cards
                            </a>
                        ) : null}
                    </span>
                </div>
                <div className={styles.filters}>
                    <label className={styles.searchField}>
                        <span className={styles.fieldLabel}>Search</span>
                        <input
                            ref={searchRef}
                            type="text"
                            className={styles.input}
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder="Name, text, ID, or species"
                        />
                    </label>
                    <FilterSelect
                        id="deck-type-filter"
                        label="Type"
                        value={typeFilter}
                        onChange={setTypeFilter}
                        options={filterOptions(typeOptions, 'All types')}
                    />
                    <FilterSelect
                        id="deck-mana-type-filter"
                        label="Mana type"
                        value={manaTypeFilter}
                        onChange={setManaTypeFilter}
                        options={MANA_TYPE_FILTER_OPTIONS}
                    />
                    <FilterSelect
                        id="deck-tier-filter"
                        label="Tier"
                        value={tierFilter}
                        onChange={setTierFilter}
                        options={filterOptions(tierOptions, 'All tiers')}
                    />
                    <FilterSelect
                        id="deck-rarity-filter"
                        label="Rarity"
                        value={rarityFilter}
                        onChange={setRarityFilter}
                        options={filterOptions(rarityOptions, 'All rarities')}
                    />
                    <FilterSelect
                        id="deck-species-filter"
                        label="Species"
                        value={speciesFilter}
                        onChange={setSpeciesFilter}
                        options={filterOptions(allSpecies, 'All species')}
                    />
                    <FilterSelect
                        id="deck-keyword-filter"
                        label="Keyword"
                        value={keywordFilter}
                        onChange={setKeywordFilter}
                        options={filterOptions(allKeywords, 'All keywords')}
                    />
                    <FilterSelect
                        id="deck-sort-filter"
                        label="Sort by"
                        value={sort}
                        onChange={setSort}
                        options={SORT_OPTIONS}
                    />
                    <Button
                        onClick={() => setDirection((value) => (value === 'asc' ? 'desc' : 'asc'))}
                        title="Toggle sort direction"
                    >
                        {direction === 'asc' ? 'Ascending' : 'Descending'}
                    </Button>
                </div>
                <div className={styles.filterActions}>
                    <label className={styles.usableToggle}>
                        <input
                            type="checkbox"
                            checked={onlyUsable}
                            onChange={(event) => setOnlyUsable(event.target.checked)}
                        />
                        Match Boss colours &amp; hide unusable
                    </label>
                    {loggedIn ? (
                        <label className={styles.usableToggle}>
                            <input
                                type="checkbox"
                                checked={ownedOnly}
                                onChange={(event) => setOwnedOnly(event.target.checked)}
                            />
                            Owned cards only
                        </label>
                    ) : null}
                    <div className={styles.filterButtons}>
                        <Button
                            className={spoilers ? styles.activeButton : undefined}
                            onClick={() => setSpoilers((value) => !value)}
                            aria-pressed={spoilers}
                        >
                            {spoilers ? 'Unspoiler cards' : 'Spoiler cards'}
                        </Button>
                        <Button onClick={resetFilters}>Reset filters</Button>
                    </div>
                </div>

                {poolCards.length === 0 ? (
                    <p className={styles.muted}>No cards match these filters.</p>
                ) : (
                    <>
                        <div className={styles.poolGrid}>
                            {displayedPoolCards.map((card) => {
                            const copies = deck[card.id] || 0;
                            const limit = copyLimit(card);
                            const atLimit = copies >= limit;
                            const bossConflict =
                                standardRules && card.tier === 'Boss' && bossEntry && bossEntry.card.id !== card.id;
                            const corruptedConflict =
                                standardRules && isCorrupted(card) && entries.some((entry) => isCorrupted(entry.card));
                            const canAdd = canAddCard(card);
                            const description = formatCardDescription(card.description);
                            const tokens = costTokensList(card.cost);
                            const costLabel = tokens.map((token) => token.label).join(', ');
                            const nameColor = cardNameColor(card);
                            const typeColor = TYPE_COLORS[card.type] || 'inherit';
                            const headerClass = cardHeaderClass(card);
                            const nameSizeClass = cardNameSizeClass(card.name);
                            const textSizeClass = cardTextSizeClass(description);
                            const frontVisible = !spoilers;
                            const addTitle = atLimit
                                ? `Limit ${limit} reached`
                                : bossConflict
                                  ? 'Only one Boss allowed'
                                  : corruptedConflict
                                    ? 'Only one Corrupted card allowed'
                                    : copies > 0
                                      ? `Add ${card.name} (${copies}/${limit})`
                                      : `Add ${card.name}`;
                            const selectedAlt = selectedAltFor(card);
                            const hasAlts = Boolean(card.alts?.length);
                            const owned = ownedCardIds.has(Number(card.id));
                            const poolArtUrl = selectedAlt ? selectedAlt.url : `${ART_IMAGE_BASE}/${card.id}.webp`;
                            return (
                                <article
                                    key={card.id}
                                    className={styles.poolCard}
                                    data-keyword-scope=""
                                    data-deck-card-id={card.id}
                                >
                                    {loggedIn && ownedLoaded ? (
                                        <button
                                            type="button"
                                            className={`${styles.poolCardOwnedButton}${
                                                owned ? ` ${styles.poolCardOwnedActive}` : ''
                                            }`}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                toggleOwnedCard(card);
                                            }}
                                            disabled={ownedBusyIds.has(Number(card.id))}
                                            aria-pressed={owned}
                                            title={owned ? 'Remove from owned cards' : 'Mark as owned'}
                                        >
                                            {owned ? 'Owned' : 'Own'}
                                        </button>
                                    ) : null}
                                    {hasAlts ? (
                                        <button
                                            type="button"
                                            className={styles.poolCardArtButton}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                openArtMenu(
                                                    card,
                                                    event.currentTarget.closest('[data-deck-card-id]') ||
                                                        event.currentTarget
                                                );
                                            }}
                                            aria-label={`Change art for ${card.name}`}
                                            title="Change art"
                                        >
                                            Art
                                        </button>
                                    ) : null}
                                    <button
                                        type="button"
                                        className={styles.poolCardClick}
                                        onClick={() => addCard(card)}
                                        disabled={!canAdd}
                                        title={addTitle}
                                        aria-label={addTitle}
                                    >
                                        {canAdd ? (
                                            <span className={styles.poolCardPlus} aria-hidden="true">
                                                +
                                            </span>
                                        ) : null}
                                        {copies > 0 ? (
                                            <span key={copies} className={styles.poolCardCount} aria-hidden="true">
                                                {copies}/{limit}
                                            </span>
                                        ) : null}
                                        <div
                                            className={`${cardStyles.card} ${styles.poolCardFlat}${headerClass ? ` ${headerClass}` : ''}`}
                                            style={{ '--card-accent': card.accent || '#b7a47e' }}
                                        >
                                            {frontVisible ? (
                                                <div
                                                    className={`${cardStyles.cardFront} ${
                                                        styles.poolCardFlatFace
                                                    }${selectedAlt?.fullCard ? ` ${cardStyles.cardFullArt}` : ''}`}
                                                    style={
                                                        selectedAlt?.fullCard
                                                            ? { backgroundImage: `url(${assetUrl(selectedAlt.url)})` }
                                                            : undefined
                                                    }
                                                >
                                                    <header className={cardStyles.cardHeader}>
                                                        <h2
                                                            className={`${cardStyles.cardName}${nameSizeClass ? ` ${nameSizeClass}` : ''}`}
                                                            style={
                                                                nameColor && nameColor !== 'inherit'
                                                                    ? { '--game-color': nameColor }
                                                                    : undefined
                                                            }
                                                            title={card.name}
                                                        >
                                                            {card.name}
                                                        </h2>
                                                        <span
                                                            className={cardStyles.cardCost}
                                                            role="img"
                                                            aria-label={costLabel}
                                                        >
                                                            {tokens.map((token, index) => (
                                                                <img
                                                                    key={`${token.file}-${index}`}
                                                                    className={cardStyles.costIcon}
                                                                    src={assetUrl(
                                                                        `${COST_IMAGE_BASE}/${token.file}.png`
                                                                    )}
                                                                    alt={token.label}
                                                                />
                                                            ))}
                                                        </span>
                                                    </header>
                                                    <img
                                                        className={cardStyles.cardArt}
                                                        src={assetUrl(poolArtUrl)}
                                                        alt=""
                                                        width={268}
                                                        height={208}
                                                        loading="lazy"
                                                        decoding="async"
                                                    />
                                                    <div className={cardStyles.cardBody}>
                                                        <p
                                                            className={`${cardStyles.cardText}${
                                                                textSizeClass ? ` ${textSizeClass}` : ''
                                                            }`}
                                                        >
                                                            <CardDescription text={description} />
                                                        </p>
                                                        <footer className={cardStyles.cardFooter}>
                                                            <span
                                                                className={`${cardStyles.footerStat} ${cardStyles.footerPower}`}
                                                            >
                                                                <span className={cardStyles.statLabel}>Power</span>
                                                                <span className={cardStyles.statValue}>
                                                                    {card.power ?? 0}
                                                                </span>
                                                            </span>
                                                            <div className={cardStyles.cardMeta}>
                                                                <span
                                                                    className={cardStyles.cardType}
                                                                    style={
                                                                        typeColor && typeColor !== 'inherit'
                                                                            ? { '--game-color': typeColor }
                                                                            : undefined
                                                                    }
                                                                >
                                                                    {card.tierRaw || `${card.tier} ${card.type}`}
                                                                </span>
                                                                {card.species?.length ? (
                                                                    <span
                                                                        className={cardStyles.species}
                                                                        title={card.species.join(' / ')}
                                                                    >
                                                                        {card.species.join(' / ')}
                                                                    </span>
                                                                ) : null}
                                                            </div>
                                                            <span
                                                                className={`${cardStyles.footerStat} ${cardStyles.footerHealth}`}
                                                            >
                                                                <span className={cardStyles.statLabel}>Health</span>
                                                                <span className={cardStyles.statValue}>
                                                                    {card.health ?? 0}
                                                                </span>
                                                            </span>
                                                        </footer>
                                                    </div>

                                                    <span
                                                        className={`${cardStyles.cardFlatEdge} ${styles.poolCardFlatEdge}`}
                                                        aria-hidden="true"
                                                    />
                                                </div>
                                            ) : (
                                                <div className={`${cardStyles.cardBack} ${styles.poolCardFlatFace}`}>
                                                    <img
                                                        className={cardStyles.cardBackImage}
                                                        src={assetUrl(BACK_IMAGE)}
                                                        alt=""
                                                        width={320}
                                                        height={480}
                                                        draggable={false}
                                                        loading="lazy"
                                                    />
                                                    <span
                                                        className={`${cardStyles.cardFlatEdge} ${styles.poolCardFlatEdge}`}
                                                        aria-hidden="true"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </button>
                                </article>
                            );
                        })}
                        </div>
                        {hasMorePoolCards ? (
                            <div ref={poolLoadMoreRef} className={cardStyles.loadMore}>
                                Loading more cards.
                            </div>
                        ) : null}
                    </>
                )}
            </section>
            {addedNotice ? (
                <div className={styles.poolAddedToast} role="status" aria-live="polite">
                    + {addedNotice.name} added to deck ({addedNotice.copies}/{addedNotice.limit})
                </div>
            ) : null}
            {historyOpen && activeDeckId ? (
                <DeckRevisionHistory
                    deckId={activeDeckId}
                    currentRevision={latestRevision ?? deckRevision}
                    canManage={canManageRevisions}
                    publicHistory={revisionHistoryPublic}
                    onPublicHistoryChange={setRevisionHistoryPublic}
                    hasUnsavedEdits={() => !saved}
                    onClose={() => setHistoryOpen(false)}
                />
            ) : null}
            {artMenu ? (
                <RunestoneArtMenu
                    card={artMenu.card}
                    anchor={artMenu.anchor}
                    selectedAltId={cardArt[artMenu.card.id] || null}
                    onSelect={(altId) => selectCardArt(artMenu.card.id, altId)}
                    onClose={() => setArtMenu(null)}
                />
            ) : null}
            <KeywordTooltipLayer />
            <RedXOverlay show={showRedX} />
        </Page>
    );
}
