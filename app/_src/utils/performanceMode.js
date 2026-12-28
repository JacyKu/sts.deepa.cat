// Automatic low-resource performance handling. The same rules run in the
// pre-paint boot script (buildPerformanceBootScript) and after hydration so a
// slow device never renders expensive effects first and then switches off.

export const LOW_RESOURCE_KEY = 'lowResource';
export const PERFORMANCE_AUTO_KEY = 'performanceAuto';

export function detectPerformanceProfile() {
    if (typeof navigator === 'undefined') {
        return { low: false, reasons: [], cores: 0, memory: 0, saveData: false, effectiveType: '' };
    }
    const cores = Number(navigator.hardwareConcurrency) || 0;
    const memory = Number(navigator.deviceMemory) || 0;
    const connection =
        navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
    const saveData = Boolean(connection && connection.saveData);
    const effectiveType =
        connection && connection.effectiveType ? String(connection.effectiveType) : '';

    const reasons = [];
    if (cores > 0 && cores <= 2) reasons.push('cores');
    if (memory > 0 && memory <= 2) reasons.push('memory');
    if (cores > 0 && memory > 0 && cores <= 4 && memory <= 4) reasons.push('hardware');
    if (saveData) reasons.push('save-data');
    if (effectiveType === 'slow-2g' || effectiveType === '2g') reasons.push('network');

    return {
        low: reasons.length > 0,
        reasons,
        cores,
        memory,
        saveData,
        effectiveType,
    };
}

export function readPerformancePreferences() {
    let raw = null;
    let autoRaw = null;
    try {
        raw = localStorage.getItem(LOW_RESOURCE_KEY);
        autoRaw = localStorage.getItem(PERFORMANCE_AUTO_KEY);
    } catch (e) {}
    const manual = raw === 'true' ? true : raw === 'false' ? false : null;
    // Fresh visitors use automatic detection. An older manual lowResource
    // choice without performanceAuto keeps behaving as a manual override.
    const auto = autoRaw === null ? raw === null : autoRaw !== 'false';
    return { manual, auto };
}

export function resolvePerformanceState({
    manual = null,
    auto = true,
    profile = null,
    runtimeLow = false,
} = {}) {
    const nextProfile = profile || detectPerformanceProfile();
    const detectedLow = Boolean(nextProfile.low);
    const lowRes = Boolean(manual === true || (auto && (detectedLow || runtimeLow)));
    let reason = 'manual';
    if (manual === true) {
        reason = 'manual';
    } else if (manual === false && !auto) {
        reason = 'manual';
    } else if (auto && detectedLow) {
        reason = nextProfile.reasons[0] || 'detected';
    } else if (auto && runtimeLow) {
        reason = 'runtime';
    } else if (auto) {
        reason = 'auto';
    }
    return {
        lowRes,
        auto: Boolean(auto),
        manual,
        detectedLow,
        runtimeLow: Boolean(runtimeLow && auto),
        profile: nextProfile,
        reason,
    };
}

export function applyPerformanceState(root, lowRes, auto) {
    if (!root) return;
    const low = Boolean(lowRes);
    const isAuto = Boolean(auto);
    root.classList.toggle('low-res', low);
    root.setAttribute('data-performance', low ? 'low' : isAuto ? 'auto' : 'high');
    root.setAttribute('data-performance-auto', isAuto ? 'on' : 'off');
}

export function buildPerformanceBootScript() {
    return `(function () {
    try {
        var root = document.documentElement;
        var raw = null;
        var autoRaw = null;
        try {
            raw = localStorage.getItem('${LOW_RESOURCE_KEY}');
            autoRaw = localStorage.getItem('${PERFORMANCE_AUTO_KEY}');
        } catch (e) {}
        var auto = autoRaw === null ? raw === null : autoRaw !== 'false';
        var manual = raw === 'true';
        var nav = window.navigator || {};
        var cores = Number(nav.hardwareConcurrency) || 0;
        var memory = Number(nav.deviceMemory) || 0;
        var conn = nav.connection || nav.mozConnection || nav.webkitConnection;
        var saveData = !!(conn && conn.saveData);
        var slowNet = !!(conn && (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g'));
        var detected = (cores > 0 && cores <= 2) || (memory > 0 && memory <= 2) ||
            (cores > 0 && memory > 0 && cores <= 4 && memory <= 4) || saveData || slowNet;
        var low = manual || (auto && detected);
        root.classList.toggle('low-res', low);
        root.setAttribute('data-performance', low ? 'low' : (auto ? 'auto' : 'high'));
        root.setAttribute('data-performance-auto', auto ? 'on' : 'off');
    } catch (e) {}
})();`;
}

// One-shot frame-time sampling after startup. If many frames are missing
// budget, report back so automatic mode can drop to low-resource mode.
export function monitorFramePerformance(onJank) {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
        return () => {};
    }

    let cancelled = false;
    let raf = 0;
    let sampleTimer = 0;
    let startTimer = 0;
    let last = 0;
    let frames = 0;
    let slowFrames = 0;
    let verySlowFrames = 0;
    const SAMPLE_FRAMES = 72;

    const cleanup = () => {
        cancelled = true;
        if (sampleTimer) window.clearTimeout(sampleTimer);
        if (startTimer) window.clearTimeout(startTimer);
        if (raf) window.cancelAnimationFrame(raf);
    };

    const sample = (now) => {
        if (cancelled) return;
        if (document.visibilityState !== 'visible') {
            cleanup();
            return;
        }
        if (last) {
            const delta = now - last;
            frames += 1;
            if (delta > 45) slowFrames += 1;
            if (delta > 100) verySlowFrames += 1;
            if (frames >= SAMPLE_FRAMES) {
                const struggling = slowFrames >= 16 || verySlowFrames >= 7;
                cleanup();
                if (struggling && typeof onJank === 'function') onJank();
                return;
            }
        }
        last = now;
        raf = window.requestAnimationFrame(sample);
    };

    startTimer = window.setTimeout(() => {
        startTimer = 0;
        if (cancelled) return;
        if (document.visibilityState !== 'visible') {
            cleanup();
            return;
        }
        last = 0;
        raf = window.requestAnimationFrame(sample);
    }, 1800);

    // Never leave a sample running forever if requestAnimationFrame is throttled.
    sampleTimer = window.setTimeout(() => {
        if (!cancelled && frames >= 8) {
            const struggling = slowFrames >= Math.max(3, frames * 0.22) || verySlowFrames >= 5;
            cleanup();
            if (struggling && typeof onJank === 'function') onJank();
        } else {
            cleanup();
        }
    }, 7000);

    return cleanup;
}
