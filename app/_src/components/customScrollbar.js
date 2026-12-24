'use client';

import React from 'react';
import styles from '../styles/CustomScrollbar.module.css';

const MIN_THUMB_HEIGHT = 36;
const TRACK_MARGIN = 4;

// Custom overlay scrollbar that lives inside the content area below the sticky
// top nav instead of running the full height of the browser viewport.
export default function CustomScrollbar() {
    const [metrics, setMetrics] = React.useState({
        visible: false,
        top: 0,
        trackHeight: 0,
        thumbHeight: 0,
        thumbTop: 0,
    });
    const metricsRef = React.useRef(metrics);
    metricsRef.current = metrics;
    const [dragging, setDragging] = React.useState(false);
    const dragCleanupRef = React.useRef(null);

    const updateMetrics = React.useCallback(() => {
        const doc = document.documentElement;
        const nav = document.querySelector('.site-content > nav');
        const navBottom = nav ? Math.max(0, nav.getBoundingClientRect().bottom) : 0;
        const top = Math.min(window.innerHeight, Math.round(navBottom + TRACK_MARGIN));
        const trackHeight = Math.max(0, Math.round(window.innerHeight - top - TRACK_MARGIN));
        const scrollHeight = Math.max(
            doc.scrollHeight,
            doc.offsetHeight,
            document.body ? document.body.scrollHeight : 0
        );
        const viewportHeight = window.innerHeight;
        const maxScroll = Math.max(0, scrollHeight - viewportHeight);

        if (maxScroll <= 1 || trackHeight < 24) {
            setMetrics((prev) => (prev.visible ? { ...prev, visible: false, top, trackHeight } : prev));
            return;
        }

        const thumbHeight = Math.max(
            MIN_THUMB_HEIGHT,
            Math.min(trackHeight, Math.round((trackHeight * viewportHeight) / scrollHeight))
        );
        const usable = Math.max(1, trackHeight - thumbHeight);
        const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
        const next = {
            visible: true,
            top,
            trackHeight,
            thumbHeight,
            thumbTop: Math.round(ratio * usable),
        };
        setMetrics((prev) => {
            if (
                prev.visible === next.visible &&
                prev.top === next.top &&
                prev.trackHeight === next.trackHeight &&
                prev.thumbHeight === next.thumbHeight &&
                prev.thumbTop === next.thumbTop
            ) {
                return prev;
            }
            return next;
        });
    }, []);

    React.useEffect(() => {
        let frame = 0;
        const schedule = () => {
            if (frame) return;
            frame = window.requestAnimationFrame(() => {
                frame = 0;
                updateMetrics();
            });
        };

        updateMetrics();
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', schedule);

        let resizeObserver = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(schedule);
            const nav = document.querySelector('.site-content > nav');
            const content = document.querySelector('.site-content');
            for (const el of [document.documentElement, document.body, nav, content]) {
                if (el) resizeObserver.observe(el);
            }
        }

        // Recalculate once after a route/page size change settles as well.
        const settleTimer = window.setTimeout(schedule, 120);

        return () => {
            if (frame) window.cancelAnimationFrame(frame);
            window.clearTimeout(settleTimer);
            window.removeEventListener('scroll', schedule);
            window.removeEventListener('resize', schedule);
            if (resizeObserver) resizeObserver.disconnect();
            if (dragCleanupRef.current) dragCleanupRef.current();
        };
    }, [updateMetrics]);

    function startDrag(event) {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        const current = metricsRef.current;
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (!current.visible || maxScroll <= 0) return;

        const startY = event.clientY;
        const startScroll = window.scrollY;
        const usable = Math.max(1, current.trackHeight - current.thumbHeight);
        const ratio = maxScroll / usable;
        const previousUserSelect = document.body.style.userSelect;
        document.body.style.userSelect = 'none';
        setDragging(true);

        const cleanup = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', cleanup);
            window.removeEventListener('pointercancel', cleanup);
            document.body.style.userSelect = previousUserSelect;
            dragCleanupRef.current = null;
            setDragging(false);
        };
        const onMove = (moveEvent) => {
            const next = Math.min(
                maxScroll,
                Math.max(0, startScroll + (moveEvent.clientY - startY) * ratio)
            );
            window.scrollTo(0, next);
        };

        if (dragCleanupRef.current) dragCleanupRef.current();
        dragCleanupRef.current = cleanup;
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', cleanup, { once: true });
        window.addEventListener('pointercancel', cleanup, { once: true });
    }

    function jumpToTrack(event) {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (event.target !== event.currentTarget) return;
        const current = metricsRef.current;
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (!current.visible || maxScroll <= 0) return;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        const usable = Math.max(1, current.trackHeight - current.thumbHeight);
        const y = event.clientY - rect.top - current.thumbHeight / 2;
        const ratio = Math.min(1, Math.max(0, y / usable));
        window.scrollTo(0, ratio * maxScroll);
    }

    return (
        <div
            className={`${styles.track}${metrics.visible ? ` ${styles.trackVisible}` : ''}${
                dragging ? ` ${styles.trackDragging}` : ''
            }`}
            style={{ top: metrics.top, height: metrics.trackHeight }}
            data-custom-scrollbar=""
            onPointerDown={jumpToTrack}
            aria-hidden="true"
        >
            {metrics.visible ? (
                <div
                    className={`${styles.thumb}${dragging ? ` ${styles.thumbDragging}` : ''}`}
                    data-custom-scrollbar-thumb=""
                    style={{ height: metrics.thumbHeight, transform: `translateY(${metrics.thumbTop}px)` }}
                    onPointerDown={startDrag}
                />
            ) : null}
        </div>
    );
}
