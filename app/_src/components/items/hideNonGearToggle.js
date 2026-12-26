import React from 'react';
import searchStyles from '../../styles/SearchForm.module.css';
import itemsStyles from '../../styles/Items.module.css';
import { useHideNonGear } from './hideNonGearContext';
import { useTranslation } from '../useTranslation';

const tooltipStyle = { display: 'inline-flex', alignItems: 'center', gap: 5 };

export default function HideNonGearToggle({ className } = {}) {
    const { hidden, toggle } = useHideNonGear();
    const t = useTranslation();
    return (
        <label className={`${searchStyles.toggleLabel} ${className || ''}`}>
            <input type="checkbox" checked={hidden} onChange={toggle} aria-label={t('items.searchForm.hideNonGear')} />
            <span className={itemsStyles.enchantTooltip} style={tooltipStyle}>
                {t('items.searchForm.hideNonGear')}
                <span className={itemsStyles.enchantTooltipText}>{t('items.searchForm.hideNonGearTooltip')}</span>
            </span>
        </label>
    );
}
