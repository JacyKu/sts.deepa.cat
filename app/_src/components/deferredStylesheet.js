'use client';

import React from 'react';

// Loads a non-critical stylesheet (sprite keyframes) after the page becomes
// interactive so its large CSS payload does not block first render.
export default function DeferredStylesheet({ href, immediate = false }) {
    React.useEffect(() => {
        if (!href) return undefined;
        let link = null;
        let idleId;
        const attach = () => {
            link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = href;
            document.head.appendChild(link);
        };
        if (immediate) {
            attach();
        } else if (typeof window.requestIdleCallback === 'function') {
            idleId = window.requestIdleCallback(attach, { timeout: 2000 });
        } else {
            idleId = window.setTimeout(attach, 0);
        }
        return () => {
            if (link) link.remove();
            if (idleId !== undefined) {
                if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
                else window.clearTimeout(idleId);
            }
        };
    }, [href]);

    return null;
}
