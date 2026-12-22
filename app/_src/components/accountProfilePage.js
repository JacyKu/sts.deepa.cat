'use client';

import React from 'react';
import Link from 'next/link';
import styles from '../styles/Account.module.css';
import { useSessionState } from './header';
import { useTranslation } from './useTranslation';
import { Page, Title, Muted, Card, Tabs } from './ui';
import AccountProfileSection from './accountProfileSection';

export default function AccountProfilePage() {
    const t = useTranslation();
    const session = useSessionState();

    if (!session.checked) {
        return (
            <Page variant="narrow" className={styles.settingsPage} data-page-motion-skeleton="">
                <div className={`${styles.sk} ${styles.skTitle}`} />
                <div className={styles.skTabRow}>
                    <div className={`${styles.sk} ${styles.skTab}`} />
                    <div className={`${styles.sk} ${styles.skTab}`} />
                    <div className={`${styles.sk} ${styles.skTab}`} />
                </div>
                <div className={`${styles.sk} ${styles.skCard}`} />
                <div className={`${styles.sk} ${styles.skCard}`} />
            </Page>
        );
    }

    return (
        <Page variant="narrow" className={styles.settingsPage}>
            <Title>{t('profile.settingsTitle')}</Title>
            <Tabs
                align="start"
                compact
                active="profile"
                label={t('account.navigation')}
                linkComponent={Link}
                tabs={[
                    { key: 'account', label: t('auth.myAccount'), href: '/account' },
                    { key: 'profile', label: t('profile.tab') },
                    { key: 'settings', label: t('settings.siteSettings'), href: '/settings' },
                ]}
            />
            {session.user ? (
                <AccountProfileSection />
            ) : (
                <Card as="section" className={styles.settingsCard}>
                    <h2 className={styles.cardTitle}>{t('profile.title')}</h2>
                    <Muted>
                        <a
                            href={`/api/auth/discord/login?next=${encodeURIComponent('/account/profile')}`}
                            className={styles.loginLink}
                        >
                            {t('auth.loginWithDiscord')}
                        </a>{' '}
                        {t('profile.account.loginToManage')}
                    </Muted>
                </Card>
            )}
        </Page>
    );
}
