import { NextResponse } from 'next/server';
import {
    getItemUpdateStatus,
    startItemUpdate,
    getUpdateSchedule,
    getNextRunAt,
    setUpdateSchedule,
} from '../../../../../lib/item-update-scheduler';
import { getLatestDataRuns } from '../../../../../lib/update-runs';
import { limitRequest } from '../../../../../lib/rate-limit';
import { requireModerator } from '../../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';

// Moderator-triggered item data refresh: the same run the weekly scheduler
// performs (fetch items/skills from the Monumenta API, rewrite public/items).
// Only one run happens at a time; the moderation panel polls GET for progress
// and the last run's result/output. `latest` carries the most recent recorded
// run of both archives (item-history.json / class-history.json), which is the
// source of truth across server restarts. `schedule`/`nextRunAt` describe the
// weekly auto-update time, which moderators can change with PATCH.
export const dynamic = 'force-dynamic';

export async function GET() {
    const { error } = await requireModerator();
    if (error) return error;
    return NextResponse.json({
        status: getItemUpdateStatus(),
        latest: getLatestDataRuns(),
        schedule: getUpdateSchedule(),
        nextRunAt: getNextRunAt(),
    });
}

export async function PATCH(request) {
    const { error } = await requireModerator();
    if (error) return error;
    if (bodyTooLarge(request)) return tooLargeJson();
    const body = await request.json().catch(() => null);
    const schedule = setUpdateSchedule({ day: body?.day, hour: body?.hour });
    if (!schedule) {
        return NextResponse.json({ error: 'day must be 0-6 and hour 0-23' }, { status: 400 });
    }
    return NextResponse.json({ schedule, nextRunAt: getNextRunAt() });
}

export async function POST(request) {
    const { user, error } = await requireModerator();
    if (error) return error;

    // The data only changes weekly, so a handful of manual refreshes per
    // window is plenty; the run lock below stops overlapping runs anyway.
    const limited = limitRequest({
        request,
        user,
        bucket: 'items-update',
        limit: 5,
        windowMs: 10 * 60 * 1000,
        hint: 'The item data changes at most weekly; wait a few minutes before refreshing again.',
    });
    if (limited) return limited;

    const actor = user.globalName || user.username || user.id;
    if (!startItemUpdate({ actor })) {
        return NextResponse.json(
            { error: 'an item update is already running', status: getItemUpdateStatus() },
            { status: 409 }
        );
    }
    return NextResponse.json({ status: getItemUpdateStatus() }, { status: 202 });
}
