'use client';

import React from 'react';
import itemsStyles from '../styles/Items.module.css';

// Shared blocked-word feedback: a full-page cross that fades out after a
// short moment whenever the profanity filter catches something.
export function useRedX() {
    const [showRedX, setShowRedX] = React.useState(false);
    const timeoutRef = React.useRef(null);

    React.useEffect(
        () => () => {
            if (timeoutRef.current) clearTimeout(timeoutRef.current);
        },
        []
    );

    const triggerRedX = React.useCallback(() => {
        setShowRedX(true);
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        timeoutRef.current = setTimeout(() => setShowRedX(false), 1600);
    }, []);

    return { showRedX, triggerRedX };
}

export default function RedXOverlay({ show }) {
    if (!show) return null;
    return <img src="/images/redx.png" className={itemsStyles.redXOverlay} alt="" />;
}
