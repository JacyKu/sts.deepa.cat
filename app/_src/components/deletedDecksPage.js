'use client';

import React from 'react';
import Link from 'next/link';
import styles from '../styles/Builds.module.css';
import DatabaseSkeleton from './databaseSkeleton';
import { getStsBase } from '../utils/base';
import { formatDateString } from '../utils/dateFormat';
import { Button, ErrorText, Muted, Page, Title } from './ui';

const DAY_MS = 24 * 60 * 60 * 1000;

function daysLeft(restoreUntil) {
    if (!restoreUntil) return null;
    const until = new Date(String(restoreUntil).replace(' ', 'T') + 'Z').getTime();
    if (Number.isNaN(until)) return null;
    return Math.max(0, Math.ceil((until - Date.now()) / DAY_MS));
}

export default function DeletedDecksPage() {
    const base = getStsBase();
    const [authChecked, setAuthChecked] = React.useState(false);
    const [user, setUser] = React.useState(null);
    const [decks, setDecks] = React.useState([]);
    const [loaded, setLoaded] = React.useState(false);
    const [error, setError] = React.useState(false);
    const [busyId, setBusyId] = React.useState(null);
    const [restored, setRestored] = React.useState('');
    const [restoreError, setRestoreError] = React.useState(false);

    React.useEffect(() => {
        let cancelled = false;
        fetch('/api/auth/session', { credentials: 'same-origin' })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                if (cancelled) return;
                setUser(data?.user || null);
            })
            .catch(() => {
                if (!cancelled) setUser(null);
            })
            .finally(() => {
                if (!cancelled) setAuthChecked(true);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    React.useEffect(() => {
        if (!authChecked || !user) return;
        let cancelled = false;
        async function loadDecks() {
            setLoaded(false);
            setError(false);
            try {
                const response = await fetch('/api/v2/decks/deleted', { credentials: 'same-origin' });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const data = await response.json();
                if (!cancelled) setDecks(Array.isArray(data.decks) ? data.decks : []);
            } catch {
                if (!cancelled) setError(true);
            } finally {
                if (!cancelled) setLoaded(true);
            }
        }
        loadDecks();
        return () => {
            cancelled = true;
        };
    }, [authChecked, user]);

    async function restore(deck) {
        if (busyId) return;
        setBusyId(deck.id);
        setRestoreError(false);
        setRestored('');
        try {
            const response = await fetch(`/api/v2/decks/${encodeURIComponent(deck.id)}/restore`, {
                method: 'POST',
                credentials: 'same-origin',
            });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) {
                setRestoreError(true);
                return;
            }
            const name = (data.deck && data.deck.name) || deck.name || 'Unnamed deck';
            setDecks((previous) => previous.filter((item) => item.id !== deck.id));
            setRestored(name);
        } catch {
            setRestoreError(true);
        } finally {
            setBusyId(null);
        }
    }

    return (
        <Page>
            <Title>Recently deleted decks</Title>
            <div className={styles.subNav}>
                <Link className={styles.subNavBtn} href={`${base}/decks`}>
                    My Decks
                </Link>
                <Link className={styles.subNavBtn} href={`${base}/decks/deleted`}>
                    Recently deleted
                </Link>
            </div>

            <Muted className={styles.deletedDescription}>
                Deleted decks are kept for 30 days before they are permanently removed.
            </Muted>
            {restored ? <Muted>Restored {restored}.</Muted> : null}
            {restoreError ? <ErrorText>Could not restore that deck.</ErrorText> : null}

            {!authChecked ? (
                <DatabaseSkeleton />
            ) : !user ? (
                <div className={styles.loginPrompt}>
                    <p>Log in with Discord to see and restore your deleted decks.</p>
                    <Button as="a" href="/api/auth/discord/login?next=/decks/deleted">
                        Log in with Discord
                    </Button>
                </div>
            ) : error ? (
                <ErrorText>Could not load your deleted decks.</ErrorText>
            ) : !loaded ? (
                <DatabaseSkeleton />
            ) : decks.length === 0 ? (
                <Muted>You have no recently deleted decks.</Muted>
            ) : (
                <div className={styles.list}>
                    {decks.map((deck) => {
                        const days = daysLeft(deck.restoreUntil);
                        return (
                            <div className={styles.row} key={deck.id}>
                                <span className={styles.name}>{deck.name || 'Unnamed deck'}</span>
                                <span className={styles.date}>
                                    Deleted{' '}
                                    {formatDateString(deck.deletedAt, {
                                        spaceToT: true,
                                        includeTime: true,
                                        utc: true,
                                    })}
                                </span>
                                <span className={styles.date}>
                                    {days == null ? '' : days <= 0 ? 'No days left' : `${days} days left`}
                                </span>
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={busyId === deck.id}
                                    onClick={() => restore(deck)}
                                >
                                    Restore
                                </Button>
                            </div>
                        );
                    })}
                </div>
            )}

            <p className={styles.deletedBack}>
                <Link className={styles.subNavBtn} href={`${base}/decks`}>
                    Back to My Decks
                </Link>
            </p>
        </Page>
    );
}
