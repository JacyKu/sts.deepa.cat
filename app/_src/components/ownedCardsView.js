'use client';

import React from 'react';
import styles from '../styles/OwnedCards.module.css';
import cardStyles from '../styles/Cards.module.css';
import dbStyles from '../styles/Database.module.css';

const INITIAL_CARD_COUNT = 48;
const CARD_LOAD_STEP = 36;
import sf from '../styles/SearchForm.module.css';
import { Button, ErrorText, Input, LoginPrompt, Muted, Page, Tabs, Title } from './ui';
import { RunestoneAssetVersionProvider } from './runestoneAssetVersion';
import RunestoneCardPreview from './runestoneCardPreview';
import { readStoredCardArt } from '../utils/runestoneArtPreferences';

export default function OwnedCardsView(props) {
    return (
        <RunestoneAssetVersionProvider value={props.assetVersion}>
            <OwnedCardsContent {...props} />
        </RunestoneAssetVersionProvider>
    );
}

function OwnedCardsContent({ cards, error = false, loggedIn = false, ownedCardIds = [] }) {
    const [ownedIds, setOwnedIds] = React.useState(
        () => new Set((ownedCardIds || []).map(Number).filter((id) => Number.isInteger(id) && id > 0))
    );
    const [busyIds, setBusyIds] = React.useState(() => new Set());
    const [selectedArt, setSelectedArt] = React.useState({});
    const [showAll, setShowAll] = React.useState(false);
    const [outgoing, setOutgoing] = React.useState(null);
    const [query, setQuery] = React.useState('');
    const [saveError, setSaveError] = React.useState('');
    const [visibleCount, setVisibleCount] = React.useState(INITIAL_CARD_COUNT);
    const contentRef = React.useRef(null);
    const outgoingRef = React.useRef(null);
    const loadMoreRef = React.useRef(null);

    React.useEffect(() => {
        setSelectedArt(readStoredCardArt());
    }, []);

    function switchView(nextShowAll) {
        if (nextShowAll === showAll) return;
        const motionOff =
            document.documentElement.dataset.motion === 'off' ||
            (typeof window.matchMedia === 'function' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        const content = contentRef.current;
        if (motionOff || !content) {
            setShowAll(nextShowAll);
            setOutgoing(null);
            return;
        }
        setOutgoing({
            id: Date.now(),
            html: content.innerHTML,
            direction: nextShowAll ? 'forward' : 'back',
        });
        setShowAll(nextShowAll);
    }

    React.useLayoutEffect(() => {
        if (!outgoing) return undefined;
        const incoming = contentRef.current;
        const outgoingEl = outgoingRef.current;
        if (!incoming || !outgoingEl) return undefined;
        const width = Math.max(
            incoming.getBoundingClientRect().width || 0,
            outgoingEl.getBoundingClientRect().width || 0
        );
        const distance = Math.max(window.innerWidth || 320, width + 24);
        const incomingX = outgoing.direction === 'back' ? -distance : distance;
        const outgoingX = outgoing.direction === 'back' ? distance : -distance;
        const options = {
            duration: 440,
            easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
            fill: 'both',
        };
        const incomingAnimation = incoming.animate(
            [
                { transform: `translate3d(${incomingX}px, 0, 0)` },
                { transform: 'translate3d(0, 0, 0)' },
            ],
            options
        );
        const outgoingAnimation = outgoingEl.animate(
            [
                { transform: 'translate3d(0, 0, 0)' },
                { transform: `translate3d(${outgoingX}px, 0, 0)` },
            ],
            options
        );
        const timer = window.setTimeout(() => setOutgoing(null), 500);
        return () => {
            window.clearTimeout(timer);
            incomingAnimation.cancel();
            outgoingAnimation.cancel();
        };
    }, [outgoing]);

    async function toggleOwned(card) {
        if (!loggedIn) return;
        const cardId = Number(card.id);
        if (!Number.isInteger(cardId) || cardId <= 0) return;
        const nextOwned = !ownedIds.has(cardId);
        setSaveError('');
        setOwnedIds((previous) => {
            const next = new Set(previous);
            if (nextOwned) next.add(cardId);
            else next.delete(cardId);
            return next;
        });
        setBusyIds((previous) => new Set(previous).add(cardId));
        try {
            const response = await fetch('/api/v2/account/cards', {
                method: 'PUT',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cardId, owned: nextOwned }),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) throw new Error('failed');
            setOwnedIds(new Set((data.ownedCardIds || []).map(Number)));
        } catch {
            setOwnedIds((previous) => {
                const next = new Set(previous);
                if (nextOwned) next.delete(cardId);
                else next.add(cardId);
                return next;
            });
            setSaveError('Could not update your owned cards. Try again.');
        } finally {
            setBusyIds((previous) => {
                const next = new Set(previous);
                next.delete(cardId);
                return next;
            });
        }
    }

    const visible = React.useMemo(() => {
        const needle = query.trim().toLowerCase().replace(/^#/, '');
        const filtered = cards.filter((card) => {
            const owned = ownedIds.has(Number(card.id));
            if (!showAll && !owned) return false;
            if (!needle) return true;
            if (/^\d+$/.test(needle)) return String(card.id) === needle;
            return `${card.id} ${card.name} ${card.description} ${card.type} ${card.tier} ${
                card.rarity || ''
            } ${(card.species || []).join(' ')}`
                .toLowerCase()
                .includes(needle);
        });
        return [...filtered].sort((a, b) => {
            const ownedDiff = Number(ownedIds.has(Number(b.id))) - Number(ownedIds.has(Number(a.id)));
            if (ownedDiff !== 0) return ownedDiff;
            return a.name.localeCompare(b.name);
        });
    }, [cards, ownedIds, query, showAll]);

    React.useEffect(() => {
        setVisibleCount(INITIAL_CARD_COUNT);
    }, [query, showAll]);

    React.useEffect(() => {
        const node = loadMoreRef.current;
        if (!node || visibleCount >= visible.length) return undefined;
        if (typeof IntersectionObserver === 'undefined') {
            setVisibleCount(visible.length);
            return undefined;
        }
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

    return (
        <Page>
            <Title>Owned Cards</Title>

            {!loggedIn ? (
                <LoginPrompt href="/api/auth/discord/login?next=/runestones/owned" action="Log in with Discord">
                    Log in with Discord to build your owned card collection.
                </LoginPrompt>
            ) : (
                <>
                    <Tabs
                        active={showAll ? 'all' : 'owned'}
                        label="Owned cards view"
                        tabs={[
                            {
                                key: 'owned',
                                label: `Owned (${ownedIds.size})`,
                                onClick: () => switchView(false),
                            },
                            {
                                key: 'all',
                                label: 'Add cards',
                                onClick: () => switchView(true),
                            },
                        ]}
                    />
                    <div
                        className={styles.contentWrap}
                        data-page-motion={outgoing ? 'skip' : undefined}
                    >
                        {outgoing ? (
                            <div
                                key={outgoing.id}
                                ref={outgoingRef}
                                className={styles.outgoingContent}
                                data-page-motion="skip"
                                aria-hidden="true"
                                inert={true}
                                dangerouslySetInnerHTML={{ __html: outgoing.html }}
                            />
                        ) : null}
                        <div ref={contentRef} className={styles.content}>
                    <Input
                        variant="search"
                        type="text"
                        className={dbStyles.searchName}
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Name, text, ID, or species"
                        aria-label="Search owned cards"
                    />
                    <div className={sf.filterActions}>
                        <input type="button" className={sf.submitButton} value="Search" onClick={() => {}} />
                        <input
                            type="button"
                            className={sf.warningButton}
                            value="Reset"
                            onClick={() => setQuery('')}
                        />
                    </div>
                    <p className={styles.count}>
                        {showAll
                            ? `${ownedIds.size} of ${cards.length} cards owned`
                            : `${ownedIds.size} owned ${ownedIds.size === 1 ? 'card' : 'cards'}`}
                    </p>
                    {saveError ? <ErrorText className={styles.error}>{saveError}</ErrorText> : null}
                    {error ? (
                        <ErrorText className={styles.error}>
                            Could not load Runestone cards. Try refreshing the page.
                        </ErrorText>
                    ) : visible.length === 0 ? (
                        <Muted center className={styles.empty}>
                            {showAll
                                ? 'No cards match that search.'
                                : 'No owned cards yet. Switch to Add cards to pick some.'}
                        </Muted>
                    ) : (
                        <>
                            <div className={styles.grid}>
                                {displayed.map((card) => {
                                const owned = ownedIds.has(Number(card.id));
                                const altId = selectedArt[card.id];
                                const selectedAlt = altId
                                    ? (card.alts || []).find((alt) => alt.id === altId) || null
                                    : null;
                                return (
                                    <article key={card.id} className={styles.cardItem}>
                                        <div className={styles.cardPreview}>
                                            <RunestoneCardPreview
                                                card={card}
                                                artUrl={selectedAlt ? selectedAlt.url : null}
                                                fullCard={Boolean(selectedAlt?.fullCard)}
                                                noShadow
                                            />
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={owned ? 'primary' : 'default'}
                                            className={styles.cardAction}
                                            onClick={() => toggleOwned(card)}
                                            disabled={busyIds.has(Number(card.id))}
                                            aria-pressed={owned}
                                            aria-label={
                                                owned
                                                    ? `Remove ${card.name} from owned cards`
                                                    : `Add ${card.name} to owned cards`
                                            }
                                        >
                                            {owned ? 'Owned' : 'Add to owned'}
                                        </Button>
                                    </article>
                                );
                            })}
                            </div>
                            {hasMore ? (
                                <div ref={loadMoreRef} className={cardStyles.loadMore}>
                                    Loading more cards.
                                </div>
                            ) : null}
                        </>
                    )}
                        </div>
                    </div>
                </>
            )}
        </Page>
    );
}
