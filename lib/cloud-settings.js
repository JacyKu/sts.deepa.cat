import { getDb } from './sts-builds.js';
import { isSyncableSettingKey } from '../app/_src/utils/syncableSettings.js';

// Optional per-account cloud copy of the site's user preferences. Off by
// default: a row only becomes enabled when the user turns cloud sync on in
// Settings. Turning it off clears the stored settings.
const db = getDb();

db.exec(`
  CREATE TABLE IF NOT EXISTS cloud_settings (
    user_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    settings_json TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

export const CLOUD_SETTINGS_BODY_LIMIT = 8 * 1024 * 1024;
const MAX_SETTINGS_JSON_BYTES = 7 * 1024 * 1024;
const MAX_SETTING_KEYS = 200;
const MAX_SETTING_KEY_LENGTH = 160;
const MAX_SETTING_VALUE_BYTES = 200 * 1024;

function parseSettings(json) {
    if (typeof json !== 'string') return {};
    try {
        const parsed = JSON.parse(json);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
        return {};
    }
}

export function getCloudSettings(userId) {
    if (!userId) return { enabled: false, settings: null, updatedAt: null };
    try {
        const row = db
            .prepare('SELECT enabled, settings_json, updated_at FROM cloud_settings WHERE user_id = ?')
            .get(userId);
        if (!row || !row.enabled) {
            return { enabled: false, settings: null, updatedAt: row ? row.updated_at || null : null };
        }
        return {
            enabled: true,
            settings: parseSettings(row.settings_json),
            updatedAt: row.updated_at || null,
        };
    } catch (error) {
        console.error('[cloud-settings] could not read settings:', error.message);
        return { enabled: false, settings: null, updatedAt: null };
    }
}

export function validateCloudSettings(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return { error: 'settings must be an object' };
    }
    const entries = Object.entries(input);
    if (entries.length > MAX_SETTING_KEYS) {
        return { error: 'too many settings' };
    }
    const clean = {};
    for (const [key, value] of entries) {
        if (typeof key !== 'string' || key.length > MAX_SETTING_KEY_LENGTH || !isSyncableSettingKey(key)) {
            return { error: 'invalid setting key' };
        }
        if (typeof value !== 'string') {
            return { error: 'invalid setting value' };
        }
        if (Buffer.byteLength(value, 'utf8') > MAX_SETTING_VALUE_BYTES) {
            return { error: 'setting value too large' };
        }
        clean[key] = value;
    }
    const json = JSON.stringify(clean);
    if (Buffer.byteLength(json, 'utf8') > MAX_SETTINGS_JSON_BYTES) {
        return { error: 'settings too large' };
    }
    return { settings: clean, json };
}

export function saveCloudSettings(userId, { enabled = false, settings = null } = {}) {
    if (!userId) return { error: 'not authenticated' };
    if (!enabled) {
        try {
            db.prepare(
                `INSERT INTO cloud_settings (user_id, enabled, settings_json, updated_at)
                 VALUES (?, 0, NULL, datetime('now'))
                 ON CONFLICT(user_id) DO UPDATE SET
                    enabled = 0, settings_json = NULL, updated_at = datetime('now')`
            ).run(userId);
        } catch (error) {
            console.error('[cloud-settings] could not disable settings:', error.message);
            return { error: 'save failed' };
        }
        return getCloudSettings(userId);
    }

    const validation = validateCloudSettings(settings);
    if (validation.error) return validation;
    try {
        db.prepare(
            `INSERT INTO cloud_settings (user_id, enabled, settings_json, updated_at)
             VALUES (?, 1, ?, datetime('now'))
             ON CONFLICT(user_id) DO UPDATE SET
                enabled = 1, settings_json = excluded.settings_json, updated_at = datetime('now')`
        ).run(userId, validation.json);
    } catch (error) {
        console.error('[cloud-settings] could not save settings:', error.message);
        return { error: 'save failed' };
    }
    return getCloudSettings(userId);
}
