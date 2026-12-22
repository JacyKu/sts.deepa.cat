export async function register() {
    // Runs once per server process. Backups need the Node runtime and must
    // not run during `next build` (NEXT_PHASE is set then).
    if (process.env.NEXT_RUNTIME !== 'nodejs') return;
    if (process.env.NEXT_PHASE === 'phase-production-build') return;
    try {
        const { startBackupScheduler } = await import('./lib/db-backup-scheduler.js');
        startBackupScheduler();
    } catch (error) {
        console.error('[db-backup] failed to start scheduler:', error);
    }
    try {
        const { startItemUpdateScheduler } = await import('./lib/item-update-scheduler.js');
        startItemUpdateScheduler();
    } catch (error) {
        console.error('[items-update] failed to start scheduler:', error);
    }
    // Purge builds whose 30-day restore window has expired. Runs once at boot
    // and every six hours so old soft-deleted rows never accumulate.
    try {
        const { purgeExpiredDeletedBuilds } = await import('./lib/sts-builds.js');
        const purge = () => {
            try {
                purgeExpiredDeletedBuilds();
            } catch (error) {
                console.error('[sts-builds] failed to purge deleted builds:', error);
            }
        };
        purge();
        const timer = setInterval(purge, 6 * 60 * 60 * 1000);
        timer.unref?.();
    } catch (error) {
        console.error('[sts-builds] failed to start deleted-build purge:', error);
    }

    // Purge saved decks whose 30-day restore window has expired.
    try {
        const { purgeExpiredDeletedDecks } = await import('./lib/sts-decks.js');
        const purge = () => {
            try {
                purgeExpiredDeletedDecks();
            } catch (error) {
                console.error('[sts-decks] failed to purge deleted decks:', error);
            }
        };
        purge();
        const timer = setInterval(purge, 6 * 60 * 60 * 1000);
        timer.unref?.();
    } catch (error) {
        console.error('[sts-decks] failed to start deleted-deck purge:', error);
    }

    // Purge soft-deleted custom items whose 30-day restore window expired.
    try {
        const { purgeExpiredDeletedCustomItems } = await import('./lib/sts-builds.js');
        const purge = () => {
            try {
                purgeExpiredDeletedCustomItems();
            } catch (error) {
                console.error('[sts-builds] failed to purge deleted custom items:', error);
            }
        };
        purge();
        const timer = setInterval(purge, 6 * 60 * 60 * 1000);
        timer.unref?.();
    } catch (error) {
        console.error('[sts-builds] failed to start deleted-custom-item purge:', error);
    }

    // Purge soft-deleted profiles whose 30-day restore window has expired.
    try {
        const { purgeExpiredDeletedProfiles } = await import('./lib/profiles.js');
        const purge = () => {
            try {
                purgeExpiredDeletedProfiles();
            } catch (error) {
                console.error('[profiles] failed to purge deleted profiles:', error);
            }
        };
        purge();
        const timer = setInterval(purge, 6 * 60 * 60 * 1000);
        timer.unref?.();
    } catch (error) {
        console.error('[profiles] failed to start deleted-profile purge:', error);
    }

    // Permanently remove accounts whose 30-day restore period has passed.
    try {
        const { purgeExpiredDeletedAccounts } = await import('./lib/account-controls.js');
        const purge = () => {
            try {
                purgeExpiredDeletedAccounts();
            } catch (error) {
                console.error('[accounts] failed to purge deleted accounts:', error);
            }
        };
        purge();
        const timer = setInterval(purge, 6 * 60 * 60 * 1000);
        timer.unref?.();
    } catch (error) {
        console.error('[accounts] failed to start deleted-account purge:', error);
    }

    // Keep the player-leaderboard snapshot fresh (daily; env override).
    try {
        const { ensureLeaderboardCache } = await import('./lib/leaderboard-cache.js');
        const ensure = () => {
            try {
                ensureLeaderboardCache();
            } catch (error) {
                console.error('[leaderboard-cache] failed to refresh:', error);
            }
        };
        ensure();
        const timer = setInterval(ensure, 6 * 60 * 60 * 1000);
        timer.unref?.();
    } catch (error) {
        console.error('[leaderboard-cache] failed to start scheduler:', error);
    }
}
