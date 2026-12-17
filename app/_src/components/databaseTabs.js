'use client';

// Four tab switchers for the site's paired pages: Builds / Custom items on the
// public database pages, My Builds / My Favourites / My Items on the account
// pages, API / Class changes on the changes pages, and Boards / Players on the
// leaderboards pages. All share the same tab styling.
import React from 'react';
import Link from 'next/link';
import styles from '../styles/DatabaseTabs.module.css';
import { getStsBase } from '../utils/base';
import { useTranslation } from './useTranslation';

function Tabs({ active, tabs, className = '', label }) {
    return (
        <div className={`${styles.dbTabs}${className ? ' ' + className : ''}`} role="tablist" aria-label={label}>
            {tabs.map((tab) => (
                <Link
                    key={tab.key}
                    href={tab.href}
                    role="tab"
                    aria-selected={active === tab.key}
                    className={`${styles.dbTab}${active === tab.key ? ' ' + styles.dbTabActive : ''}`}
                >
                    {tab.label}
                </Link>
            ))}
        </div>
    );
}

export default function DatabaseTabs({ active, tabs, className }) {
    const t = useTranslation();
    const base = getStsBase();
    return (
        <Tabs
            active={active}
            className={className}
            label={t('database.tabs.sections')}
            tabs={
                tabs || [
                    { key: 'builds', label: t('database.tabs.builds'), href: `${base}/database` },
                    {
                        key: 'custom-items',
                        label: t('database.tabs.customItems'),
                        href: `${base}/database/custom-items`,
                    },
                ]
            }
        />
    );
}

export function MyPagesTabs({ active, className, extraTabs = [] }) {
    const t = useTranslation();
    const base = getStsBase();
    return (
        <Tabs
            active={active}
            className={className}
            label={t('database.tabs.myPages')}
            tabs={[
                { key: 'builds', label: t('builds.title'), href: `${base}/builds` },
                { key: 'favourites', label: t('auth.myFavourites'), href: `${base}/builds/favourites` },
                { key: 'custom-items', label: t('auth.myItems'), href: `${base}/custom-items` },
                ...extraTabs,
            ]}
        />
    );
}

export function ChangesTabs({ active, className }) {
    const t = useTranslation();
    const base = getStsBase();
    return (
        <Tabs
            active={active}
            className={className}
            label={t('changes.tabs.sections')}
            tabs={[
                { key: 'api', label: t('items.changes.title'), href: `${base}/items/changes` },
                { key: 'classes', label: t('classes.changes.title'), href: `${base}/classes/changes` },
            ]}
        />
    );
}

export function LeaderboardTabs({ active, className }) {
    const t = useTranslation();
    const base = getStsBase();
    return (
        <Tabs
            active={active}
            className={className}
            label={t('leaderboards.tabs.label')}
            tabs={[
                { key: 'boards', label: t('leaderboards.tabs.boards'), href: `${base}/leaderboards` },
                {
                    key: 'players',
                    label: t('leaderboards.tabs.players'),
                    href: `${base}/leaderboards/players`,
                },
            ]}
        />
    );
}
