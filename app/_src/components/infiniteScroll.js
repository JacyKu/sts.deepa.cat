'use client';

import React from 'react';

export default function InfiniteScroll({ className, children, next, hasMore = true, loader }) {
    const containerRef = React.useRef(null);
    const sentinelRef = React.useRef(null);
    const nextRef = React.useRef(next);
    nextRef.current = next;

    React.useEffect(() => {
        if (!hasMore) return;
        const sentinel = sentinelRef.current;
        if (!sentinel) return;

        if (typeof IntersectionObserver === 'undefined') {
            const el = containerRef.current;
            if (!el) return;
            let frame = 0;
            const check = () => {
                if (frame) return;
                frame = requestAnimationFrame(() => {
                    frame = 0;
                    const rect = el.getBoundingClientRect();
                    if (rect.bottom <= window.innerHeight + 300) nextRef.current?.();
                });
            };
            check();
            window.addEventListener('scroll', check, { passive: true });
            window.addEventListener('resize', check, { passive: true });
            return () => {
                if (frame) cancelAnimationFrame(frame);
                window.removeEventListener('scroll', check);
                window.removeEventListener('resize', check);
            };
        }

        let observer = null;
        let timer = 0;
        let cancelled = false;

        const arm = () => {
            if (cancelled) return;
            observer = new IntersectionObserver(
                (entries) => {
                    if (!entries.some((entry) => entry.isIntersecting)) return;
                    if (observer) {
                        observer.disconnect();
                        observer = null;
                    }
                    nextRef.current?.();
                    timer = window.setTimeout(arm, 500);
                },
                { rootMargin: '0px 0px 300px 0px' }
            );
            observer.observe(sentinel);
        };

        arm();
        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
            if (observer) observer.disconnect();
        };
    }, [hasMore, children]);

    return (
        <div className={className} ref={containerRef}>
            {children}
            {hasMore ? <div ref={sentinelRef} aria-hidden="true" style={{ width: '1px', height: '1px' }} /> : loader}
        </div>
    );
}
