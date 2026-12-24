'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import styles from '../styles/NotificationsBar.module.css';
import { useTranslation } from './useTranslation';
import MarkdownText from './markdownText';

// Site-wide announcements, posted by the site owner through the Discord bot
// (/notify - see apps/discord-bot) or moderators. Rendered as a full-width
// bar under the top nav; the type (info/warning/error) picks the color.
// Notifications are fetched when a page loads (no persistent stream).
// Dismissal is remembered per browser (localStorage); creating/removing
// notifications never happens from the client.
const STORAGE_KEY = 'sts-dismissed-notifications';
const TYPE_CLASS = { info: styles.info, warning: styles.warning, error: styles.error };

function readDismissed() {
    try {
        const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        return new Set(Array.isArray(parsed) ? parsed : []);
    } catch (e) {
        return new Set();
    }
}

export default function NotificationsBar() {
    const t = useTranslation();
    const pathname = usePathname();
    const [notifications, setNotifications] = React.useState(null);
    const [dismissed, setDismissed] = React.useState(null);

    React.useEffect(() => {
        // Load the announcements for each page view; refreshing or navigating
        // picks up changes without keeping a live connection open.
        let cancelled = false;
        fetch('/api/v2/notifications', { cache: 'no-store' })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                if (!cancelled && data && Array.isArray(data.notifications)) {
                    setNotifications(data.notifications);
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [pathname]);

    React.useEffect(() => {
        setDismissed(readDismissed());
    }, []);

    if (!notifications || !dismissed || notifications.length === 0) return null;

    const visible = notifications.filter((n) => !dismissed.has(n.id));
    if (visible.length === 0) return null;

    function dismiss(id) {
        const next = readDismissed();
        next.add(id);
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
        } catch (e) {
            // storage unavailable; dismiss for this page view only
        }
        setDismissed(next);
    }

    return (
        <div className={styles.list}>
            {visible.map((n) => (
                <div key={n.id} className={`${styles.banner} ${TYPE_CLASS[n.type] || styles.info}`} role="status">
                    <div className={styles.message}>
                        <MarkdownText text={n.message} />
                    </div>
                    <button
                        type="button"
                        className={styles.dismiss}
                        onClick={() => dismiss(n.id)}
                        title={t('common.dismiss')}
                    >
                        &times;
                    </button>
                </div>
            ))}
        </div>
    );
}
