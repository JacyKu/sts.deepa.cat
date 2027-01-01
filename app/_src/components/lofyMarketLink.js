'use client';

import React from 'react';
import styles from '../styles/Items.module.css';
import { itemMarketUrl, lofyMarketUrl } from '../utils/lofyMarket';
import { useTranslation } from './useTranslation';

/**
 * Opens the Lofy Monumenta market scoped to a market tag (for example Region 3
 * Equipment or Celestial Zenith). Item links search by their tag only.
 */
export default function LofyMarketLink({ item, query, tag, url, label, className = '' }) {
    const t = useTranslation();
    const href = url || (item ? itemMarketUrl(item) : lofyMarketUrl({ query, tag }));
    if (!href) return null;
    const text = label || t('items.findOnLofyMarket');
    return (
        <a
            className={`${styles.lofyMarketLink}${className ? ` ${className}` : ''}`}
            href={href}
            target="_blank"
            rel="noreferrer"
        >
            {text}
            <span aria-hidden="true">{' \u2197'}</span>
        </a>
    );
}
