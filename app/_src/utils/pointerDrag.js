// Shared pointer-event drag helper. Unlike HTML5 drag-and-drop this works with
// mouse, pen and touch pointers, and the live reorder callbacks run whenever
// the pointer moves (or the page auto-scrolls) without needing drop events.

let activeCleanup = null;

function addGhost(source, startX, startY) {
    if (!source || typeof document === 'undefined') return null;

    const rect = source.getBoundingClientRect();
    const ghost = source.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.position = 'fixed';
    ghost.style.left = `${rect.left}px`;
    ghost.style.top = `${rect.top}px`;
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.maxWidth = 'none';
    ghost.style.margin = '0';
    ghost.style.boxSizing = 'border-box';
    ghost.style.pointerEvents = 'none';
    ghost.style.opacity = '0.88';
    ghost.style.zIndex = '9999';
    ghost.style.transform = 'none';
    ghost.style.transition = 'none';
    ghost.style.willChange = 'left, top';
    ghost.style.boxShadow = '0 12px 28px rgba(0, 0, 0, 0.35)';
    document.body.appendChild(ghost);

    return {
        node: ghost,
        offsetX: startX - rect.left,
        offsetY: startY - rect.top,
    };
}

export function startPointerDrag(event, options = {}) {
    if (!event) return false;
    if (event.pointerType === 'mouse' && event.button !== 0) return false;
    if (event.isPrimary === false) return false;

    const ignoreSelector = options.ignoreSelector;
    if (ignoreSelector && event.target instanceof Element && event.target.closest(ignoreSelector)) {
        return false;
    }

    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    const source = options.source || event.currentTarget;
    const threshold = options.threshold ?? 5;
    const autoScroll = options.autoScroll !== false;
    const scrollMargin = options.scrollMargin ?? 80;
    const scrollSpeed = options.scrollSpeed ?? 18;
    const previousCleanup = activeCleanup;
    if (previousCleanup) previousCleanup();

    let started = false;
    let ghost = null;
    let lastX = startX;
    let lastY = startY;
    let scrollFrame = 0;
    let finished = false;
    const body = document.body;
    const previousUserSelect = body.style.userSelect;
    const previousCursor = body.style.cursor;

    function callMove(eventArg) {
        if (typeof options.onMove === 'function') {
            options.onMove({ clientX: lastX, clientY: lastY, event: eventArg });
        }
    }

    function scrollLoop() {
        if (finished) return;
        const edge = scrollMargin;
        let delta = 0;
        if (lastY < edge) delta = -scrollSpeed;
        else if (lastY > window.innerHeight - edge) delta = scrollSpeed;

        if (delta !== 0) {
            window.scrollBy(0, delta);
            callMove(null);
        }
        scrollFrame = window.requestAnimationFrame(scrollLoop);
    }

    function start(eventArg) {
        if (started) return;
        started = true;
        if (options.ghost !== false) {
            ghost = addGhost(source, startX, startY);
        }
        if (options.cursor !== false) {
            body.style.userSelect = 'none';
            body.style.cursor = 'grabbing';
        }
        if (typeof options.onStart === 'function') {
            options.onStart({ clientX: lastX, clientY: lastY, event: eventArg });
        }
        if (autoScroll) scrollFrame = window.requestAnimationFrame(scrollLoop);
    }

    function updateGhost() {
        if (!ghost) return;
        ghost.node.style.left = `${lastX - ghost.offsetX}px`;
        ghost.node.style.top = `${lastY - ghost.offsetY}px`;
    }

    function finish(cancelled, eventArg) {
        if (finished) return;
        finished = true;
        cleanup();
        if (typeof options.onEnd === 'function') {
            options.onEnd({ cancelled, event: eventArg });
        }
    }

    function handlePointerMove(eventArg) {
        if (eventArg.pointerId !== pointerId || finished) return;
        lastX = eventArg.clientX;
        lastY = eventArg.clientY;
        if (!started) {
            const distance = Math.hypot(lastX - startX, lastY - startY);
            if (distance < threshold) return;
            start(eventArg);
        }
        if (eventArg.cancelable) eventArg.preventDefault();
        updateGhost();
        callMove(eventArg);
    }

    function handlePointerUp(eventArg) {
        if (eventArg.pointerId !== pointerId || finished) return;
        if (started) {
            // Swallow the synthetic click immediately following a drag.
            const suppressClick = (clickEvent) => {
                clickEvent.stopPropagation();
                clickEvent.preventDefault();
            };
            window.addEventListener('click', suppressClick, true);
            window.setTimeout(() => window.removeEventListener('click', suppressClick, true), 0);
        }
        finish(false, eventArg);
    }

    function handlePointerCancel(eventArg) {
        if (eventArg.pointerId !== pointerId || finished) return;
        finish(true, eventArg);
    }

    function handleKeyDown(eventArg) {
        if (eventArg.key === 'Escape') finish(true, eventArg);
    }

    function handleBlur() {
        if (started) finish(true, null);
    }

    function cleanup() {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerCancel);
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('blur', handleBlur);
        if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
        scrollFrame = 0;
        if (ghost) {
            ghost.node.remove();
            ghost = null;
        }
        body.style.userSelect = previousUserSelect;
        body.style.cursor = previousCursor;
        if (activeCleanup === cleanup) activeCleanup = null;
    }

    activeCleanup = cleanup;
    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('blur', handleBlur);

    return true;
}

export function reorderByKey(list, fromKey, toKey) {
    const from = list.indexOf(fromKey);
    const to = list.indexOf(toKey);
    if (from === -1 || to === -1 || from === to) return list;
    const next = [...list];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return next;
}
