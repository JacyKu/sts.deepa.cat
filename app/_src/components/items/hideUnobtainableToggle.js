import React from 'react';
import searchStyles from '../../styles/SearchForm.module.css';
import itemsStyles from '../../styles/Items.module.css';
import { useHideUnobtainable } from './hideUnobtainableContext';
import { useTranslation } from '../useTranslation';

const tooltipStyle = { display: 'inline-flex', alignItems: 'center', gap: 5 };

export default function HideUnobtainableToggle({ className } = {}) {
    const { hidden, toggle } = useHideUnobtainable();
    const t = useTranslation();
    return (
        <label className={`${searchStyles.toggleLabel} ${className || ''}`}>
            <input
                type="checkbox"
                checked={hidden}
                onChange={toggle}
                aria-label={t('items.searchForm.hideUnobtainable')}
            />
            <span className={itemsStyles.enchantTooltip} style={tooltipStyle}>
                {t('items.searchForm.hideUnobtainable')}
                <span className={itemsStyles.enchantTooltipText}>
                    {t('items.searchForm.hideUnobtainableTooltip')}
                </span>
            </span>
        </label>
    );
}
