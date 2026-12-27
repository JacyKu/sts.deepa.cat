'use client';

import React from 'react';
import TooltipPortal from './tooltipPortal';
import styles from '../styles/KeywordTooltip.module.css';
import { keywordDescription } from '../utils/runestoneDeck';

export default function KeywordTooltipLayer() {
    const [tip, setTip] = React.useState(null);
    const scopeRef = React.useRef(null);
    const hideTimerRef = React.useRef(null);

    React.useEffect(() => {
        function clearHideTimer() {
            if (hideTimerRef.current) {
                window.clearTimeout(hideTimerRef.current);
                hideTimerRef.current = null;
            }
        }

        function hideNow() {
            clearHideTimer();
            scopeRef.current = null;
            setTip(null);
        }

        function show(event) {
            const target = event.target;
            if (!(target instanceof Element)) return;
            const keywordEl = target.closest('[data-keyword]');
            if (!keywordEl) return;
            const keyword = keywordEl.getAttribute('data-keyword') || '';
            const description = keywordDescription(keyword);
            if (!description) return;

            clearHideTimer();
            // Scope the tooltip to the keyword itself so leaving the keyword
            // (even while still over the card) dismisses it.
            scopeRef.current = keywordEl;

            const rect = keywordEl.getBoundingClientRect();

            setTip({
                keyword,
                description,
                color: keywordEl.style.color || '',
                anchorRect: rect,
            });
        }

        function hide(event) {
            const scope = scopeRef.current;
            if (!scope) return;
            const related = event.relatedTarget;
            if (related instanceof Node && scope.contains(related)) return;
            if (related instanceof Node) {
                hideNow();
                return;
            }
            clearHideTimer();
            hideTimerRef.current = window.setTimeout(() => {
                if (scopeRef.current === scope && scope.isConnected && scope.matches(':hover')) return;
                hideNow();
            }, 80);
        }

        function hideOnClick() {
            hideNow();
        }

        document.addEventListener('mouseover', show);
        document.addEventListener('mouseout', hide);
        document.addEventListener('focusin', show);
        document.addEventListener('focusout', hide);
        document.addEventListener('click', hideOnClick);
        window.addEventListener('scroll', hideOnClick, true);
        window.addEventListener('resize', hideOnClick);
        return () => {
            clearHideTimer();
            document.removeEventListener('mouseover', show);
            document.removeEventListener('mouseout', hide);
            document.removeEventListener('focusin', show);
            document.removeEventListener('focusout', hide);
            document.removeEventListener('click', hideOnClick);
            window.removeEventListener('scroll', hideOnClick, true);
            window.removeEventListener('resize', hideOnClick);
        };
    }, []);

    if (!tip) return null;

    return (
        <TooltipPortal
            anchorRect={tip.anchorRect}
            className={styles.tooltip}
            style={{ maxWidth: 'min(300px, calc(100vw - 24px))' }}
        >
            <strong className={styles.title} style={tip.color ? { color: tip.color } : undefined}>
                {tip.keyword}
            </strong>
            <span className={styles.description}>{tip.description}</span>
        </TooltipPortal>
    );
}
