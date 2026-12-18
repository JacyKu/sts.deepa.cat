'use client';

import React from 'react';
import { Button, Card, ErrorText, Muted, Page, SuccessText, Title } from './ui';
import styles from '../styles/Account.module.css';
import { useTranslation } from './useTranslation';

// Confirmation page for the /sts link flow: the player ran the command in
// game, got a temp link, and landed here. If they're not logged in yet they
// log in with Discord first (the login flow returns them to this page), then
// confirm - which binds their Minecraft UUID to their Discord account.
export default function LinkConfirmPage({ code, pending, user, profile }) {
    const t = useTranslation();
    const [state, setState] = React.useState('idle');
    const [error, setError] = React.useState(null);
    const [replaceInfo, setReplaceInfo] = React.useState(null);

    const next = `/link/${code}`;

    function confirm(replace = false) {
        setState('working');
        setError(null);
        fetch('/api/v2/mod/link/confirm', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, replace }),
        })
            .then((r) => r.json().then((body) => (r.ok ? body : Promise.reject({ status: r.status, body }))))
            .then(() => setState('done'))
            .catch((e) => {
                if (e.status === 409 && e.body?.error === 'replace-required') {
                    setReplaceInfo({
                        requestedFrom: e.body.requestedFrom || null,
                        requestedAt: e.body.requestedAt || null,
                    });
                    setState('confirm-replace');
                } else if (e.status === 409) {
                    setError('auth.linkConfirm.alreadyLinked');
                    setState('idle');
                } else {
                    setError('auth.linkConfirm.invalid');
                    setState('idle');
                }
            });
    }

    if (!pending) {
        return (
            <Page variant="narrow">
                <Title>{t('auth.linkConfirm.title')}</Title>
                <Muted>{t('auth.linkConfirm.invalid')}</Muted>
            </Page>
        );
    }

    const requestedAt = pending.created_at ? new Date(`${pending.created_at}Z`.replace(' ', 'T')) : null;
    const requestedLabel =
        pending.request_ip || requestedAt
            ? [
                  pending.request_ip,
                  requestedAt && !Number.isNaN(requestedAt.getTime()) ? requestedAt.toLocaleString() : null,
              ]
                  .filter(Boolean)
                  .join(' · ')
            : null;

    return (
        <Page variant="narrow">
            <Title>{t('auth.linkConfirm.title')}</Title>
            <Card as="section" className={styles.card}>
                <div className={styles.row}>
                    <span className={styles.rowLabel}>{t('auth.linkConfirm.minecraftProfile')}</span>
                    {profile && profile.avatarUrl && (
                        <img className={styles.mcAvatar} src={profile.avatarUrl} alt="" width="32" height="32" />
                    )}
                    <code className={styles.uuid}>{profile && profile.name ? profile.name : pending.uuid}</code>
                    {profile && profile.name && <span className={styles.uuidMuted}>({pending.uuid})</span>}
                </div>
                {user && (
                    <div className={styles.row}>
                        <span className={styles.rowLabel}>{t('auth.linkConfirm.discordAccount')}</span>
                        <span className={styles.rowValue}>{user.globalName || user.username}</span>
                    </div>
                )}
                {requestedLabel && (
                    <div className={styles.row}>
                        <span className={styles.rowLabel}>{t('auth.linkConfirm.requestedFrom')}</span>
                        <span className={styles.rowValue}>{requestedLabel}</span>
                    </div>
                )}

                {state === 'done' ? (
                    <SuccessText>
                        {t('auth.linkConfirm.linked')}{' '}
                        <a className={styles.loginLink} href="/account">
                            {t('auth.linkConfirm.manageLinkedProfiles')}
                        </a>
                    </SuccessText>
                ) : !user ? (
                    <Muted>
                        <a
                            className={styles.loginLink}
                            href={`/api/auth/discord/login?next=${encodeURIComponent(next)}`}
                        >
                            {t('auth.loginWithDiscord')}
                        </a>{' '}
                        {t('auth.linkConfirm.confirmOwnership')}
                    </Muted>
                ) : state === 'confirm-replace' ? (
                    <div>
                        <ErrorText>
                            {t('auth.linkConfirm.replaceWarning')}
                            {replaceInfo?.requestedFrom ? ` (${replaceInfo.requestedFrom})` : ''}
                        </ErrorText>
                        <Button
                            type="button"
                            variant="primary"
                            className={styles.confirmButton}
                            onClick={() => confirm(true)}
                            disabled={state === 'working'}
                        >
                            {t('auth.linkConfirm.replaceDevice')}
                        </Button>
                    </div>
                ) : (
                    <div>
                        {error && (
                            <ErrorText>
                                {t(error)}{' '}
                                {error === 'auth.linkConfirm.alreadyLinked' && (
                                    <a className={styles.loginLink} href="/account">
                                        {t('auth.linkConfirm.manageProfiles')}
                                    </a>
                                )}
                            </ErrorText>
                        )}
                        <Button
                            type="button"
                            variant="primary"
                            className={styles.confirmButton}
                            onClick={() => confirm(false)}
                            disabled={state === 'working'}
                        >
                            {state === 'working' ? t('auth.linkConfirm.linking') : t('auth.linkConfirm.confirm')}
                        </Button>
                    </div>
                )}
            </Card>
        </Page>
    );
}
