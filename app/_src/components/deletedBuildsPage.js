'use client';

import React from 'react';
import TranslatableText from './translatableText';
import styles from '../styles/Builds.module.css';
import DatabaseSkeleton from './databaseSkeleton';
import { MyPagesTabs } from './databaseTabs';
import { getStsBase } from '../utils/base';
import { useTranslation } from './useTranslation';
import { formatDateString } from '../utils/dateFormat';

const DAY_MS = 24 * 60 * 60 * 1000;

// Days left before the build is purged. restoreUntil is a SQLite UTC
// timestamp ("YYYY-MM-DD HH:MM:SS"), so re-add the Z before parsing.
function daysLeft(restoreUntil) {
    if (!restoreUntil) return null;
    const until = new Date(String(restoreUntil).replace(' ', 'T') + 'Z');
    if (Number.isNaN(until.getTime())) return null;
    return Math.max(0, Math.ceil((until.getTime() - Date.now()) / DAY_MS));
}

export default function DeletedBuildsPage() {
    const t = useTranslation();
    const base = getStsBase();
    const [authChecked, setAuthChecked] = React.useState(false);
    const [user, setUser] = React.useState(null);
    const [builds, setBuilds] = React.useState([]);
    const [loaded, setLoaded] = React.useState(false);
    const [error, setError] = React.useState(false);
    const [restoreError, setRestoreError] = React.useState(false);
    const [restored, setRestored] = React.useState(null);
    const [busyId, setBusyId] = React.useState(null);

    React.useEffect(() => {
        fetch('/api/auth/session')
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
                setUser(d && d.user ? d.user : null);
                setAuthChecked(true);
            })
            .catch(() => setAuthChecked(true));
    }, []);

    React.useEffect(() => {
        if (!authChecked || !user) return;
        setLoaded(false);
        setError(false);
        fetch('/api/v2/builds/deleted')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => setBuilds(Array.isArray(d.builds) ? d.builds : []))
            .catch(() => setError(true))
            .finally(() => setLoaded(true));
    }, [authChecked, user]);

    function restore(build) {
        if (busyId) return;
        setBusyId(build.id);
        setRestoreError(false);
        setRestored(null);
        fetch(`/api/v2/builds/${build.id}/restore`, { method: 'POST' })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => {
                const name = (d && d.build && d.build.name) || build.name || t('builds.unnamed');
                setBuilds((prev) => prev.filter((b) => b.id !== build.id));
                setRestored(name);
            })
            .catch(() => setRestoreError(true))
            .finally(() => setBusyId(null));
    }

    return (
        <main className={styles.page}>
            <h1 className={styles.title}>
                <TranslatableText identifier="builds.deletedTitle" />
            </h1>
            <div className={styles.subNav}>
                <MyPagesTabs
                    active="deleted"
                    className={styles.subNavTabs}
                    extraTabs={[
                        {
                            key: 'deleted',
                            label: t('builds.deletedLink'),
                            href: `${base}/builds/deleted`,
                        },
                    ]}
                />
            </div>
            <p className={`${styles.muted} ${styles.deletedDescription}`}>
                <TranslatableText identifier="builds.deletedDescription" />
            </p>

            {restored != null && (
                <p className={styles.muted}>{t('builds.deletedRestored').replace('{name}', restored)}</p>
            )}
            {restoreError && (
                <p className={styles.error}>
                    <TranslatableText identifier="builds.deletedRestoreError" />
                </p>
            )}

            {!authChecked ? (
                <DatabaseSkeleton />
            ) : !user ? (
                <div className={styles.loginPrompt}>
                    <p>
                        <TranslatableText identifier="builds.deletedLogin" />
                    </p>
                    <a className={styles.loginBtn} href="/api/auth/discord/login?next=/builds/deleted">
                        <TranslatableText identifier="auth.loginWithDiscord" />
                    </a>
                </div>
            ) : error ? (
                <p className={styles.error}>
                    <TranslatableText identifier="builds.deletedLoadError" />
                </p>
            ) : !loaded ? (
                <DatabaseSkeleton />
            ) : builds.length === 0 ? (
                <p className={styles.muted}>
                    <TranslatableText identifier="builds.deletedEmpty" />
                </p>
            ) : (
                <div className={styles.list}>
                    {builds.map((build) => {
                        const days = daysLeft(build.restoreUntil);
                        const meta = [build.class, build.spec, build.region].filter(Boolean).join(' · ');
                        return (
                            <div className={styles.row} key={build.id}>
                                <span className={styles.name}>{build.name || t('builds.unnamed')}</span>
                                {meta && <span className={styles.date}>{meta}</span>}
                                <span className={styles.date}>
                                    {t('builds.deletedOn')}{' '}
                                    {formatDateString(build.deletedAt, {
                                        spaceToT: true,
                                        includeTime: true,
                                        utc: true,
                                    })}
                                </span>
                                <span className={styles.date}>
                                    {days == null
                                        ? ''
                                        : days <= 0
                                          ? t('builds.deletedNoDays')
                                          : t('builds.deletedDaysLeft').replace('{days}', String(days))}
                                </span>
                                <button
                                    type="button"
                                    className={styles.rowBtn}
                                    disabled={busyId === build.id}
                                    onClick={() => restore(build)}
                                >
                                    <TranslatableText identifier="builds.deletedRestore" />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}

            <p className={styles.deletedBack}>
                <a className={styles.subNavBtn} href={`${base}/builds`}>
                    <TranslatableText identifier="builds.backToBuilds" />
                </a>
            </p>
        </main>
    );
}
