'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import styles from '../styles/RouteLoadingBar.module.css';

// Thin indeterminate progress line pinned directly under the sticky top nav.
// The wrapper is zero-height and pointer-events: none, so it never shifts or
// blocks page content.
export default function RouteLoadingBar() {
    const pathname = usePathname();
    const [visible, setVisible] = React.useState(false);
    const [progress, setProgress] = React.useState(0);
    const finishRef = React.useRef(() => {});

    React.useEffect(() => {
        let active = false;
        let startedAt = 0;
        let bumpTimer = null;
        let fadeTimer = null;
        let finishTimer = null;

        const clearTimers = () => {
            if (bumpTimer) window.clearInterval(bumpTimer);
            if (fadeTimer) window.clearTimeout(fadeTimer);
            if (finishTimer) window.clearTimeout(finishTimer);
            bumpTimer = null;
            fadeTimer = null;
            finishTimer = null;
        };

        const finish = () => {
            if (!active) return;
            active = false;
            if (bumpTimer) window.clearInterval(bumpTimer);
            bumpTimer = null;
            setProgress(100);
            const wait = Math.max(0, 180 - (Date.now() - startedAt));
            fadeTimer = window.setTimeout(() => {
                setVisible(false);
                fadeTimer = window.setTimeout(() => setProgress(0), 220);
            }, wait);
        };

        finishRef.current = finish;

        const start = () => {
            if (active) return;
            active = true;
            startedAt = Date.now();
            clearTimers();
            window.requestAnimationFrame(() => {
                if (!active) return;
                setVisible(true);
                setProgress(12);
            });
            bumpTimer = window.setInterval(() => {
                setProgress((current) =>
                    current >= 90 ? current : Math.min(90, current + Math.max(1.5, (90 - current) * 0.08))
                );
            }, 180);
            // Never leave the bar stuck if a navigation is cancelled or fails.
            finishTimer = window.setTimeout(finish, 12000);
        };

        const onClick = (event) => {
            // Next's Link prevents the native anchor default before the event
            // reaches document, so don't skip defaultPrevented here; the
            // interactive-target check below filters out card action buttons.
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                return;
            }
            const target = event.target;
            // Buttons and other controls inside a link/card are not route
            // navigations (e.g. build-card actions inside their wrapping Link).
            const interactive =
                target && typeof target.closest === 'function'
                    ? target.closest('button, input, select, textarea, label')
                    : null;
            if (interactive) return;
            // Non-navigation controls inside a card link (e.g. the build-card
            // item rows) stop the click in their own handler, but the loading
            // bar's document listener can still see the original anchor.
            if (target && target.closest && target.closest('[data-route-loading-ignore]')) return;
            const anchor = target && target.closest ? target.closest('a[href], [data-route-href]') : null;
            if (!anchor) return;
            if (anchor.target && anchor.target !== '_self') return;
            if (anchor.hasAttribute('download')) return;
            const href = anchor.getAttribute('href') || anchor.getAttribute('data-route-href');
            if (!href || href.startsWith('#')) return;
            let url;
            try {
                url = new URL(href, window.location.href);
            } catch (error) {
                return;
            }
            if (url.origin !== window.location.origin) return;
            if (url.pathname === window.location.pathname && url.search === window.location.search) return;
            start();
        };

        // Bubble phase: handlers that prevent navigation also stop propagation,
        // and event.defaultPrevented is already known by the time this runs.
        document.addEventListener('click', onClick);
        window.addEventListener('popstate', start);
        return () => {
            document.removeEventListener('click', onClick);
            window.removeEventListener('popstate', start);
            clearTimers();
        };
    }, []);

    // A route change means the navigation has committed.
    React.useEffect(() => {
        finishRef.current();
    }, [pathname]);

    return (
        <div className={styles.wrap} aria-hidden="true" data-route-loading-bar>
            <div
                className={`${styles.bar}${visible ? ` ${styles.barActive}` : ''}`}
                style={{ width: `${progress}%` }}
                data-route-loading-progress
            />
        </div>
    );
}
