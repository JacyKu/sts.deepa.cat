'use client';

import React from 'react';
import styles from '../styles/Account.module.css';
import { useTranslation } from './useTranslation';
import { Page, Title, Muted, ErrorText, Button, Card } from './ui';

export default function AccountRestoreView({ recovery }) {
    const t = useTranslation();
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(null);
    const restoreUntil = typeof recovery.restoreUntil === 'string' ? recovery.restoreUntil.slice(0, 10) : '';

    function restoreAccount() {
        setBusy(true);
        setError(null);
        fetch('/api/v2/account/restore', { method: 'POST' })
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then(() => {
                window.location.href = '/account';
            })
            .catch((err) => {
                setError(
                    err && String(err.message).includes('410') ? t('account.restoreExpired') : t('account.restoreError')
                );
            })
            .finally(() => setBusy(false));
    }

    function signOut() {
        fetch('/api/auth/logout', { method: 'POST' })
            .catch(() => {})
            .finally(() => {
                window.location.href = '/';
            });
    }

    return (
        <Page variant="narrow" className={styles.settingsPage}>
            <Title>{t('account.restoreTitle')}</Title>
            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('account.restoreCardTitle')}</h2>
                <Muted>{t('account.restoreDescription')}</Muted>
                {recovery.restoreExpired ? (
                    <ErrorText>{t('account.restoreExpired')}</ErrorText>
                ) : restoreUntil ? (
                    <Muted>{t('account.restoreUntil').replace('{date}', restoreUntil)}</Muted>
                ) : null}
                {error && <ErrorText>{error}</ErrorText>}
                <div className={styles.profileActions}>
                    {!recovery.restoreExpired && (
                        <Button onClick={restoreAccount} disabled={busy}>
                            {busy ? t('account.restoring') : t('account.restore')}
                        </Button>
                    )}
                    <Button variant="ghost" onClick={signOut}>
                        {t('header.signOut')}
                    </Button>
                </div>
            </Card>
        </Page>
    );
}
