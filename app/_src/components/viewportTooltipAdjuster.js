'use client';

import { useEffect } from 'react';
import { clampTooltipPosition } from '../utils/tooltipPosition';

function hasClassPart(element, part) {
    return typeof element?.className === 'string' && element.className.includes(part);
}

function findTooltipAnchor(target) {
    let element = target instanceof Element ? target : null;
    while (element) {
        if (hasClassPart(element, 'enchantTooltipText')) {
            element = element.parentElement;
            continue;
        }
        if (hasClassPart(element, 'enchantTooltip')) return element;
        element = element.parentElement;
    }
    return null;
}

function findTooltipChild(anchor) {
    for (const child of anchor.children) {
        if (hasClassPart(child, 'enchantTooltipText')) return child;
    }
    const nested = anchor.querySelector('[class*="enchantTooltipText"]');
    return nested instanceof HTMLElement ? nested : null;
}

/**
 * Positions CSS hover tooltips (`.enchantTooltipText`) inside the viewport.
 *
 * The tooltip content is cloned into a single body-level element while the
 * anchor is hovered/focused. Keeping it out of the original DOM tree avoids
 * transformed ancestors becoming the containing block for position: fixed.
 */
export default function ViewportTooltipAdjuster() {
    useEffect(() => {
        let active = null;
        let template = null;

        function ensureTemplate() {
            if (template?.isConnected) return template;
            template = document.createElement('div');
            template.setAttribute('aria-hidden', 'true');
            template.style.position = 'fixed';
            template.style.pointerEvents = 'none';
            template.style.zIndex = '10000';
            template.style.margin = '0';
            template.style.right = 'auto';
            template.style.bottom = 'auto';
            template.style.transform = 'none';
            template.style.opacity = '1';
            template.style.visibility = 'visible';
            template.style.left = '0px';
            template.style.top = '0px';
            template.style.display = 'none';
            document.body.appendChild(template);
            return template;
        }

        function restoreActive() {
            if (!active) return;
            if (active.tip?.isConnected) {
                active.tip.style.opacity = active.previousOpacity;
            }
            if (template) template.style.display = 'none';
            active = null;
        }

        function positionActive() {
            if (!active) return;
            const { anchor, template: clone } = active;
            if (!anchor?.isConnected || !clone?.isConnected) {
                restoreActive();
                return;
            }
            const anchorRect = anchor.getBoundingClientRect();
            const cloneRect = clone.getBoundingClientRect();
            const width = cloneRect.width || clone.offsetWidth;
            const height = cloneRect.height || clone.offsetHeight;
            if (width <= 0 || height <= 0) return;
            const position = clampTooltipPosition(anchorRect, width, height, { gap: 6, margin: 8 });
            clone.style.left = `${position.left}px`;
            clone.style.top = `${position.top}px`;
        }

        function show(event) {
            const target = event.target;
            if (!(target instanceof Element)) return;
            const anchor = findTooltipAnchor(target);
            if (!anchor || anchor.closest('[data-quick-settings]')) return;
            const tip = findTooltipChild(anchor);
            if (!tip) return;
            if (active && active.anchor === anchor && active.tip === tip) {
                positionActive();
                return;
            }
            restoreActive();

            const clone = ensureTemplate();
            clone.className = tip.className || '';
            clone.innerHTML = tip.innerHTML;
            clone.style.display = 'block';
            active = {
                anchor,
                tip,
                template: clone,
                previousOpacity: tip.style.opacity,
            };
            tip.style.opacity = '0';
            positionActive();
        }

        function hide(event) {
            if (!active) return;
            const related = event.relatedTarget;
            if (related instanceof Node && active.anchor.contains(related)) return;
            restoreActive();
        }

        function update() {
            if (!active) return;
            if (!active.anchor?.isConnected) {
                restoreActive();
                return;
            }
            const hovered = active.anchor.matches(':hover');
            const focused = active.anchor.contains(document.activeElement);
            if (!hovered && !focused) {
                restoreActive();
                return;
            }
            positionActive();
        }

        document.addEventListener('mouseover', show, true);
        document.addEventListener('mouseout', hide, true);
        document.addEventListener('focusin', show, true);
        document.addEventListener('focusout', hide, true);
        window.addEventListener('scroll', update, true);
        window.addEventListener('resize', update);

        return () => {
            document.removeEventListener('mouseover', show, true);
            document.removeEventListener('mouseout', hide, true);
            document.removeEventListener('focusin', show, true);
            document.removeEventListener('focusout', hide, true);
            window.removeEventListener('scroll', update, true);
            window.removeEventListener('resize', update);
            restoreActive();
            if (template) template.remove();
            template = null;
        };
    }, []);

    return null;
}
