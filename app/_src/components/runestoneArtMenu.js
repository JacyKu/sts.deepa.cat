'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import styles from '../styles/RunestoneArtMenu.module.css';
import { useTranslation } from './useTranslation';
import { useRunestoneAssetUrl } from './runestoneAssetVersion';

const ART_IMAGE_BASE = '/runestone-cards/art';
const MENU_GAP = 10;
const VIEWPORT_MARGIN = 10;

// Popover shown beside a Runestone card that has alternative art. Each
// option previews the art at its real aspect (normal art is wide, full-card
// art is portrait) so selecting a style is immediate.
export default function RunestoneArtMenu({ card, anchor, selectedAltId, onSelect, onClose }) {
    const t = useTranslation();
    const assetUrl = useRunestoneAssetUrl();
    const panelRef = React.useRef(null);
    const [position, setPosition] = React.useState(null);
    const [mounted, setMounted] = React.useState(false);

    React.useEffect(() => {
        setMounted(true);
    }, []);

    const updatePosition = React.useCallback(() => {
        const anchorEl = anchor?.current || anchor;
        const panel = panelRef.current;
        if (!anchorEl || !panel) return;
        const anchorRect = anchorEl.getBoundingClientRect();
        const panelRect = panel.getBoundingClientRect();
        let left = anchorRect.right + MENU_GAP;
        if (left + panelRect.width + VIEWPORT_MARGIN > window.innerWidth) {
            left = anchorRect.left - panelRect.width - MENU_GAP;
        }
        left = Math.max(VIEWPORT_MARGIN, Math.min(left, window.innerWidth - panelRect.width - VIEWPORT_MARGIN));
        let top = anchorRect.top + (anchorRect.height - panelRect.height) / 2;
        top = Math.max(VIEWPORT_MARGIN, Math.min(top, window.innerHeight - panelRect.height - VIEWPORT_MARGIN));
        setPosition({ left, top });
    }, [anchor]);

    React.useLayoutEffect(() => {
        if (!mounted) return;
        updatePosition();
    }, [mounted, updatePosition, card?.alts?.length]);

    React.useEffect(() => {
        function handlePointerDown(event) {
            const anchorEl = anchor?.current || anchor;
            if (panelRef.current?.contains(event.target)) return;
            if (anchorEl && anchorEl.contains(event.target)) return;
            onClose();
        }
        function handleKeyDown(event) {
            if (event.key === 'Escape') onClose();
        }
        function handleViewportChange() {
            updatePosition();
        }
        window.addEventListener('pointerdown', handlePointerDown, true);
        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('resize', handleViewportChange);
        window.addEventListener('scroll', handleViewportChange, true);
        return () => {
            window.removeEventListener('pointerdown', handlePointerDown, true);
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('resize', handleViewportChange);
            window.removeEventListener('scroll', handleViewportChange, true);
        };
    }, [anchor, onClose, updatePosition]);

    if (!mounted || !card || !card.alts?.length) return null;

    const options = [
        {
            id: null,
            label: t('cards.artMain'),
            url: `${ART_IMAGE_BASE}/${card.id}.webp`,
            fullCard: false,
        },
        ...card.alts.map((alt) => ({
            id: alt.id,
            label: alt.label || t('cards.artAlt'),
            url: alt.url,
            fullCard: Boolean(alt.fullCard),
        })),
    ];
    const selected = selectedAltId || null;

    return createPortal(
        <div
            ref={panelRef}
            className={styles.menu}
            role="menu"
            aria-label={t('cards.artMenu')}
            style={{
                left: position ? `${position.left}px` : '-9999px',
                top: position ? `${position.top}px` : '-9999px',
            }}
            onClick={(event) => event.stopPropagation()}
        >
            <p className={styles.title}>{t('cards.changeArt')}</p>
            <div className={styles.options}>
                {options.map((option, index) => {
                    const active = (option.id || null) === selected;
                    return (
                        <button
                            key={option.id || 'main'}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            className={`${styles.option} ${active ? styles.optionActive : ''}`}
                            onClick={() => {
                                onSelect(option.id, card);
                                onClose();
                            }}
                        >
                            <span
                                className={`${styles.preview} ${
                                    option.fullCard ? styles.previewFullCard : styles.previewWide
                                }`}
                            >
                                <img
                                    src={assetUrl(option.url)}
                                    alt=""
                                    draggable={false}
                                    loading="lazy"
                                    decoding="async"
                                />
                            </span>
                            <span className={styles.optionLabel}>{option.label}</span>
                            {option.fullCard ? (
                                <span className={styles.fullCardTag}>{t('cards.artFullCard')}</span>
                            ) : null}
                            <span className={styles.altIndex}>{index === 0 ? t('cards.artMainTag') : index}</span>
                        </button>
                    );
                })}
            </div>
        </div>,
        document.body
    );
}
