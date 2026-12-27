export function clampTooltipPosition(anchorRect, width, height, { gap = 6, margin = 8 } = {}) {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const leftEdge = Number(anchorRect?.left ?? 0);
    const rightEdge = Number(anchorRect?.right ?? (leftEdge + Number(anchorRect?.width ?? 0)));
    const widthValue = Number(anchorRect?.width ?? Math.max(0, rightEdge - leftEdge));
    const topEdge = Number(anchorRect?.top ?? 0);
    const bottomEdge = Number(anchorRect?.bottom ?? (topEdge + Number(anchorRect?.height ?? 0)));
    const maxLeft = Math.max(margin, vw - margin - width);
    const left = Math.min(Math.max(leftEdge + widthValue / 2 - width / 2, margin), maxLeft);
    const above = topEdge - gap - height;
    const below = bottomEdge + gap;
    let top;
    if (above >= margin) {
        top = above;
    } else if (below + height <= vh - margin) {
        top = below;
    } else {
        top = Math.max(margin, Math.min(above, vh - margin - height));
    }
    return { left, top };
}
