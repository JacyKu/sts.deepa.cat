'use client';

// Client-side data view for the Runestone changes page. The heavy page is
// code-split with next/dynamic so it is not part of the route's first-load
// bundle; it only mounts once the history archive has arrived.
import dynamic from 'next/dynamic';
import RunestoneChangesSkeleton from './runestones/runestoneChangesSkeleton';
import DataLoadError from './dataLoadError';
import { useRunestoneChangesData } from '../utils/siteDataClient';

const RunestoneChangesPage = dynamic(() => import('./runestones/runestoneChangesPage'), {
    ssr: false,
    loading: () => <RunestoneChangesSkeleton />,
});

export function RunestoneChangesDataView({ runestoneHistoryVersion }) {
    const { history, error, loaded } = useRunestoneChangesData({ runestoneHistoryVersion });
    if (error) return <DataLoadError message={error} />;
    if (!loaded) return <RunestoneChangesSkeleton />;
    return <RunestoneChangesPage history={history} />;
}
