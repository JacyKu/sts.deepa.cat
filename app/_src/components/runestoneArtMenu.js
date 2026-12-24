'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import styles from '../styles/RunestoneArtMenu.module.css';
import { useTranslation } from './useTranslation';
import { useRunestoneAssetUrl } from './runestoneAssetVersion';
import RunestoneCardPreview from './runestoneCardPreview';

const ART_IMAGE_BASE = '/runestone-cards/art';
const MENU_GAP = 10;
const VIEWPORT_MARGIN = 10;

// Compact list measurements.
const COMPACT_WIDTH = 320;

// Full-preview tray measurements. Full previews track the height of the
// anchor card (with a readable minimum) and scale the 320x480 card front to
// match, arranged in a grid beside the anchor card when every option fits.
const FULL_CARD_ASPECT = 320 / 480;
const MIN_FULL_CARD_HEIGHT = 240;
const FULL_CARD_GAP = 10;
const FULL_PANEL_CHROME = 28;
const FULL_MAX_COLUMNS = 4;

// Popover shown beside a Runestone card that has alternative art. When there
// is enough room beside the anchor card it becomes a side tray of complete
// card previews; narrower viewports fall back to the compact thumbnail list.
export default function RunestoneArtMenu({ card, anchor, selectedAltId, onSelect, onClose }) {
    const t = useTranslation();
    const assetUrl = useRunestoneAssetUrl();
    const panelRef = React.useRef(null);
    const [mounted, setMounted] = React.useState(false);
    const [layout, setLayout] = React.useState(null);
    const [top, setTop] = React.useState(null);
    const [entered, setEntered] = React.useState(false);
    // One art option is always hidden because the selected art is already shown on the card.
    const optionCount = card?.alts?.length || 0;

    React.useEffect(() => {
        setMounted(true);
    }, []);

    const computeLayout = React.useCallback(() => {
        const anchorEl = anchor?.current || anchor;
        if (!anchorEl) return null;
        const anchorRect = anchorEl.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const availableHeight = viewportHeight - VIEWPORT_MARGIN * 2;
        const rightSpace = viewportWidth - anchorRect.right - MENU_GAP - VIEWPORT_MARGIN;
        const leftSpace = anchorRect.left - MENU_GAP - VIEWPORT_MARGIN;
        const spaces = { right: rightSpace, left: leftSpace };

        const paddingAndBorder = 24;
        const maxCardHeight = availableHeight - FULL_PANEL_CHROME;
        const cardHeight = Math.max(
            MIN_FULL_CARD_HEIGHT,
            Math.min(anchorRect.height || MIN_FULL_CARD_HEIGHT, maxCardHeight)
        );
        const cardWidth = cardHeight * FULL_CARD_ASPECT;
        const scale = cardHeight / 480;

        function fullCandidate(side, space) {
            if (maxCardHeight < MIN_FULL_CARD_HEIGHT) return null;
            const maxCols = Math.min(
                FULL_MAX_COLUMNS,
                Math.floor(
                    (space - paddingAndBorder + FULL_CARD_GAP) / (cardWidth + FULL_CARD_GAP)
                )
            );
            const minCols = Math.min(optionCount, 2);
            if (maxCols < minCols) return null;
            const cols = Math.min(optionCount, maxCols);
            const rows = Math.ceil(optionCount / cols);
            const height = FULL_PANEL_CHROME + rows * cardHeight + (rows - 1) * FULL_CARD_GAP;
            if (height > availableHeight) return null;
            const width = cols * cardWidth + (cols - 1) * FULL_CARD_GAP + paddingAndBorder;
            return { mode: 'full', side, cols, rows, width, height, cardWidth, cardHeight, scale };
        }

        let full = null;
        for (const side of ['right', 'left']) {
            const candidate = fullCandidate(side, spaces[side]);
            if (!candidate) continue;
            if (
                !full ||
                candidate.rows < full.rows ||
                (candidate.rows === full.rows && candidate.cols > full.cols)
            ) {
                full = candidate;
            }
        }

        if (full) {
            const rawLeft =
                full.side === 'right'
                    ? anchorRect.right + MENU_GAP
                    : anchorRect.left - full.width - MENU_GAP;
            const left = Math.max(
                VIEWPORT_MARGIN,
                Math.min(rawLeft, viewportWidth - full.width - VIEWPORT_MARGIN)
            );
            return { ...full, left };
        }

        const width = Math.min(COMPACT_WIDTH, viewportWidth - VIEWPORT_MARGIN * 2);
        let side;
        if (rightSpace >= width) side = 'right';
        else if (leftSpace >= width) side = 'left';
        else side = rightSpace >= leftSpace ? 'right' : 'left';
        const rawLeft =
            side === 'right' ? anchorRect.right + MENU_GAP : anchorRect.left - width - MENU_GAP;
        const left = Math.max(
            VIEWPORT_MARGIN,
            Math.min(rawLeft, viewportWidth - width - VIEWPORT_MARGIN)
        );
        return { mode: 'compact', side, cols: 1, rows: 1, width, left };
    }, [anchor, optionCount]);

    const updateLayout = React.useCallback(() => {
        setLayout(computeLayout());
    }, [computeLayout]);

    React.useLayoutEffect(() => {
        if (!mounted) return;
        updateLayout();
    }, [mounted, updateLayout]);

    React.useLayoutEffect(() => {
        if (!mounted || !layout) return;
        const anchorEl = anchor?.current || anchor;
        const panel = panelRef.current;
        if (!anchorEl || !panel) return;
        const anchorRect = anchorEl.getBoundingClientRect();
        const panelRect = panel.getBoundingClientRect();
        let nextTop = anchorRect.top + (anchorRect.height - panelRect.height) / 2;
        nextTop = Math.max(
            VIEWPORT_MARGIN,
            Math.min(nextTop, window.innerHeight - panelRect.height - VIEWPORT_MARGIN)
        );
        setTop(nextTop);
        if (entered) return undefined;
        const frame = requestAnimationFrame(() => setEntered(true));
        return () => cancelAnimationFrame(frame);
    }, [anchor, entered, layout, mounted]);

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
        let viewportFrame = 0;
        function handleViewportChange() {
            if (viewportFrame) return;
            viewportFrame = requestAnimationFrame(() => {
                viewportFrame = 0;
                setLayout(computeLayout());
            });
        }
        window.addEventListener('pointerdown', handlePointerDown, true);
        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('resize', handleViewportChange);
        window.addEventListener('scroll', handleViewportChange, true);
        return () => {
            if (viewportFrame) cancelAnimationFrame(viewportFrame);
            window.removeEventListener('pointerdown', handlePointerDown, true);
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('resize', handleViewportChange);
            window.removeEventListener('scroll', handleViewportChange, true);
        };
    }, [anchor, computeLayout, onClose]);

    if (!mounted || !card || !card.alts?.length) return null;

    const allOptions = [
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
    const selected = card.alts.some((alt) => alt.id === selectedAltId) ? selectedAltId : null;
    const options = allOptions.filter((option) => (option.id || null) !== selected);
    const isFull = layout?.mode === 'full';

    return createPortal(
        <div
            ref={panelRef}
            className={`${styles.menu} ${isFull ? styles.menuFull : styles.menuCompact}${
                entered ? ` ${styles.menuEntered}` : ''
            }`}
            data-side={layout?.side || 'right'}
            data-mode={layout?.mode || 'compact'}
            role="menu"
            aria-label={t('cards.artMenu')}
            style={{
                left: layout ? `${layout.left}px` : '-9999px',
                top: layout && top !== null ? `${top}px` : '-9999px',
                width: layout ? `${layout.width}px` : undefined,
                '--full-cols': layout?.cols || 2,
                '--full-card-width': layout?.cardWidth ? `${layout.cardWidth}px` : undefined,
                '--full-card-height': layout?.cardHeight ? `${layout.cardHeight}px` : undefined,
                '--full-card-scale': layout?.scale || undefined,
            }}
            onClick={(event) => event.stopPropagation()}
        >
            <div
                key={selected || 'main'}
                className={`${styles.options} ${isFull ? styles.optionsFull : ''}`}
            >
                {options.map((option) => {
                    if (isFull) {
                        return (
                            <button
                                key={option.id || 'main'}
                                type="button"
                                role="menuitemradio"
                                aria-checked={false}
                                aria-label={option.label}
                                title={option.label}
                                className={styles.cardOption}
                                onClick={() => {
                                    onSelect(option.id, card);
                                }}
                            >
                                <span className={styles.pickBadge} aria-hidden="true">
                                    <svg
                                        viewBox="0 0 24 24"
                                        width="13"
                                        height="13"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2.2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    >
                                        <path d="M7 7h10l-3-3M17 17H7l3 3" />
                                    </svg>
                                </span>
                                <span className={styles.fullCardFrame}>
                                    <span className={styles.fullCardScaler}>
                                        <RunestoneCardPreview
                                            card={card}
                                            artUrl={option.url}
                                            fullCard={option.fullCard}
                                            noShadow
                                        />
                                    </span>
                                </span>
                            </button>
                        );
                    }
                    return (
                        <button
                            key={option.id || 'main'}
                            type="button"
                            role="menuitemradio"
                            aria-checked={false}
                            aria-label={option.label}
                            title={option.label}
                            className={styles.option}
                            onClick={() => {
                                onSelect(option.id, card);
                            }}
                        >
                            <span className={styles.pickBadge} aria-hidden="true">
                                <svg
                                    viewBox="0 0 24 24"
                                    width="13"
                                    height="13"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2.2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                >
                                    <path d="M7 7h10l-3-3M17 17H7l3 3" />
                                </svg>
                            </span>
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
                        </button>
                    );
                })}
            </div>
        </div>,
        document.body
    );
}
