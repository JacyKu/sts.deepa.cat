import React from 'react';
import searchStyles from '../../styles/SearchForm.module.css';
import itemsStyles from '../../styles/Items.module.css';
import { useHideQuestItems } from './hideQuestItemsContext';
import { useTranslation } from '../useTranslation';

const tooltipStyle = { display: 'inline-flex', alignItems: 'center', gap: 5 };

export default function HideQuestItemsToggle({ className } = {}) {
    const { hidden, toggle } = useHideQuestItems();
    const t = useTranslation();
    return (
        <label className={`${searchStyles.toggleLabel} ${className || ''}`}>
            <input
                type="checkbox"
                checked={hidden}
                onChange={toggle}
                aria-label={t('items.searchForm.hideQuestItems')}
            />
            <span className={itemsStyles.enchantTooltip} style={tooltipStyle}>
                {t('items.searchForm.hideQuestItems')}
                <span className={itemsStyles.enchantTooltipText}>
                    {t('items.searchForm.hideQuestItemsTooltip')}
                </span>
            </span>
        </label>
    );
}
