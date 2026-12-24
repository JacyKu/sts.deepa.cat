'use client';

import React from 'react';
import styles from '../../styles/BuildRevisionHistory.module.css';
import { formatDateString } from '../../utils/dateFormat';
import { stripSeahorseShortcode } from '../../utils/buildEmoji';
import { useTranslation } from '../useTranslation';

function formatDate(iso) {
    return formatDateString(iso, { spaceToT: true, includeTime: true });
}

export default function BuildRevisionHistory({
    buildId,
    currentRevision,
    canManage = false,
    publicHistory = false,
    buildPath = '',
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
        fetch(`/api/v2/builds/${encodeURIComponent(buildId)}/revisions`, { cache: 'no-store' })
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
    }, [buildId, reloadKey, currentRevision]);

    function requestRestore(revision) {
        if (restoring) return;
        if (confirmRevision !== revision) {
            setConfirmRevision(revision);
            setRestoreError(null);
            return;
        }
        setRestoring(revision);
        setRestoreError(null);
        fetch(`/api/v2/builds/${encodeURIComponent(buildId)}/revisions/${revision}/restore`, {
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
                if (data.url) {
                    window.location.assign(data.url);
                } else {
                    window.location.reload();
                }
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
        fetch(`/api/v2/builds/${encodeURIComponent(buildId)}/revisions`, {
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
    const viewBasePath = buildPath || `/b/${encodeURIComponent(buildId)}`;

    return (
        <div className={styles.backdrop} onClick={onClose}>
            <div
                className={styles.dialog}
                role="dialog"
                aria-modal="true"
                aria-label={t('builder.revisions.title')}
                onClick={(event) => event.stopPropagation()}
            >
                <div className={styles.head}>
                    <div>
                        <h2 className={styles.title}>{t('builder.revisions.title')}</h2>
                        <p className={styles.description}>{t('builder.revisions.description')}</p>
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
                            <span className={styles.visibilityLabel}>{t('builder.revisions.publicLabel')}</span>
                            <span className={styles.visibilityHint}>{t('builder.revisions.publicHint')}</span>
                            {visibilitySaving && (
                                <span className={styles.visibilityStatus}>
                                    {t('builder.revisions.publicSaving')}
                                </span>
                            )}
                            {visibilityError && (
                                <span className={styles.visibilityError}>
                                    {t('builder.revisions.publicError')}
                                </span>
                            )}
                        </span>
                    </label>
                )}
                {dirty && <p className={styles.warning}>{t('builder.revisions.unsavedWarning')}</p>}
                {restoreError && (
                    <p className={styles.error} role="alert">
                        {t(
                            restoreError === 'profanity'
                                ? 'builder.revisions.errorProfanity'
                                : 'builder.revisions.errorRestore'
                        )}
                    </p>
                )}

                {loading ? (
                    <p className={styles.status}>{t('builder.revisions.loading')}</p>
                ) : loadError ? (
                    <p className={styles.status}>
                        {t('builder.revisions.loadError')}{' '}
                        <button
                            type="button"
                            className={styles.retryButton}
                            onClick={() => setReloadKey((key) => key + 1)}
                        >
                            {t('builder.revisions.retry')}
                        </button>
                    </p>
                ) : revisions.length === 0 ? (
                    <p className={styles.status}>{t('builder.revisions.empty')}</p>
                ) : (
                    <div className={styles.list}>
                        {revisions.map((item) => {
                            const isCurrent = Number(item.revision) === Number(current);
                            const isConfirm = confirmRevision === item.revision;
                            const busy = restoring === item.revision;
                            const name =
                                stripSeahorseShortcode(item.name || '') || t('builder.revisions.unnamed');
                            return (
                                <div
                                    key={item.revision}
                                    className={`${styles.row}${isCurrent ? ` ${styles.currentRow}` : ''}`}
                                >
                                    <div className={styles.versionBlock}>
                                        <span className={styles.version}>v{item.revision}</span>
                                        {isCurrent && (
                                            <span className={styles.currentBadge}>
                                                {t('builder.revisions.current')}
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
                                        {item.notes && <p className={styles.notes}>{item.notes}</p>}
                                    </div>
                                    <div className={styles.actions}>
                                        <a
                                            className={styles.viewLink}
                                            href={`${viewBasePath}?v=${item.revision}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            {t('builder.revisions.view')}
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
                                                    ? t('builder.revisions.restoring')
                                                    : isConfirm
                                                      ? t('builder.revisions.confirmRestore')
                                                      : t('builder.revisions.restore')}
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
