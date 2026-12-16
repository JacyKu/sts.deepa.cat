'use client';

import React from 'react';
import styles from '../styles/DeckBuilder.module.css';
import cardStyles from '../styles/Cards.module.css';
import {
    DECK_MAX,
    DECK_MIN,
    KEYWORD_COLORS,
    KEYWORD_NAMES,
    MANA_COLORS,
    MANA_INFO,
    RUNESTONE_MAX,
    bossCastCount,
    buildSynergies,
    cardCastCheck,
    copyLimit,
    costTokensList,
    distributionString,
    distributionTotal,
    emptyDistribution,
    isCorrupted,
    keywordsOf,
    normalizeDistribution,
    parseCost,
    parseDistributionString,
    recommendedDistribution,
    sortCards,
    turnCastCheck,
    validateDeck,
} from '../utils/runestoneDeck';

const COST_IMAGE_BASE = '/runestone-cards/cost';
const ART_IMAGE_BASE = '/runestone-cards/art';
const BACK_IMAGE = '/runestone-cards/back/card-back.png';
const STORAGE_KEY = 'sts-runestone-deck-v2';
const LEGACY_STORAGE_KEY = 'sts-runestone-deck-v1';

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
    if (card.tier === 'Elite' && card.type === 'Artifact') return cardStyles.headerArtifact;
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
        const color = KEYWORD_LOOKUP.get(word.toLowerCase())
            || KEYWORD_COLORS[KEYWORD_NAMES.find((keyword) => keyword.toLowerCase() === word.toLowerCase())];
        nodes.push(
            <span key={`keyword-${nodes.length}`} className={cardStyles.keyword} style={{ color }}>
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
                src={`${COST_IMAGE_BASE}/${token.file}.png`}
                alt={token.label}
                title={token.label}
            />
        );
    }
    return nodes;
}

function ManaCost({ cost, className = '' }) {
    const tokens = costTokensList(cost);
    if (!tokens.length) return <span className={`${styles.cost} ${className}`}>0</span>;
    return (
        <span className={`${styles.cost} ${className}`} title={tokens.map((token) => token.label).join(', ')}>
            {tokens.map((token, index) => (
                <img
                    key={`${token.file}-${index}`}
                    className={styles.costIcon}
                    src={`${COST_IMAGE_BASE}/${token.file}.png`}
                    alt={token.label}
                />
            ))}
        </span>
    );
}

function ManaCounts({ parsed, compact = false }) {
    const parts = [];
    if (parsed.nihilo) parts.push({ key: 'nihilo', label: 'Nihilo', count: parsed.nihilo, file: 'cost_1' });
    for (const color of MANA_COLORS) {
        if (parsed[color]) {
            parts.push({
                key: color,
                label: MANA_INFO[color].name,
                count: parsed[color],
                file: MANA_INFO[color].file,
            });
        }
    }
    if (parts.length === 0) return <span className={styles.muted}>No mana required</span>;
    return (
        <span className={`${styles.manaCounts}${compact ? ` ${styles.manaCountsCompact}` : ''}`}>
            {parts.map((part) => (
                <span key={part.key} className={styles.manaCount}>
                    <img
                        className={styles.manaCountIcon}
                        src={`${COST_IMAGE_BASE}/${part.file}.png`}
                        alt={part.label}
                    />
                    <span>
                        {part.count} {part.label}
                    </span>
                </span>
            ))}
        </span>
    );
}

function missingLabel(missing) {
    if (!missing?.length) return 'Not castable';
    return missing
        .map((entry) => {
            if (entry.generic) return `+${entry.need} any`;
            return `+${entry.need}${entry.color}`;
        })
        .join(', ');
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

export default function DeckBuilder({ cards, error = false }) {
    const [deck, setDeck] = React.useState({});
    const [deckName, setDeckName] = React.useState('');
    const [standardRules, setStandardRules] = React.useState(true);
    const [saved, setSaved] = React.useState(true);
    const [loaded, setLoaded] = React.useState(false);
    const [excludedIds, setExcludedIds] = React.useState(() => new Set());
    const [turnPlan, setTurnPlan] = React.useState({});
    const [manualDistribution, setManualDistribution] = React.useState(null);
    const [distInput, setDistInput] = React.useState('');
    const [distError, setDistError] = React.useState('');
    const [notice, setNotice] = React.useState('');
    const [importText, setImportText] = React.useState('');
    const [query, setQuery] = React.useState('');
    const [typeFilter, setTypeFilter] = React.useState('all');
    const [tierFilter, setTierFilter] = React.useState('all');
    const [rarityFilter, setRarityFilter] = React.useState('all');
    const [speciesFilter, setSpeciesFilter] = React.useState('all');
    const [keywordFilter, setKeywordFilter] = React.useState('all');
    const [sort, setSort] = React.useState('name');
    const [direction, setDirection] = React.useState('asc');
    const [spoilers, setSpoilers] = React.useState(false);
    const [onlyUsable, setOnlyUsable] = React.useState(true);
    const loadedRef = React.useRef(false);
    const noticeTimer = React.useRef(null);
    const searchRef = React.useRef(null);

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
        setDeck(nextDeck);
        setDeckName(String(payload.name ?? payload.n ?? '').slice(0, 60));
        setStandardRules(payload.standardRules !== false && payload.s !== 0 && payload.s !== false);
        const excluded = Array.isArray(payload.excludedIds)
            ? payload.excludedIds
            : Array.isArray(payload.x)
              ? payload.x
              : [];
        setExcludedIds(new Set(excluded.map(Number).filter((id) => cardById.has(id))));
        const nextTurn = {};
        const rawTurn = payload.turnPlan || payload.t || {};
        for (const [id, count] of Object.entries(rawTurn)) {
            const cardId = Number(id);
            if (nextDeck[cardId]) nextTurn[cardId] = Math.min(Number(count) || 0, nextDeck[cardId]);
        }
        setTurnPlan(nextTurn);
        const rawManual = payload.manualDistribution || payload.m || null;
        if (rawManual && typeof rawManual === 'object') {
            const normalized = normalizeDistribution(rawManual);
            setManualDistribution(normalized);
            setDistInput(distributionString(normalized));
        } else {
            setManualDistribution(null);
        }
        return true;
    }

    React.useEffect(() => {
        let handled = false;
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
        loadedRef.current = true;
        setLoaded(true);
        setSaved(!handled ? true : true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cardById]);

    React.useEffect(() => {
        if (!loadedRef.current) return;
        try {
            window.localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({
                    name: deckName,
                    deck,
                    standardRules,
                    excludedIds: [...excludedIds],
                    turnPlan,
                    manualDistribution,
                })
            );
        } catch {
            // Ignore storage errors.
        }
    }, [deck, deckName, standardRules, excludedIds, turnPlan, manualDistribution]);

    React.useEffect(
        () => () => {
            if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
        },
        []
    );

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
    const recommendation = React.useMemo(
        () => recommendedDistribution(entries, excludedIds, bossEntry?.card || null),
        [entries, excludedIds, bossEntry]
    );
    const activeDistribution = React.useMemo(() => {
        if (manualDistribution) return manualDistribution;
        return recommendation && recommendation.feasible ? recommendation.distribution : emptyDistribution();
    }, [manualDistribution, recommendation]);

    React.useEffect(() => {
        if (manualDistribution) return;
        setDistInput(recommendation?.text || '');
        setDistError('');
    }, [manualDistribution, recommendation]);

    const counts = React.useMemo(() => {
        const result = { normal: 0, elite: 0, artifact: 0, spell: 0, total: 0 };
        for (const { card, copies } of entries) {
            result.total += copies;
            if (card.type === 'Mob') {
                if (card.tier === 'Normal') result.normal += copies;
                else result.elite += copies;
            } else if (card.type === 'Artifact') {
                result.artifact += copies;
            } else if (card.type === 'Spell') {
                result.spell += copies;
            }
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
            if (isCorrupted(card) && entries.some((entry) => entry.card.id !== card.id && isCorrupted(entry.card))) {
                showNotice('Only one Corrupted card is allowed in a deck.');
                return;
            }
        }
        setDeck((previous) => ({ ...previous, [card.id]: Math.min(limit, (previous[card.id] || 0) + 1) }));
        markDirty();
    }

    function adjustCopies(card, delta) {
        const current = deck[card.id] || 0;
        const limit = copyLimit(card);
        const next = Math.max(0, Math.min(limit, current + delta));
        if (next === current) return;
        if (next > 0 && standardRules) {
            if (card.tier === 'Boss' && bossEntry && bossEntry.card.id !== card.id) return;
            if (
                isCorrupted(card) &&
                entries.some((entry) => entry.card.id !== card.id && isCorrupted(entry.card))
            ) {
                return;
            }
        }
        setDeck((previous) => {
            const following = { ...previous };
            if (next <= 0) delete following[card.id];
            else following[card.id] = next;
            return following;
        });
        if (next === 0) {
            setExcludedIds((previous) => {
                const following = new Set(previous);
                following.delete(card.id);
                return following;
            });
        }
        setTurnPlan((previous) => {
            if (!previous[card.id]) return previous;
            const capped = Math.min(previous[card.id], next);
            const following = { ...previous };
            if (capped <= 0) delete following[card.id];
            else following[card.id] = capped;
            return following;
        });
        markDirty();
    }

    function adjustTurn(card, delta) {
        const copies = deck[card.id] || 0;
        if (copies <= 0) return;
        setTurnPlan((previous) => {
            const current = previous[card.id] || 0;
            const next = Math.max(0, Math.min(copies, current + delta));
            const following = { ...previous };
            if (next <= 0) delete following[card.id];
            else following[card.id] = next;
            return following;
        });
        markDirty();
    }

    function clearDeck() {
        if (
            Object.keys(deck).length === 0 &&
            !deckName &&
            excludedIds.size === 0 &&
            !manualDistribution
        ) {
            return;
        }
        if (typeof window !== 'undefined' && !window.confirm('Reset this deck?')) return;
        setDeck({});
        setDeckName('');
        setExcludedIds(new Set());
        setTurnPlan({});
        setManualDistribution(null);
        setDistInput('');
        setDistError('');
        setSaved(false);
    }

    function toggleExcluded(cardId) {
        setExcludedIds((previous) => {
            const next = new Set(previous);
            if (next.has(cardId)) next.delete(cardId);
            else next.add(cardId);
            return next;
        });
        markDirty();
    }

    function updateDistributionValue(value) {
        setDistInput(value);
        const parsed = parseDistributionString(value);
        if (!parsed.valid) {
            setDistError(parsed.error || 'Invalid runestone distribution.');
            return;
        }
        setDistError('');
        setManualDistribution(parsed.distribution);
        markDirty();
    }

    function stepDistribution(key, delta) {
        const base = normalizeDistribution(manualDistribution || activeDistribution);
        if (delta > 0 && distributionTotal(base) >= RUNESTONE_MAX) return;
        const next = normalizeDistribution({ ...base, [key]: (base[key] || 0) + delta });
        if (next[key] < 0) return;
        setManualDistribution(next);
        setDistInput(distributionString(next));
        setDistError('');
        markDirty();
    }

    function useRecommended() {
        setManualDistribution(null);
        setDistInput(recommendation?.text || '');
        setDistError('');
        markDirty();
    }

    const buildShareUrl = () => {
        const token = encodeDeckPayload({
            name: deckName,
            deck,
            standardRules,
            excludedIds: [...excludedIds],
            turnPlan,
            manualDistribution,
        });
        return `${window.location.origin}/cards/deck?d=${token}`;
    };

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

    function copyBuildLink() {
        copyText(buildShareUrl(), 'Build link copied.');
    }

    function copyDiscordLink() {
        const url = buildShareUrl();
        const label = deckName.trim() || 'Runestone Deck';
        copyText(`[${label}](${url})`, 'Discord link copied.');
    }

    function exportInGameCommand() {
        const ids = [];
        for (const { card, copies } of entries) {
            for (let i = 0; i < copies; i += 1) ids.push(card.id);
        }
        copyText(`/runestonebag import [${ids.join(',')}]`, 'In-game command copied.');
    }

    function importDeck() {
        const commandIds = parseDeckCommand(importText);
        if (commandIds) {
            const nextDeck = {};
            let total = 0;
            for (const id of commandIds) {
                const card = cardById.get(id);
                if (!card || total >= DECK_MAX) continue;
                const limit = copyLimit(card);
                const current = nextDeck[card.id] || 0;
                if (limit <= 0 || current >= limit) continue;
                nextDeck[card.id] = current + 1;
                total += 1;
            }
            if (Object.keys(nextDeck).length === 0 && commandIds.length > 0) {
                showNotice('No valid cards found in that command.');
                return;
            }
            if (
                applyStoredPayload({
                    deck: nextDeck,
                    name: deckName,
                    standardRules,
                    excludedIds: [...excludedIds],
                    turnPlan,
                    manualDistribution,
                })
            ) {
                setImportText('');
                setSaved(false);
                showNotice('Deck imported.');
            } else {
                showNotice('Could not read that command.');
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
            setImportText('');
            setSaved(false);
            showNotice('Deck imported.');
        } else {
            showNotice('That deck link is empty or invalid.');
        }
    }

    function saveDeck() {
        try {
            window.localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({
                    name: deckName,
                    deck,
                    standardRules,
                    excludedIds: [...excludedIds],
                    turnPlan,
                    manualDistribution,
                })
            );
            setSaved(true);
        } catch {
            // Ignore storage errors.
        }
    }

    const turnCards = React.useMemo(() => {
        const list = [];
        for (const [id, count] of Object.entries(turnPlan)) {
            const card = cardById.get(Number(id));
            if (!card) continue;
            for (let i = 0; i < count; i += 1) list.push(card);
        }
        return list;
    }, [turnPlan, cardById]);
    const turnCheck = React.useMemo(
        () => turnCastCheck(turnCards, activeDistribution),
        [turnCards, activeDistribution]
    );
    const bossCasts = React.useMemo(
        () => (bossEntry ? bossCastCount(bossEntry.card, activeDistribution) : null),
        [bossEntry, activeDistribution]
    );
    const synergies = React.useMemo(() => buildSynergies(entries, allSpecies), [entries, allSpecies]);

    const poolCards = React.useMemo(() => {
        const needle = query.trim().toLowerCase().replace(/^#/, '');
        const bossColors = bossEntry
            ? new Set(MANA_COLORS.filter((color) => (parseCost(bossEntry.card.cost)[color] || 0) > 0))
            : null;
        const maxElites = Math.floor(Math.max(validation.total, DECK_MIN) / 3);
        const filtered = cards.filter((card) => {
            if (card.tier === 'Token') return false;
            if (typeFilter !== 'all' && card.type !== typeFilter) return false;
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
                    if (isCorrupted(card) && entries.some((entry) => entry.card.id !== card.id && isCorrupted(entry.card))) {
                        return false;
                    }
                    if (
                        card.tier === 'Elite' &&
                        validation.eliteCount >= maxElites &&
                        !entries.some((entry) => entry.card.id === card.id)
                    ) {
                        return false;
                    }
                    if (card.tier === 'Elite' && entries.some((entry) => entry.card.id === card.id)) return false;
                }
            }
            return true;
        });
        return sortCards(filtered, sort, direction);
    }, [
        cards,
        query,
        typeFilter,
        tierFilter,
        rarityFilter,
        speciesFilter,
        keywordFilter,
        sort,
        direction,
        onlyUsable,
        bossEntry,
        standardRules,
        validation,
        entries,
        deck,
    ]);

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

    const bossCost = bossEntry ? parseCost(bossEntry.card.cost) : null;
    const bossColors = bossCost
        ? MANA_COLORS.filter((color) => (bossCost[color] || 0) > 0)
        : [];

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
    const playedSeen = {};

    const standardIssues = standardRules ? validation.issues : [];

    return (
        <main className={styles.page}>
            <div className={styles.titleRow}>
                <input
                    type="text"
                    className={styles.pageTitleInput}
                    value={deckName}
                    onChange={(event) => {
                        setDeckName(event.target.value.slice(0, 60));
                        markDirty();
                    }}
                    placeholder="Deck name"
                    maxLength={60}
                    aria-label="Deck name"
                />
            </div>
            <div className={styles.topBar}>
                <div className={styles.topActions}>
                    <button
                        type="button"
                        className={`${styles.button}${!saved ? ` ${styles.unsavedButton}` : ''}`}
                        onClick={saveDeck}
                        disabled={saved}
                    >
                        {saved ? 'Saved' : 'Save deck'}
                    </button>
                    <button type="button" className={styles.button} onClick={copyBuildLink}>
                        Copy build link
                    </button>
                    <button type="button" className={styles.button} onClick={copyDiscordLink}>
                        Copy link for Discord
                    </button>
                    <button type="button" className={styles.button} onClick={exportInGameCommand}>
                        Export in-game cmd
                    </button>
                </div>
                <div className={styles.importBox}>
                    <input
                        type="text"
                        className={styles.input}
                        value={importText}
                        onChange={(event) => setImportText(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter') importDeck();
                        }}
                        placeholder="/runestonebag import [1,2] or build link"
                        aria-label="Import deck command or build link"
                    />
                    <div className={styles.importActions}>
                        <button type="button" className={`${styles.button} ${styles.resetButton}`} onClick={clearDeck}>
                            Reset
                        </button>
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

            {error ? <p className={styles.error}>Could not load Runestone cards.</p> : null}
            {notice ? (
                <div className={styles.notice} role="status">
                    {notice}
                </div>
            ) : null}

            <div className={styles.identityBar}>
                <div className={styles.elementsLine}>
                    <span className={styles.fieldLabel}>Deck elements:</span>
                    {bossEntry ? (
                        <span className={styles.bossColors}>
                            {bossColors.length === 0 ? (
                                <span className={styles.mutedInline}>Nihilo only</span>
                            ) : (
                                bossColors.map((color) => (
                                    <img
                                        key={color}
                                        className={styles.inlineMana}
                                        src={`${COST_IMAGE_BASE}/${MANA_INFO[color].file}.png`}
                                        alt={MANA_INFO[color].name}
                                        title={MANA_INFO[color].name}
                                    />
                                ))
                            )}
                            <span className={styles.identityNote}>
                                (Uses your Boss&apos;s colours; Nihilo is always usable)
                            </span>
                        </span>
                    ) : (
                        <span className={styles.identityNote}>Select a Boss to see its elements.</span>
                    )}
                </div>
                <div className={styles.averageLine}>
                    <span className={styles.fieldLabel}>Average mana cost:</span>
                    <strong>{averages.average.toFixed(1)}</strong>
                    {averages.byColor.map((entry) => (
                        <span key={entry.key} className={styles.averageItem}>
                            <img
                                className={styles.inlineMana}
                                src={`${COST_IMAGE_BASE}/${entry.file}.png`}
                                alt={entry.label}
                                title={entry.label}
                            />
                            {entry.value.toFixed(1)}
                        </span>
                    ))}
                </div>
            </div>

            {standardIssues.length > 0 ? (
                <div className={styles.errorBanner} role="alert">
                    {standardIssues.join(' ')}
                </div>
            ) : null}

            <div className={styles.deckLayout}>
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

                <div className={styles.deckMain}>
                    {entries.length === 0 ? (
                        <p className={styles.muted}>
                            Your deck is empty. Add cards below or click an empty slot to find a card. Normal cards
                            allow 3 copies; Elite and Boss cards allow 1.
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
                            const playedCount = turnPlan[card.id] || 0;
                            const seen = playedSeen[card.id] || 0;
                            const played = seen < playedCount;
                            playedSeen[card.id] = seen + 1;
                            const excluded = excludedIds.has(card.id);
                            return (
                                <div
                                    key={`slot-${index}-${card.id}`}
                                    className={`${styles.slot} ${styles.slotCard}${
                                        played ? ` ${styles.slotCardPlayed}` : ''
                                    }${excluded ? ` ${styles.slotCardExcluded}` : ''}`}
                                    style={{ '--slot-accent': card.accent || '#b7a47e' }}
                                    onClick={() => adjustTurn(card, played ? -1 : 1)}
                                    title="Click to add or remove from this turn"
                                >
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
                                    <div className={styles.slotHeader}>
                                        <span className={styles.slotName}>{card.name}</span>
                                        <ManaCost cost={card.cost} />
                                    </div>
                                    <img
                                        className={styles.slotArt}
                                        src={`${ART_IMAGE_BASE}/${card.id}.webp`}
                                        alt=""
                                        loading="lazy"
                                        decoding="async"
                                    />
                                    <div className={styles.slotMeta}>
                                        <span>{card.tierRaw || `${card.tier} ${card.type}`}</span>
                                        {card.power !== null && card.health !== null ? (
                                            <span>
                                                {card.power}/{card.health}
                                            </span>
                                        ) : null}
                                    </div>
                                    <div className={styles.slotTooltip}>
                                        <strong>{card.name}</strong>
                                        <ManaCost cost={card.cost} />
                                        <p>
                                            <CardDescription text={card.description} />
                                        </p>
                                        {card.species?.length ? <span>{card.species.join(' • ')}</span> : null}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    <p className={styles.helpText}>
                        Click a card to add it to this turn. Empty slots after 27 cards add rows up to {DECK_MAX} cards.
                    </p>
                </div>
            </div>

            <section className={styles.analysisSection}>
                <h2 className={styles.sectionHeading}>Runestone analysis</h2>
                <div className={styles.analysisGrid}>
                    <div>
                        <h3 className={styles.subHeading}>Runestones</h3>
                        {entries.length === 0 ? (
                            <p className={styles.muted}>Add cards to see recommended runestone colours.</p>
                        ) : recommendation && !recommendation.feasible ? (
                            <div className={styles.warningBox}>
                                <strong>No legal distribution covers every included card.</strong>
                                <ul>
                                    {recommendation.issues.map((issue, index) => (
                                        <li key={index}>{issue}</li>
                                    ))}
                                </ul>
                            </div>
                        ) : recommendation ? (
                            <div className={styles.recommendedBox}>
                                <span className={styles.label}>Recommended distribution</span>
                                <div className={styles.recommendedLine}>
                                    <strong className={styles.distributionText}>{recommendation.text}</strong>
                                    <span className={styles.recommendedNote}>
                                        Covers every included card on its own
                                    </span>
                                </div>
                                <ManaCounts parsed={recommendation.required} compact />
                            </div>
                        ) : null}

                        <div className={styles.distributionEditor}>
                            <div className={styles.distributionEditorHead}>
                                <span className={styles.label}>Manual runestones</span>
                                <button
                                    type="button"
                                    className={styles.smallButton}
                                    onClick={useRecommended}
                                    disabled={!recommendation?.feasible || manualDistribution === null}
                                >
                                    Use recommended
                                </button>
                            </div>
                            <input
                                type="text"
                                className={styles.input}
                                value={distInput}
                                onChange={(event) => updateDistributionValue(event.target.value)}
                                placeholder="e.g. 5FFFDD or NNNNNFFFDD"
                                aria-label="Runestone distribution string"
                            />
                            {distError ? <span className={styles.inputError}>{distError}</span> : null}
                            <div className={styles.distributionCounters}>
                                {[
                                    { key: 'nihilo', label: 'Nihilo', file: 'cost_1' },
                                    ...MANA_COLORS.map((color) => ({
                                        key: color,
                                        label: MANA_INFO[color].name,
                                        file: MANA_INFO[color].file,
                                    })),
                                ].map((item) => {
                                    const values = manualDistribution || activeDistribution;
                                    const count = values[item.key] || 0;
                                    return (
                                        <div key={item.key} className={styles.distCounter}>
                                            <span className={styles.distCounterLabel}>
                                                <img src={`${COST_IMAGE_BASE}/${item.file}.png`} alt="" />
                                                {item.label}
                                            </span>
                                            <div className={styles.distCounterControls}>
                                                <button
                                                    type="button"
                                                    className={styles.stepBtn}
                                                    onClick={() => stepDistribution(item.key, -1)}
                                                    disabled={count <= 0}
                                                    aria-label={`Remove one ${item.label} runestone`}
                                                >
                                                    &minus;
                                                </button>
                                                <span className={styles.stepValue}>{count}</span>
                                                <button
                                                    type="button"
                                                    className={styles.stepBtn}
                                                    onClick={() => stepDistribution(item.key, 1)}
                                                    disabled={distributionTotal(values) >= RUNESTONE_MAX}
                                                    aria-label={`Add one ${item.label} runestone`}
                                                >
                                                    +
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            {distError ? null : (
                                <span className={styles.helpText}>
                                    Runestones reset each Upkeep; a deck selects 10 total. Colours must appear in your
                                    Boss&apos;s cost or be Nihilo.
                                </span>
                            )}
                        </div>
                        {entries.length > 0 ? (
                            <details className={styles.excludeDetails}>
                                <summary>Exclude cards from runestone analysis</summary>
                                <div className={styles.excludeGrid}>
                                    {entries.map(({ card }) => (
                                        <label key={card.id} className={styles.excludeLabel}>
                                            <input
                                                type="checkbox"
                                                checked={excludedIds.has(card.id)}
                                                onChange={() => toggleExcluded(card.id)}
                                            />
                                            {card.name}
                                        </label>
                                    ))}
                                </div>
                            </details>
                        ) : null}
                    </div>

                    <div>
                        <h3 className={styles.subHeading}>This turn</h3>
                        {turnCards.length === 0 ? (
                            <p className={styles.muted}>Click cards in your deck grid to plan a turn.</p>
                        ) : (
                            <>
                                <ul className={styles.turnList}>
                                    {Object.entries(turnPlan).map(([id, count]) => {
                                        const card = cardById.get(Number(id));
                                        if (!card) return null;
                                        return (
                                            <li key={id}>
                                                <span>
                                                    {count}× {card.name}
                                                </span>
                                                <ManaCost cost={card.cost} />
                                            </li>
                                        );
                                    })}
                                </ul>
                                <div className={styles.costSummary}>
                                    <div>
                                        <span className={styles.label}>Combined cost</span>
                                        <ManaCounts parsed={turnCheck.total} />
                                    </div>
                                    <span
                                        className={`${styles.castBadge} ${
                                            turnCheck.possible ? styles.castPossible : styles.castImpossible
                                        }`}
                                    >
                                        {turnCheck.possible
                                            ? 'Castable this turn'
                                            : `Needs ${missingLabel(turnCheck.missing)}`}
                                    </span>
                                </div>
                            </>
                        )}
                    </div>

                    <div>
                        <h3 className={styles.subHeading}>Boss casts</h3>
                        {!bossEntry ? (
                            <p className={styles.muted}>Add a Boss to see how many times it can be cast.</p>
                        ) : (
                            <div className={styles.bossPanel}>
                                <div className={styles.bossLine}>
                                    <strong>{bossEntry.card.name}</strong>
                                    <ManaCost cost={bossEntry.card.cost} />
                                </div>
                                {bossCasts?.count === null ? (
                                    <p className={styles.bossResult}>This Boss costs 0 mana and can be cast freely.</p>
                                ) : bossCasts?.count > 0 ? (
                                    <p className={styles.bossResult}>
                                        Can be cast <strong>{bossCasts.count}</strong> time
                                        {bossCasts.count === 1 ? '' : 's'} with this runestone pool as its cost rises
                                        by +1 Nihilo after each death.
                                    </p>
                                ) : (
                                    <p className={styles.bossResult}>
                                        Cannot be cast with the current runestones (
                                        {missingLabel(cardCastCheck(bossEntry.card, activeDistribution).missing)}).
                                        Each return raises its Nihilo cost by 1.
                                    </p>
                                )}
                                <span className={styles.helpText}>
                                    Boss starts in the Boss Zone, not in the deck. Every return adds +1 Nihilo to its
                                    cost.
                                </span>
                            </div>
                        )}
                    </div>
                </div>

                <div className={styles.synergiesBlock}>
                    <h3 className={styles.subHeading}>Synergies &amp; effects in your deck</h3>
                    {entries.length === 0 ? (
                        <p className={styles.muted}>Add cards to detect effects that mention species or keywords.</p>
                    ) : synergies.length === 0 ? (
                        <p className={styles.muted}>
                            No species or keyword-affecting effects were detected in the current deck.
                        </p>
                    ) : (
                        <div className={styles.synergyGrid}>
                            {synergies.map(({ source, effects }) => (
                                <div key={source.id} className={styles.synergyCard}>
                                    <div className={styles.synergySource}>
                                        <strong>{source.name}</strong>
                                        <ManaCost cost={source.cost} />
                                    </div>
                                    {effects.map((effect, index) => (
                                        <div key={index} className={styles.synergyEffect}>
                                            <div className={styles.synergyEffectHead}>
                                                <span className={styles.synergyKind}>
                                                    {effect.kind === 'species' ? 'Species' : 'Keyword'}:{' '}
                                                    <strong>{effect.label}</strong>
                                                </span>
                                                <span className={styles.synergyLine}>{effect.line}</span>
                                            </div>
                                            <div className={styles.synergyBeneficiaries}>
                                                {effect.beneficiaries.length === 0 ? (
                                                    <span className={styles.noBeneficiaries}>
                                                        No matching cards in your deck
                                                    </span>
                                                ) : (
                                                    effect.beneficiaries.map((card) => (
                                                        <span key={card.id} className={styles.beneficiary}>
                                                            {card.name}
                                                        </span>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </section>

            <section className={styles.poolSection}>
                <div className={styles.poolHeader}>
                    <h2 className={styles.sectionHeading}>Card pool</h2>
                    <span className={styles.poolCount}>{poolCards.length} cards</span>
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
                    <label className={styles.selectField}>
                        <span className={styles.fieldLabel}>Type</span>
                        <select className={styles.select} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                            <option value="all">All types</option>
                            {typeOptions.map((option) => (
                                <option key={option} value={option}>
                                    {option}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={styles.selectField}>
                        <span className={styles.fieldLabel}>Tier</span>
                        <select className={styles.select} value={tierFilter} onChange={(e) => setTierFilter(e.target.value)}>
                            <option value="all">All tiers</option>
                            {tierOptions.map((option) => (
                                <option key={option} value={option}>
                                    {option}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={styles.selectField}>
                        <span className={styles.fieldLabel}>Rarity</span>
                        <select
                            className={styles.select}
                            value={rarityFilter}
                            onChange={(e) => setRarityFilter(e.target.value)}
                        >
                            <option value="all">All rarities</option>
                            {rarityOptions.map((option) => (
                                <option key={option} value={option}>
                                    {option}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={styles.selectField}>
                        <span className={styles.fieldLabel}>Species</span>
                        <select
                            className={styles.select}
                            value={speciesFilter}
                            onChange={(e) => setSpeciesFilter(e.target.value)}
                        >
                            <option value="all">All species</option>
                            {allSpecies.map((option) => (
                                <option key={option} value={option}>
                                    {option}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={styles.selectField}>
                        <span className={styles.fieldLabel}>Keyword</span>
                        <select
                            className={styles.select}
                            value={keywordFilter}
                            onChange={(e) => setKeywordFilter(e.target.value)}
                        >
                            <option value="all">All keywords</option>
                            {allKeywords.map((option) => (
                                <option key={option} value={option}>
                                    {option}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={styles.selectField}>
                        <span className={styles.fieldLabel}>Sort by</span>
                        <select className={styles.select} value={sort} onChange={(e) => setSort(e.target.value)}>
                            <option value="name">Name</option>
                            <option value="cost">Mana cost (low to high)</option>
                            <option value="costDesc">Mana cost (high to low)</option>
                            <option value="manaType">Mana type</option>
                            <option value="species">Species</option>
                            <option value="keyword">Keyword</option>
                            <option value="type">Card type</option>
                            <option value="tier">Tier</option>
                            <option value="rarity">Rarity</option>
                            <option value="power">Power</option>
                            <option value="health">Health</option>
                        </select>
                    </label>
                    <button
                        type="button"
                        className={styles.button}
                        onClick={() => setDirection((value) => (value === 'asc' ? 'desc' : 'asc'))}
                        title="Toggle sort direction"
                    >
                        {direction === 'asc' ? 'Ascending' : 'Descending'}
                    </button>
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
                    <button
                        type="button"
                        className={`${styles.button}${spoilers ? ` ${styles.activeButton}` : ''}`}
                        onClick={() => setSpoilers((value) => !value)}
                        aria-pressed={spoilers}
                    >
                        {spoilers ? 'Unspoiler cards' : 'Spoiler cards'}
                    </button>
                </div>

                {poolCards.length === 0 ? (
                    <p className={styles.muted}>No cards match these filters.</p>
                ) : (
                    <div className={styles.poolGrid}>
                        {poolCards.map((card) => {
                            const copies = deck[card.id] || 0;
                            const limit = copyLimit(card);
                            const atLimit = copies >= limit;
                            const bossConflict = standardRules && card.tier === 'Boss' && bossEntry && bossEntry.card.id !== card.id;
                            const corruptedConflict =
                                standardRules &&
                                isCorrupted(card) &&
                                entries.some((entry) => entry.card.id !== card.id && isCorrupted(entry.card));
                            const canAdd = !atLimit && !bossConflict && !corruptedConflict && counts.total < DECK_MAX;
                            const description = formatCardDescription(card.description);
                            const tokens = costTokensList(card.cost);
                            const costLabel = tokens.map((token) => token.label).join(', ');
                            const nameColor = cardNameColor(card);
                            const typeColor = TYPE_COLORS[card.type] || 'inherit';
                            const headerClass = cardHeaderClass(card);
                            const nameSizeClass = cardNameSizeClass(card.name);
                            const textSizeClass = cardTextSizeClass(description);
                            const frontVisible = !spoilers;
                            return (
                                <article key={card.id} className={styles.poolCard}>
                                    <div
                                        className={`${cardStyles.card}${headerClass ? ` ${headerClass}` : ''}${
                                            frontVisible ? ` ${cardStyles.cardFlipped}` : ''
                                        }`}
                                        style={{ '--card-accent': card.accent || '#b7a47e' }}
                                    >
                                        <div className={cardStyles.cardTilt}>
                                            <div className={cardStyles.cardInner}>
                                                <div className={cardStyles.cardFront}>
                                                    <header className={cardStyles.cardHeader}>
                                                        <h2
                                                            className={`${cardStyles.cardName}${nameSizeClass ? ` ${nameSizeClass}` : ''}`}
                                                            style={{ color: nameColor }}
                                                            title={card.name}
                                                        >
                                                            {card.name}
                                                        </h2>
                                                        <span className={cardStyles.cardCost} role="img" aria-label={costLabel}>
                                                            {tokens.map((token, index) => (
                                                                <img
                                                                    key={`${token.file}-${index}`}
                                                                    className={cardStyles.costIcon}
                                                                    src={`${COST_IMAGE_BASE}/${token.file}.png`}
                                                                    alt={token.label}
                                                                />
                                                            ))}
                                                        </span>
                                                    </header>
                                                    <img
                                                        className={cardStyles.cardArt}
                                                        src={`${ART_IMAGE_BASE}/${card.id}.webp`}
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
                                                            <span className={`${cardStyles.footerStat} ${cardStyles.footerPower}`}>
                                                                <span className={cardStyles.statLabel}>Power</span>
                                                                <span className={cardStyles.statValue}>{card.power ?? 0}</span>
                                                            </span>
                                                            <div className={cardStyles.cardMeta}>
                                                                <span className={cardStyles.cardType} style={{ color: typeColor }}>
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
                                                            <span className={`${cardStyles.footerStat} ${cardStyles.footerHealth}`}>
                                                                <span className={cardStyles.statLabel}>Health</span>
                                                                <span className={cardStyles.statValue}>{card.health ?? 0}</span>
                                                            </span>
                                                        </footer>
                                                    </div>
                                                    <span className={cardStyles.cardGloss} aria-hidden="true" />
                                                    <span className={cardStyles.cardFlatEdge} aria-hidden="true" />
                                                </div>
                                                <div className={cardStyles.cardBack}>
                                                    <img
                                                        className={cardStyles.cardBackImage}
                                                        src={BACK_IMAGE}
                                                        alt=""
                                                        width={320}
                                                        height={480}
                                                        draggable={false}
                                                        loading="lazy"
                                                    />
                                                    <span className={cardStyles.cardGloss} aria-hidden="true" />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        className={styles.addButton}
                                        onClick={() => addCard(card)}
                                        disabled={!canAdd}
                                        title={
                                            atLimit
                                                ? `Limit ${limit} reached`
                                                : bossConflict
                                                  ? 'Only one Boss allowed'
                                                  : corruptedConflict
                                                    ? 'Only one Corrupted card allowed'
                                                    : `Add ${card.name}`
                                        }
                                    >
                                        {copies > 0 ? `Add (${copies}/${limit})` : 'Add'}
                                    </button>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>
        </main>
    );
}
