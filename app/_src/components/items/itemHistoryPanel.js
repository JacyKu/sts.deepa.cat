'use client';

import React from 'react';
import styles from '../../styles/History.module.css';
import DiffLine from './itemDiffLine';
import { useItemHistory } from './itemHistoryContext';
import { formatDateString } from '../../utils/dateFormat';
import { diffStats, topLevelDiffs, humanizeField } from '../../utils/items/itemDiff';
import { loadItemHistoryRecords } from '../../utils/siteDataClient';
import { useTranslation } from '../useTranslation';

// One archived change: the date plus every stat / field that differs from the
// state after it (the next newer record, or the current item).
function VersionRow({ record, afterItem }) {
    const t = useTranslation();
    const statLines = diffStats(record.item, afterItem);
    const topLines = topLevelDiffs(record.item, afterItem);
    if (statLines.length === 0 && topLines.length === 0) return null;
    return (
        <div className={styles.versionRow}>
            <div className={styles.versionHead}>
                <span className={styles.versionDate}>{formatDateString(record.at)}</span>
            </div>
            {statLines.map((line) => (
                <DiffLine key={'stat-' + line.name} line={line} />
            ))}
            {topLines.map((line, i) =>
                line.complex ? (
                    <div key={`top-${i}`} className={styles.complexLine}>
                        {humanizeField(line.key)} {t('items.history.changed')}
                    </div>
                ) : (
                    <div key={`top-${i}`} className={styles.complexLine}>
                        {humanizeField(line.key)}: {line.old} → {line.fresh}
                    </div>
                )
            )}
        </div>
    );
}

// Per-item stat history, rendered inside the item tiles on the items page.
// Collapsed to a one-line summary until clicked, and nothing at all for items
// that never changed. The items page only loads counts/latest dates up front;
// the full change records for an item are fetched the first time its panel is
// opened, keeping the multi-megabyte archive out of the initial page load.
export default function ItemHistoryPanel({ summary, historyKey, currentItem }) {
    const t = useTranslation();
    const { enabled: historyEnabled } = useItemHistory();
    const [open, setOpen] = React.useState(false);
    const [records, setRecords] = React.useState(null);
    const [loading, setLoading] = React.useState(false);
    const [loadError, setLoadError] = React.useState(false);
    const requestId = React.useRef(0);

    React.useEffect(() => {
        requestId.current += 1;
        setOpen(false);
        setRecords(null);
        setLoading(false);
        setLoadError(false);
        return () => {
            requestId.current += 1;
        };
    }, [historyKey]);

    // Records are newest-first in the file; keep that order so the most
    // recent change is the first entry, with the current state marked above
    // the list. Each row still diffs its archived state against the next newer
    // state (or the current item).
    const sorted = React.useMemo(
        () => (Array.isArray(records) ? [...records].sort((a, b) => String(b.at).localeCompare(String(a.at))) : []),
        [records]
    );

    if (!historyEnabled || !summary || !summary.count) return null;

    const changeCount = summary.count;
    const lastAt = summary.lastAt;

    function ensureRecords() {
        if (records !== null || loading || !historyKey) return;
        const id = ++requestId.current;
        setLoading(true);
        setLoadError(false);
        loadItemHistoryRecords(historyKey)
            .then((loaded) => {
                if (id !== requestId.current) return;
                setRecords(Array.isArray(loaded) ? loaded : []);
                setLoading(false);
            })
            .catch(() => {
                if (id !== requestId.current) return;
                setLoadError(true);
                setLoading(false);
            });
    }

    function toggle() {
        const next = !open;
        setOpen(next);
        if (next) ensureRecords();
    }

    return (
        <div className={styles.itemHistory}>
            <button type="button" className={styles.itemHistoryToggle} aria-expanded={open} onClick={toggle}>
                <span>
                    {changeCount} {changeCount === 1 ? t('items.history.change') : t('items.history.changes')} ·{' '}
                    {t('items.history.last')} {formatDateString(lastAt)}
                </span>
                <span className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`} aria-hidden="true">
                    ▸
                </span>
            </button>
            {open && (
                <div className={styles.timeline}>
                    <div className={styles.currentRow}>
                        <span className={styles.currentBadge}>{t('items.history.currentStats')}</span>
                    </div>
                    {loading ? (
                        <div className={styles.versionRow}>{t('items.history.loading')}</div>
                    ) : loadError ? (
                        <div className={styles.versionRow}>{t('items.history.loadFailed')}</div>
                    ) : (
                        sorted.map((record, i) => {
                            const newerState = i === 0 ? currentItem : sorted[i - 1].item;
                            return <VersionRow key={record.at + '-' + i} record={record} afterItem={newerState} />;
                        })
                    )}
                </div>
            )}
        </div>
    );
}
