'use client';

// Public Deck Database: every account's published Runestone decks in one
// browseable grid. The shell mirrors the public builds / custom items
// databases (tabs, sort control, filter rows, search/reset, infinite scroll).
// Each deck card previews a few cards and links to its /d/<id> permalink.
import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Select from 'react-select';
import DatabaseTabs from './databaseTabs';
import DatabaseSkeleton from './databaseSkeleton';
import InfiniteScroll from './infiniteScroll';
import { FilterRow, selectTheme, selectStyles } from './builds/filterRow';
import { Button, ErrorText, Input, Muted, Page, Title } from './ui';
import FloatingLabel from './items/floatingLabel';
import SpookyArt from './spookyArt';
import { useTranslation } from './useTranslation';
import { RunestoneAssetVersionProvider, useRunestoneAssetUrl } from './runestoneAssetVersion';
import { getStsBase } from '../utils/base';
import { formatDateString } from '../utils/dateFormat';
import sf from '../styles/SearchForm.module.css';
import dbStyles from '../styles/Database.module.css';
import itemsStyles from '../styles/Items.module.css';
import styles from '../styles/PublicDecks.module.css';

const chipTooltipStyle = { display: 'inline-flex', alignItems: 'center', gap: 5 };

const SORT_OPTIONS = [
    { value: 'updated', labelKey: 'database.sort.updated' },
    { value: 'new', labelKey: 'database.sort.new' },
    { value: 'name', labelKey: 'database.sort.name' },
];

const TIER_ORDER = { Boss: 0, Elite: 1, Normal: 2, Token: 3 };
const PREVIEW_LIMIT = 6;

function isBossCard(card) {
    const tier = String(card?.tier || '').trim().toLowerCase();
    const tierRaw = String(card?.tierRaw || '').trim().toLowerCase();
    return tier === 'boss' || tier.startsWith('boss ') || tierRaw.startsWith('boss ');
}

export default function DecksDatabase(props) {
    return (
        <RunestoneAssetVersionProvider value={props.assetVersion}>
            <DecksDatabaseContent {...props} />
        </RunestoneAssetVersionProvider>
    );
}

function DeckPreviewCard({ card, copies, artUrl }) {
    const assetUrl = useRunestoneAssetUrl();
    return (
        <div
            className={styles.previewCard}
            title={copies > 1 ? `${card.name} x${copies}` : card.name}
        >
            <img
                src={assetUrl(artUrl)}
                alt=""
                loading="lazy"
                decoding="async"
            />
            <span className={styles.previewName}>{card.name}</span>
            {copies > 1 ? <span className={styles.previewCopies}>x{copies}</span> : null}
        </div>
    );
}

export function DeckCard({ deck, cardsById, base, t, children = null }) {
    const router = useRouter();
    const assetUrl = useRunestoneAssetUrl();
    const [copiedLink, setCopiedLink] = React.useState(false);
    const [expanded, setExpanded] = React.useState(false);
    const [sideOpen, setSideOpen] = React.useState(false);
    const [side, setSide] = React.useState('right');
    const [isTouch, setIsTouch] = React.useState(false);
    const copiedLinkTimer = React.useRef(null);
    const hoverTimer = React.useRef(null);
    const cardRef = React.useRef(null);

    React.useEffect(() => {
        setIsTouch(
            typeof window !== 'undefined' &&
                Boolean(window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches)
        );
    }, []);

    React.useEffect(
        () => () => {
            if (copiedLinkTimer.current) window.clearTimeout(copiedLinkTimer.current);
            if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
        },
        []
    );

    // Match the build cards: the extra panel animates open on the frame after
    // it mounts so its width/opacity transition runs instead of snapping.
    React.useEffect(() => {
        if (!expanded) return undefined;
        const id = requestAnimationFrame(() => setSideOpen(true));
        return () => {
            cancelAnimationFrame(id);
            setSideOpen(false);
        };
    }, [expanded]);

    const entries = React.useMemo(() => {
        const raw = deck.state?.deck || {};
        const list = [];
        for (const [id, copies] of Object.entries(raw)) {
            const card = cardsById.get(Number(id));
            const count = Number(copies) || 0;
            if (card && count > 0) list.push({ card, copies: count });
        }
        list.sort((a, b) => {
            const bossDiff = Number(isBossCard(b.card)) - Number(isBossCard(a.card));
            if (bossDiff !== 0) return bossDiff;
            const tierDiff = (TIER_ORDER[a.card.tier] ?? 9) - (TIER_ORDER[b.card.tier] ?? 9);
            if (tierDiff !== 0) return tierDiff;
            return a.card.name.localeCompare(b.card.name);
        });
        return list;
    }, [deck.state, cardsById]);

    const preview = entries.slice(0, PREVIEW_LIMIT);
    const title = deck.name || t('decks.database.unnamed');
    const cardArt = deck.state?.cardArt || {};

    function artUrlFor(card) {
        const altId = cardArt[card.id];
        const alt = altId ? (card.alts || []).find((option) => option.id === altId) : null;
        return alt ? alt.url : `/runestone-cards/art/${card.id}.webp`;
    }

    function copyDeckLink(event) {
        event.preventDefault();
        event.stopPropagation();
        const url = `${window.location.origin}${base}${deck.url}`;
        if (!navigator.clipboard?.writeText) {
            window.alert(t('builder.errors.clipboardCopyFailed'));
            return;
        }
        navigator.clipboard.writeText(url).then(
            () => {
                setCopiedLink(true);
                if (copiedLinkTimer.current) window.clearTimeout(copiedLinkTimer.current);
                copiedLinkTimer.current = window.setTimeout(() => setCopiedLink(false), 1600);
            },
            () => {}
        );
    }

    function onCardEnter() {
        if (isTouch || entries.length === 0) return;
        if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
        hoverTimer.current = window.setTimeout(() => {
            const rect = cardRef.current?.getBoundingClientRect();
            setSide(rect && rect.right + 360 > window.innerWidth - 8 ? 'left' : 'right');
            setExpanded(true);
        }, 400);
    }

    function onCardLeave() {
        if (isTouch) return;
        if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
        hoverTimer.current = null;
        setExpanded(false);
    }

    function stopNavigation(event) {
        event.preventDefault();
        event.stopPropagation();
    }

    function onCardClick(event) {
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
        if (!isTouch || expanded || entries.length === 0) {
            event.preventDefault();
            router.push(`${base}${deck.url}`);
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        setExpanded(true);
    }

    function renderDeckList() {
        return entries.map(({ card, copies }) => (
            <div key={card.id} className={styles.deckListRow} title={card.name}>
                <img
                    className={styles.deckListArt}
                    src={assetUrl(artUrlFor(card))}
                    alt=""
                    loading="lazy"
                    decoding="async"
                />
                <span className={styles.deckListName}>{card.name}</span>
                <span className={styles.deckListMeta}>{card.tierRaw || `${card.tier} ${card.type}`}</span>
                <span className={styles.deckListCopies}>x{copies}</span>
            </div>
        ));
    }
    const authorContent = deck.authorName ? (
        <>
            {deck.authorAvatar ? (
                <img
                    className={dbStyles.avatar}
                    src={deck.authorAvatar}
                    alt=""
                    width={24}
                    height={24}
                    loading="lazy"
                    decoding="async"
                />
            ) : null}
            {deck.authorName}
        </>
    ) : (
        t('database.anonymous')
    );

    return (
        <article
            ref={cardRef}
            role="link"
            tabIndex={0}
            data-route-href={`${base}${deck.url}`}
            className={`${dbStyles.card} ${styles.deckCard}${expanded ? ` ${dbStyles.cardExpanded}` : ''}`}
            onMouseEnter={onCardEnter}
            onMouseLeave={onCardLeave}
            onClick={onCardClick}
            onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    router.push(`${base}${deck.url}`);
                }
            }}
        >
            <div className={dbStyles.cardTop}>
                <div className={dbStyles.cardTitle} title={title}>
                    {title}
                </div>
                <span className={dbStyles.cardTopBtns}>
                    <button
                        type="button"
                        className={`${dbStyles.copyLinkBtn}${copiedLink ? ` ${dbStyles.copyLinkBtnDone}` : ''}`}
                        onClick={copyDeckLink}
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
                </span>
            </div>

            {preview.length > 0 ? (
                <div className={styles.preview}>
                    {preview.map(({ card, copies }) => (
                        <DeckPreviewCard
                            key={card.id}
                            card={card}
                            copies={copies}
                            artUrl={artUrlFor(card)}
                        />
                    ))}
                </div>
            ) : (
                <p className={styles.previewEmpty}>{t('decks.database.noPreview')}</p>
            )}

            <div className={dbStyles.cardTags}>
                <span className={dbStyles.tag}>
                    {t('decks.database.cardCount').replace('{count}', String(deck.cardCount))}
                </span>
                <span className={dbStyles.tag}>
                    {deck.state?.standardRules === false
                        ? t('decks.database.customRules')
                        : t('decks.database.standardRules')}
                </span>
                {entries.length > PREVIEW_LIMIT ? (
                    <span className={dbStyles.tag}>
                        {t('decks.database.moreCards').replace(
                            '{count}',
                            String(deck.cardCount - preview.reduce((sum, item) => sum + item.copies, 0))
                        )}
                    </span>
                ) : null}
            </div>

            {isTouch && expanded ? (
                <div className={styles.deckList} onClick={stopNavigation}>
                    {renderDeckList()}
                </div>
            ) : null}

            <div className={dbStyles.cardBottom}>
                {deck.authorName && deck.authorProfile ? (
                    <Link
                        href={`${base}/u/${encodeURIComponent(deck.authorProfile)}`}
                        className={`${dbStyles.author} ${dbStyles.authorLink}`}
                        title={deck.authorName}
                        onClick={(event) => event.stopPropagation()}
                    >
                        {authorContent}
                    </Link>
                ) : (
                    <span className={dbStyles.author}>{authorContent}</span>
                )}
                <span className={dbStyles.date}>
                    {formatDateString(deck.updatedAt || deck.createdAt)}
                </span>
            </div>

            {children}

            {!isTouch && expanded ? (
                <div
                    className={`${dbStyles.cardSide} ${
                        side === 'left' ? dbStyles.cardSideLeft : dbStyles.cardSideRight
                    }${sideOpen ? ` ${dbStyles.cardSideOpen}` : ''}`}
                    onClick={stopNavigation}
                >
                    <div className={`${styles.deckList} ${styles.sideDeckList}`}>{renderDeckList()}</div>
                </div>
            ) : null}
        </article>
    );
}

function DecksDatabaseContent({ cards = [] }) {
    const t = useTranslation();
    const base = getStsBase();
    const [rows, setRows] = React.useState([{ key: 0, category: null, value: null }]);
    const [searchName, setSearchName] = React.useState('');
    const [sort, setSort] = React.useState('updated');

    const [decks, setDecks] = React.useState([]);
    const [page, setPage] = React.useState(1);
    const [hasMore, setHasMore] = React.useState(true);
    const [loading, setLoading] = React.useState(true);
    const [error, setError] = React.useState(false);

    const cardsById = React.useMemo(
        () => new Map(cards.map((card) => [Number(card.id), card])),
        [cards]
    );

    const rowsRef = React.useRef(rows);
    rowsRef.current = rows;
    const nameRef = React.useRef(searchName);
    nameRef.current = searchName;
    const sortRef = React.useRef(sort);
    sortRef.current = sort;
    const pageRef = React.useRef(page);
    pageRef.current = page;
    const loadingRef = React.useRef(false);
    const loadSeq = React.useRef(0);

    const categories = React.useMemo(
        () => [{ name: 'author', labelKey: 'database.filters.author', type: 'text' }],
        []
    );
    const sortOptions = React.useMemo(
        () => SORT_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) })),
        [t]
    );

    React.useEffect(() => {
        const timer = setTimeout(() => {
            setPage(1);
            loadPage(1, true);
        }, 400);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rows, searchName, sort]);

    function loadPage(nextPage, replace) {
        if (loadingRef.current && !replace) return;
        loadingRef.current = true;
        setLoading(true);
        const seq = ++loadSeq.current;
        const params = new URLSearchParams({
            page: String(nextPage),
            limit: '24',
            sort: sortRef.current,
        });
        if (nameRef.current.trim()) params.set('q', nameRef.current.trim());
        const seen = new Set();
        for (const r of rowsRef.current) {
            if (!r.category || !r.value || seen.has(r.category)) continue;
            seen.add(r.category);
            params.set(r.category, r.value);
        }

        fetch(`/api/v2/decks/public?${params.toString()}`)
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => {
                if (seq !== loadSeq.current) return;
                setDecks((prev) => (replace ? d.decks : [...prev, ...d.decks]));
                setHasMore(d.hasMore);
                setPage(nextPage);
                setError(false);
            })
            .catch(() => {
                if (seq === loadSeq.current) setError(true);
            })
            .finally(() => {
                if (seq === loadSeq.current) {
                    loadingRef.current = false;
                    setLoading(false);
                }
            });
    }

    function addFilterRow() {
        setRows((prev) => [...prev, { key: Date.now(), category: null, value: null }]);
    }

    function changeCategory(key, category) {
        setRows((prev) =>
            prev.map((r) => (r.key === key ? { ...r, category, value: null } : r))
        );
    }

    function changeValue(key, value) {
        setRows((prev) => prev.map((r) => (r.key === key ? { ...r, value: value || null } : r)));
    }

    function deleteRow(key) {
        setRows((prev) => prev.filter((r) => r.key !== key));
    }

    function searchNow() {
        setPage(1);
        loadPage(1, true);
    }

    function resetFilters() {
        setRows([{ key: Date.now(), category: null, value: null }]);
        setSearchName('');
        setSort('updated');
        setPage(1);
    }

    return (
        <Page as="div">
            <Title>{t('decks.database.title')}</Title>
            <DatabaseTabs active="decks" />

            <div className={dbStyles.sortControl}>
                <FloatingLabel label={t('database.filters.sort')}>
                    <Select
                        classNamePrefix="sts-select"
                        instanceId="deck-db-sort"
                        options={sortOptions}
                        value={sortOptions.find((o) => o.value === sort) || null}
                        onChange={(opt) => setSort(opt ? opt.value : 'updated')}
                        isSearchable={false}
                        menuPosition="absolute"
                        menuPlacement="auto"
                        theme={selectTheme}
                        styles={selectStyles}
                    />
                </FloatingLabel>
            </div>

            {rows.length > 0 && (
                <div className={dbStyles.rows}>
                    {rows.map((row) => (
                        <div className={dbStyles.rowWrap} key={row.key}>
                            <FilterRow
                                categories={categories}
                                row={row}
                                onChangeCategory={changeCategory}
                                onChangeSlot={() => {}}
                                onChangeValue={changeValue}
                                onDelete={deleteRow}
                                t={t}
                                itemGroups={{}}
                                slotOptions={[]}
                            />
                        </div>
                    ))}
                </div>
            )}

            <div className={dbStyles.toolbar}>
                <Button
                    className={dbStyles.addBtn}
                    aria-label={t('database.addFilter')}
                    onClick={addFilterRow}
                >
                    {t('database.addFilter')}
                </Button>
            </div>

            <Input
                variant="search"
                className={dbStyles.searchName}
                value={searchName}
                onChange={(e) => setSearchName(e.target.value)}
                placeholder={t('decks.database.search')}
                aria-label={t('decks.database.search')}
            />

            <div className={sf.filterActions}>
                <input
                    type="button"
                    className={sf.submitButton}
                    value={t('common.search')}
                    onClick={searchNow}
                />
                <input
                    type="button"
                    className={sf.warningButton}
                    value={t('common.reset')}
                    onClick={resetFilters}
                />
            </div>

            {error ? (
                <ErrorText center>{t('decks.database.loadError')}</ErrorText>
            ) : decks.length === 0 && loading ? (
                <DatabaseSkeleton />
            ) : decks.length === 0 ? (
                <Muted center>
                    <SpookyArt
                        name="spooky_assets_0011"
                        width={128}
                        style={{ display: 'block', margin: '0 auto 10px' }}
                    />
                    {t('decks.database.empty')}
                </Muted>
            ) : (
                <InfiniteScroll
                    className={dbStyles.grid}
                    hasMore={hasMore}
                    next={() => loadPage(pageRef.current + 1, false)}
                >
                    {decks.map((deck) => (
                        <DeckCard
                            key={deck.id}
                            deck={deck}
                            cardsById={cardsById}
                            base={base}
                            t={t}
                        />
                    ))}
                </InfiniteScroll>
            )}
        </Page>
    );
}
