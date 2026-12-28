'use client';

import React from 'react';
import styles from '../styles/SnowFall.module.css';
import { useSnowTheme } from './spookyThemeContext';
import { useLowResource } from './lowResourceContext';

// A light snowfall over the page while the site-wide snow theme is on. Purely
// decorative: the overlay ignores pointer events, is hidden from assistive
// tech, and respects the site's reduced-motion preference. Flakes are
// generated after mount so the server and client never disagree.
const FLAKE_COUNT = 28;

function makeFlakes(count) {
    return Array.from({ length: count }, (_, index) => ({
        id: index,
        left: Math.random() * 100,
        size: 2 + Math.random() * 4,
        duration: 7 + Math.random() * 9,
        delay: -Math.random() * 16,
        drift: (Math.random() * 2 - 1) * 50,
        opacity: 0.35 + Math.random() * 0.55,
    }));
}

export default function SnowFall() {
    const snow = useSnowTheme();
    const { lowRes } = useLowResource();
    const [flakes, setFlakes] = React.useState(null);

    React.useEffect(() => {
        const reduceMotion =
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const root = typeof document !== 'undefined' ? document.documentElement : null;
        const lowNow =
            lowRes ||
            (root && (root.classList.contains('low-res') || root.dataset.performance === 'low'));
        setFlakes(snow && !lowNow && !reduceMotion ? makeFlakes(FLAKE_COUNT) : null);
    }, [snow, lowRes]);

    if (!snow || !flakes) return null;

    return (
        <div className={styles.snow} aria-hidden="true">
            {flakes.map((flake) => (
                <span
                    key={flake.id}
                    className={styles.flake}
                    style={{
                        left: `${flake.left}%`,
                        width: `${flake.size}px`,
                        height: `${flake.size}px`,
                        opacity: flake.opacity,
                        animationDuration: `${flake.duration}s`,
                        animationDelay: `${flake.delay}s`,
                        '--drift': `${flake.drift}px`,
                    }}
                />
            ))}
        </div>
    );
}
