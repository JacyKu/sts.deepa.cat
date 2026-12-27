'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { clampTooltipPosition } from '../utils/tooltipPosition';

export default function TooltipPortal({ anchorRect, className, role = 'tooltip', style, children }) {
    const ref = React.useRef(null);
    const [position, setPosition] = React.useState(null);

    React.useLayoutEffect(() => {
        if (!anchorRect || !ref.current) {
            setPosition(null);
            return undefined;
        }
        const update = () => {
            const node = ref.current;
            if (!node) return;
            const rect = node.getBoundingClientRect();
            const next = clampTooltipPosition(anchorRect, rect.width, rect.height);
            setPosition((previous) => (
                previous && previous.left === next.left && previous.top === next.top ? previous : next
            ));
        };
        update();
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, [anchorRect?.left, anchorRect?.top, anchorRect?.right, anchorRect?.bottom, anchorRect?.width, anchorRect?.height, children]);

    if (!anchorRect || typeof document === 'undefined') return null;

    return createPortal(
        <div
            ref={ref}
            className={className}
            role={role}
            style={{
                ...style,
                position: 'fixed',
                left: position?.left ?? 0,
                top: position?.top ?? 0,
                transform: 'none',
                margin: 0,
                visibility: position ? 'visible' : 'hidden',
            }}
        >
            {children}
        </div>,
        document.body,
    );
}
