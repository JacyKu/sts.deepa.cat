'use client';

import React from 'react';
import styles from '../styles/Leaderboards.module.css';
import { useTranslation } from './useTranslation';

// Up/down indicator comparing a rank against the previous daily snapshot.
// Positive rankChange means the player moved up (rank number got smaller).
export default function RankChange({ rankChange, historyDay }) {
    const t = useTranslation();
    if (rankChange === null || rankChange === undefined) return null;
    const amount = Math.abs(Number(rankChange));
    if (!Number.isFinite(amount)) return null;
    const day = historyDay || '';
    if (amount > 0) {
        const up = rankChange > 0;
        const label = t(up ? 'leaderboards.rankUp' : 'leaderboards.rankDown')
            .replace('{count}', String(amount))
            .replace('{date}', day);
        return (
            <span className={`${styles.rankTrend} ${up ? styles.rankUp : styles.rankDown}`} title={label} aria-label={label}>
                {up ? '▲' : '▼'}
                {amount}
            </span>
        );
    }
    const label = t('leaderboards.rankUnchanged').replace('{date}', day);
    return (
        <span className={`${styles.rankTrend} ${styles.rankFlat}`} title={label} aria-label={label}>
            –
        </span>
    );
}
