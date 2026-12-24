'use client';

import React from 'react';
import styles from '../styles/BuildRevisionHistory.module.css';
import { formatDateString } from '../utils/dateFormat';
import { useTranslation } from './useTranslation';

function formatDate(iso) {
    return formatDateString(iso, { spaceToT: true, includeTime: true });
}

export default function DeckRevisionHistory({
    deckId,
    currentRevision,
    canManage = false,
    publicHistory = false,
    onPublicHistoryChange,
    hasUnsavedEdits,
    onClose,
}) {
    const t = useTranslation();
    const [revisions, setRevisions] = React.useState([]);
    const [current, setCurrent] = React.useState(() => Number(currentRevision) || 1);
    const [loading, setLoading] = React.useState(true);
    const [loadError, setLoadError] = React.useState(false);
    const [reloadKey, setReloadKey] = React.useState(0);
    const [confirmRevision, setConfirmRevision] = React.useState(null);
    const [restoring, setRestoring] = React.useState(null);
    const [restoreError, setRestoreError] = React.useState(null);
    const [manageable, setManageable] = React.useState(Boolean(canManage));
    const [isPublicHistory, setIsPublicHistory] = React.useState(Boolean(publicHistory));
    const [visibilitySaving, setVisibilitySaving] = React.useState(false);
    const [visibilityError, setVisibilityError] = React.useState(false);

    React.useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onKey = (event) => {
            if (event.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKey);
        };
    }, [onClose]);

    React.useEffect(() => {
        let active = true;
        setLoading(true);
        setLoadError(false);
        fetch(`/api/v2/decks/${encodeURIComponent(deckId)}/revisions`, { cache: 'no-store' })
            .then((response) => {
                if (!response.ok) throw new Error('load failed');
                return response.json();
            })
            .then((data) => {
                if (!active) return;
                setRevisions(Array.isArray(data.revisions) ? data.revisions : []);
                setCurrent(Number(data.currentRevision) || Number(currentRevision) || 1);
                if (typeof data.publicHistory === 'boolean') {
                    setIsPublicHistory(data.publicHistory);
                    if (typeof onPublicHistoryChange === 'function') {
                        onPublicHistoryChange(data.publicHistory);
                    }
                }
                if (typeof data.canManage === 'boolean') setManageable(data.canManage);
                setLoading(false);
            })
            .catch(() => {
                if (!active) return;
                setLoadError(true);
                setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [deckId, reloadKey, currentRevision]);

    function requestRestore(revision) {
        if (restoring) return;
        if (confirmRevision !== revision) {
            setConfirmRevision(revision);
            setRestoreError(null);
            return;
        }
        setRestoring(revision);
        setRestoreError(null);
        fetch(`/api/v2/decks/${encodeURIComponent(deckId)}/revisions/${revision}/restore`, {
            method: 'POST',
            credentials: 'same-origin',
        })
            .then(async (response) => {
                const data = await response.json().catch(() => null);
                if (!response.ok || !data) {
                    const error = new Error('restore failed');
                    error.code = data && data.error;
                    throw error;
                }
                return data;
            })
            .then((data) => {
                if (data.url) window.location.assign(data.url);
                else window.location.reload();
            })
            .catch((error) => {
                setRestoring(null);
                setRestoreError(error && error.code === 'profanity' ? 'profanity' : 'restore');
            });
    }

    function togglePublicHistory(next) {
        if (visibilitySaving) return;
        const previous = isPublicHistory;
        setIsPublicHistory(next);
        setVisibilitySaving(true);
        setVisibilityError(false);
        fetch(`/api/v2/decks/${encodeURIComponent(deckId)}/revisions`, {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ public: next }),
        })
            .then(async (response) => {
                const data = await response.json().catch(() => null);
                if (!response.ok || !data) throw new Error('visibility failed');
                return data;
            })
            .then((data) => {
                const value = Boolean(data.publicHistory);
                setIsPublicHistory(value);
                if (typeof onPublicHistoryChange === 'function') onPublicHistoryChange(value);
                setVisibilitySaving(false);
            })
            .catch(() => {
                setIsPublicHistory(previous);
                setVisibilitySaving(false);
                setVisibilityError(true);
            });
    }

    const dirty = typeof hasUnsavedEdits === 'function' ? hasUnsavedEdits() : false;
    const viewBasePath = `/d/${encodeURIComponent(deckId)}`;

    return (
        <div className={styles.backdrop} onClick={onClose}>
            <div
                className={styles.dialog}
                role="dialog"
                aria-modal="true"
                aria-label={t('decks.revisions.title')}
                onClick={(event) => event.stopPropagation()}
            >
                <div className={styles.head}>
                    <div>
                        <h2 className={styles.title}>{t('decks.revisions.title')}</h2>
                        <p className={styles.description}>{t('decks.revisions.description')}</p>
                    </div>
                    <button
                        type="button"
                        className={styles.close}
                        onClick={onClose}
                        aria-label={t('common.close')}
                    >
                        {'\u00d7'}
                    </button>
                </div>

                {manageable && (
                    <label className={styles.visibilityRow}>
                        <input
                            type="checkbox"
                            checked={isPublicHistory}
                            disabled={visibilitySaving}
                            onChange={(event) => togglePublicHistory(event.target.checked)}
                        />
                        <span className={styles.visibilityText}>
                            <span className={styles.visibilityLabel}>{t('decks.revisions.publicLabel')}</span>
                            <span className={styles.visibilityHint}>{t('decks.revisions.publicHint')}</span>
                            {visibilitySaving && (
                                <span className={styles.visibilityStatus}>
                                    {t('decks.revisions.publicSaving')}
                                </span>
                            )}
                            {visibilityError && (
                                <span className={styles.visibilityError}>
                                    {t('decks.revisions.publicError')}
                                </span>
                            )}
                        </span>
                    </label>
                )}
                {dirty && <p className={styles.warning}>{t('decks.revisions.unsavedWarning')}</p>}
                {restoreError && (
                    <p className={styles.error} role="alert">
                        {t(
                            restoreError === 'profanity'
                                ? 'decks.revisions.errorProfanity'
                                : 'decks.revisions.errorRestore'
                        )}
                    </p>
                )}

                {loading ? (
                    <p className={styles.status}>{t('decks.revisions.loading')}</p>
                ) : loadError ? (
                    <p className={styles.status}>
                        {t('decks.revisions.loadError')}{' '}
                        <button
                            type="button"
                            className={styles.retryButton}
                            onClick={() => setReloadKey((key) => key + 1)}
                        >
                            {t('decks.revisions.retry')}
                        </button>
                    </p>
                ) : revisions.length === 0 ? (
                    <p className={styles.status}>{t('decks.revisions.empty')}</p>
                ) : (
                    <div className={styles.list}>
                        {revisions.map((item) => {
                            const isCurrent = Number(item.revision) === Number(current);
                            const isConfirm = confirmRevision === item.revision;
                            const busy = restoring === item.revision;
                            const name = item.name || t('decks.revisions.unnamed');
                            return (
                                <div
                                    key={item.revision}
                                    className={`${styles.row}${isCurrent ? ` ${styles.currentRow}` : ''}`}
                                >
                                    <div className={styles.versionBlock}>
                                        <span className={styles.version}>v{item.revision}</span>
                                        {isCurrent && (
                                            <span className={styles.currentBadge}>
                                                {t('decks.revisions.current')}
                                            </span>
                                        )}
                                    </div>
                                    <div className={styles.info}>
                                        <div className={styles.meta}>
                                            <span className={styles.name}>{name}</span>
                                            {item.createdAt && (
                                                <span className={styles.date}>{formatDate(item.createdAt)}</span>
                                            )}
                                        </div>
                                    </div>
                                    <div className={styles.actions}>
                                        <a
                                            className={styles.viewLink}
                                            href={`${viewBasePath}?v=${item.revision}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            {t('decks.revisions.view')}
                                        </a>
                                        {!isCurrent && manageable && (
                                            <button
                                                type="button"
                                                className={`${styles.restoreButton}${
                                                    isConfirm ? ` ${styles.confirmButton}` : ''
                                                }`}
                                                onClick={() => requestRestore(item.revision)}
                                                disabled={Boolean(restoring)}
                                            >
                                                {busy
                                                    ? t('decks.revisions.restoring')
                                                    : isConfirm
                                                      ? t('decks.revisions.confirmRestore')
                                                      : t('decks.revisions.restore')}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
