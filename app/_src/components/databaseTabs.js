'use client';

// Four tab switchers for the site's paired pages: Builds / Custom items on the
// public database pages, My Builds / My Decks / My Items / My Favourites /
// Recently deleted on the account pages, API / Class / Runestone changes on the
// changes pages, and Boards / Players on the leaderboards pages. All share the
// same tab styling.
import React from 'react';
import Link from 'next/link';
import { Tabs } from './ui';
import { getStsBase } from '../utils/base';
import { useTranslation } from './useTranslation';

export default function DatabaseTabs({ active, tabs, className }) {
    const t = useTranslation();
    const base = getStsBase();
    return (
        <Tabs
            active={active}
            className={className}
            label={t('database.tabs.sections')}
            linkComponent={Link}
            tabs={
                tabs || [
                    { key: 'builds', label: t('database.tabs.builds'), href: `${base}/database` },
                    {
                        key: 'custom-items',
                        label: t('database.tabs.customItems'),
                        href: `${base}/database/custom-items`,
                    },
                    {
                        key: 'decks',
                        label: t('database.tabs.decks'),
                        href: `${base}/database/decks`,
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
            linkComponent={Link}
            tabs={[
                { key: 'builds', label: t('builds.title'), href: `${base}/builds` },
                { key: 'decks', label: t('auth.myDecks'), href: `${base}/decks` },
                { key: 'custom-items', label: t('auth.myItems'), href: `${base}/custom-items` },
                { key: 'favourites', label: t('auth.myFavourites'), href: `${base}/builds/favourites` },
                { key: 'deleted', label: t('builds.deletedLink'), href: `${base}/deleted` },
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
            linkComponent={Link}
            tabs={[
                { key: 'api', label: t('items.changes.title'), href: `${base}/items/changes` },
                { key: 'classes', label: t('classes.changes.title'), href: `${base}/classes/changes` },
                {
                    key: 'runestones',
                    label: t('runestones.changes.title'),
                    href: `${base}/runestones/changes`,
                },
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
            linkComponent={Link}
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
