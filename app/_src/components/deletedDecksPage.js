'use client';

import React from 'react';
import Link from 'next/link';
import styles from '../styles/Builds.module.css';
import DatabaseSkeleton from './databaseSkeleton';
import { getStsBase } from '../utils/base';
import { formatDateString } from '../utils/dateFormat';

const DAY_MS = 24 * 60 * 60 * 1000;

function daysLeft(restoreUntil) {
    if (!restoreUntil) return null;
    const until = new Date(String(restoreUntil).replace(' ', 'T') + 'Z');
    if (Number.isNaN(until.getTime())) return null;
    return Math.max(0, Math.ceil((until.getTime() - Date.now()) / DAY_MS));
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
        fetch('/api/auth/session')
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                setUser(data && data.user ? data.user : null);
                setAuthChecked(true);
            })
            .catch(() => setAuthChecked(true));
    }, []);

    React.useEffect(() => {
        if (!authChecked || !user) return;
        setLoaded(false);
        setError(false);
        fetch('/api/v2/decks/deleted', { credentials: 'same-origin' })
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => setDecks(Array.isArray(data.decks) ? data.decks : []))
            .catch(() => setError(true))
            .finally(() => setLoaded(true));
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
        <main className={styles.page}>
            <h1 className={styles.title}>Recently deleted decks</h1>
            <div className={styles.subNav}>
                <Link className={styles.subNavBtn} href={`${base}/decks`}>
                    My Decks
                </Link>
                <Link className={styles.subNavBtn} href={`${base}/decks/deleted`}>
                    Recently deleted
                </Link>
            </div>
            <p className={`${styles.muted} ${styles.deletedDescription}`}>
                Deleted decks are kept for 30 days before they are permanently removed.
            </p>

            {restored ? <p className={styles.muted}>Restored {restored}.</p> : null}
            {restoreError ? <p className={styles.error}>Could not restore that deck.</p> : null}

            {!authChecked ? (
                <DatabaseSkeleton />
            ) : !user ? (
                <div className={styles.loginPrompt}>
                    <p>Log in with Discord to see and restore your deleted decks.</p>
                    <a className={styles.loginBtn} href="/api/auth/discord/login?next=/decks/deleted">
                        Log in with Discord
                    </a>
                </div>
            ) : error ? (
                <p className={styles.error}>Could not load your deleted decks.</p>
            ) : !loaded ? (
                <DatabaseSkeleton />
            ) : decks.length === 0 ? (
                <p className={styles.muted}>You have no recently deleted decks.</p>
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
                                <button
                                    type="button"
                                    className={styles.rowBtn}
                                    disabled={busyId === deck.id}
                                    onClick={() => restore(deck)}
                                >
                                    Restore
                                </button>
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
        </main>
    );
}
