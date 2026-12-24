import { updateRunestoneData } from './runestone-history.mjs';

// Fetches the Runestone card list from the Monumenta API, archives any
// differences against the stored snapshot into public/items/runestone-history.json
// and writes public/items/runestones.json. Also run by scripts/update-items.mjs.
//
//   node scripts/update-runestones.mjs             # fetch, archive, write
//   node scripts/update-runestones.mjs --dry-run   # fetch + diff only

const dryRun = process.argv.includes('--dry-run');

updateRunestoneData({ dryRun }).then(
    (summary) => {
        if (summary.baseline) console.log('Runestone baseline snapshot recorded.');
        else if (summary.total === 0) console.log('No Runestone changes detected.');
        else console.log(`Runestone update done (${summary.total} card(s) changed).`);
    },
    (err) => {
        console.error(err);
        process.exit(1);
    }
);
