'use client';

import React from 'react';
import { useSessionState } from './header';
import {
    CLOUD_SETTINGS_EVENT,
    applySyncableSettings,
    collectSyncableSettings,
    isSyncableSettingKey,
} from '../utils/syncableSettings';

const DEFAULT_CONTEXT = {
    user: null,
    checked: false,
    ready: false,
    enabled: false,
    saving: false,
    error: null,
    updatedAt: null,
    setEnabled: async () => {},
};

const CloudSettingsContext = React.createContext(DEFAULT_CONTEXT);

// Same-tab localStorage changes do not fire the browser's `storage` event, so
// wrap the Storage methods once to notify the sync provider about preference
// changes made anywhere in the app.
function patchStorageForCloudSync() {
    if (typeof window === 'undefined' || !window.Storage || !window.Storage.prototype) return;
    const proto = window.Storage.prototype;
    if (proto.__stsCloudSettingsPatched) return;
    try {
        const originalSetItem = proto.setItem;
        const originalRemoveItem = proto.removeItem;
        proto.setItem = function patchedSetItem(key, value) {
            originalSetItem.call(this, key, value);
            try {
                if (this === window.localStorage && isSyncableSettingKey(key)) {
                    window.dispatchEvent(new CustomEvent(CLOUD_SETTINGS_EVENT, { detail: { key } }));
                }
            } catch (e) {
                // Storage or CustomEvent unavailable; syncing is best effort.
            }
        };
        proto.removeItem = function patchedRemoveItem(key) {
            originalRemoveItem.call(this, key);
            try {
                if (this === window.localStorage && isSyncableSettingKey(key)) {
                    window.dispatchEvent(new CustomEvent(CLOUD_SETTINGS_EVENT, { detail: { key } }));
                }
            } catch (e) {
                // ignore
            }
        };
        proto.__stsCloudSettingsPatched = true;
    } catch (e) {
        // Prototype not writable; cloud sync of live changes may be limited.
    }
}

export function CloudSettingsProvider({ children }) {
    const session = useSessionState();
    const user = session.user;
    const checked = session.checked;
    const [state, setState] = React.useState({
        ready: false,
        enabled: false,
        saving: false,
        error: null,
        updatedAt: null,
    });
    const stateRef = React.useRef(state);
    stateRef.current = state;
    const userRef = React.useRef(user);
    userRef.current = user;
    const applyingRef = React.useRef(false);
    const timerRef = React.useRef(null);
    const requestSeqRef = React.useRef(0);
    const saveChainRef = React.useRef(Promise.resolve());

    React.useEffect(() => {
        patchStorageForCloudSync();
    }, []);

    function clearUploadTimer() {
        if (timerRef.current) {
            window.clearTimeout(timerRef.current);
            timerRef.current = null;
        }
    }

    function queueSave(userId, payload) {
        const run = saveChainRef.current.then(async () => {
            const response = await fetch('/api/v2/account/settings', {
                method: 'PUT',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) {
                throw new Error((data && data.error) || `HTTP ${response.status}`);
            }
            return data;
        });
        saveChainRef.current = run.catch(() => {});
        return run;
    }

    // Load the account's cloud settings once per signed-in session.
    React.useEffect(() => {
        if (!checked) return undefined;
        clearUploadTimer();
        const seq = ++requestSeqRef.current;
        if (!user) {
            setState({ ready: true, enabled: false, saving: false, error: null, updatedAt: null });
            return undefined;
        }
        let cancelled = false;
        setState((prev) => ({ ...prev, ready: false, error: null }));
        fetch('/api/v2/account/settings', { credentials: 'same-origin', cache: 'no-store' })
            .then(async (response) => {
                const data = await response.json().catch(() => null);
                if (!response.ok || !data) throw new Error((data && data.error) || `HTTP ${response.status}`);
                return data;
            })
            .then((data) => {
                if (cancelled || seq !== requestSeqRef.current) return;
                if (data.enabled && data.settings && typeof data.settings === 'object') {
                    const before = JSON.stringify(collectSyncableSettings());
                    applyingRef.current = true;
                    try {
                        applySyncableSettings(data.settings);
                    } finally {
                        applyingRef.current = false;
                    }
                    const after = JSON.stringify(collectSyncableSettings());
                    if (before !== after) {
                        // Reload so theme boot scripts and preference providers
                        // pick up the synced values cleanly.
                        window.location.reload();
                        return;
                    }
                    setState({
                        ready: true,
                        enabled: true,
                        saving: false,
                        error: null,
                        updatedAt: data.updatedAt || null,
                    });
                } else {
                    setState({
                        ready: true,
                        enabled: false,
                        saving: false,
                        error: null,
                        updatedAt: data.updatedAt || null,
                    });
                }
            })
            .catch(() => {
                if (cancelled || seq !== requestSeqRef.current) return;
                setState((prev) => ({
                    ...prev,
                    ready: true,
                    saving: false,
                    error: 'load',
                }));
            });
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [checked, user && user.id]);

    // While sync is enabled, debounce preference changes into one PUT.
    React.useEffect(() => {
        if (!checked || !user || !state.ready || !state.enabled) return undefined;
        let cancelled = false;
        const userId = user.id;

        function uploadCurrent() {
            if (cancelled || applyingRef.current) return;
            if (userRef.current && userRef.current.id !== userId) return;
            setState((prev) => ({ ...prev, saving: true }));
            queueSave(userId, { enabled: true, settings: collectSyncableSettings() })
                .then((data) => {
                    if (cancelled || !userRef.current || userRef.current.id !== userId) return;
                    setState((prev) => ({
                        ...prev,
                        saving: false,
                        error: null,
                        updatedAt: data.updatedAt || prev.updatedAt,
                    }));
                })
                .catch(() => {
                    if (cancelled || !userRef.current || userRef.current.id !== userId) return;
                    setState((prev) => ({ ...prev, saving: false, error: 'sync' }));
                });
        }

        function scheduleUpload() {
            if (applyingRef.current) return;
            clearUploadTimer();
            timerRef.current = window.setTimeout(() => {
                timerRef.current = null;
                uploadCurrent();
            }, 450);
        }

        function onSettingsChange(event) {
            const key = event && event.detail ? event.detail.key : null;
            if (key && !isSyncableSettingKey(key)) return;
            scheduleUpload();
        }

        function onStorage(event) {
            if (event.key !== null && !isSyncableSettingKey(event.key)) return;
            scheduleUpload();
        }

        window.addEventListener(CLOUD_SETTINGS_EVENT, onSettingsChange);
        window.addEventListener('storage', onStorage);
        return () => {
            cancelled = true;
            window.removeEventListener(CLOUD_SETTINGS_EVENT, onSettingsChange);
            window.removeEventListener('storage', onStorage);
            clearUploadTimer();
        };
    }, [checked, user && user.id, state.ready, state.enabled]);

    React.useEffect(() => {
        return () => clearUploadTimer();
    }, []);

    const setEnabled = React.useCallback(async (next) => {
        const currentUser = userRef.current;
        if (!currentUser) return;
        const userId = currentUser.id;
        clearUploadTimer();
        setState((prev) => ({ ...prev, saving: true, error: null }));
        try {
            const payload = next
                ? { enabled: true, settings: collectSyncableSettings() }
                : { enabled: false };
            const data = await queueSave(userId, payload);
            if (!userRef.current || userRef.current.id !== userId) return;
            setState({
                ready: true,
                enabled: Boolean(data.enabled),
                saving: false,
                error: null,
                updatedAt: data.updatedAt || null,
            });
        } catch (e) {
            if (!userRef.current || userRef.current.id !== userId) return;
            setState((prev) => ({ ...prev, saving: false, error: 'sync' }));
        }
    }, []);

    const value = React.useMemo(
        () => ({
            user,
            checked,
            ready: state.ready,
            enabled: state.enabled,
            saving: state.saving,
            error: state.error,
            updatedAt: state.updatedAt,
            setEnabled,
        }),
        [user, checked, state.ready, state.enabled, state.saving, state.error, state.updatedAt, setEnabled]
    );

    return <CloudSettingsContext.Provider value={value}>{children}</CloudSettingsContext.Provider>;
}

export function useCloudSettings() {
    return React.useContext(CloudSettingsContext);
}
