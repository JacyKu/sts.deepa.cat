// Helpers for rendering the Runestone card change history. The history file
// stores complete before/after cards for every recorded run, so the changes
// page only needs that archive (plus the existing runestone art thumbnails).

const MANA_TOKEN_NAMES = {
    A: 'Air',
    D: 'Dark',
    E: 'Earth',
    F: 'Fire',
    L: 'Light',
    W: 'Water',
};

function normalizeText(value) {
    return String(value ?? '')
        .replace(/\r\n/g, '\n')
        .replace(/\n{2,}/g, '\n')
        .trim();
}

function formatDescription(value) {
    return normalizeText(value).replace(/\{([^}]+)\}/g, (_, token) => {
        if (/^\d+$/.test(token)) return `${token} Nihilo`;
        return MANA_TOKEN_NAMES[token] || token;
    });
}

function formatValue(value) {
    if (value == null) return '';
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return String(value);
}

const FIELD_DEFS = [
    ['name', 'Name'],
    ['description', 'Description', formatDescription],
    ['cost', 'Mana cost'],
    ['power', 'Power'],
    ['health', 'Health'],
    ['type', 'Type'],
    ['tier', 'Tier'],
    ['rarity', 'Rarity'],
    ['species', 'Species'],
    ['obtainable', 'Obtainable'],
];

// Returns side-by-side diff lines for one changed card.
export function runestoneDiffLines(before, after) {
    const oldCard = before && typeof before === 'object' ? before : {};
    const newCard = after && typeof after === 'object' ? after : {};
    const lines = [];
    for (const [field, label, formatter] of FIELD_DEFS) {
        const format = formatter || formatValue;
        const oldValue = format(oldCard[field]);
        const freshValue = format(newCard[field]);
        if (oldValue === freshValue) continue;
        lines.push({
            key: `runestone-${field}`,
            field,
            label,
            kind: 'changed',
            old: oldValue,
            fresh: freshValue,
        });
    }
    return lines;
}

// Turns the stored history runs into display-ready groups with counts and
// visible field diffs. Runs with no visible changes are dropped.
export function buildRunestoneRunGroups(history) {
    const runs = Array.isArray(history && history.runs) ? history.runs : [];
    return runs
        .map((run) => {
            const cards = run && run.cards && typeof run.cards === 'object' ? run.cards : {};
            const added = Array.isArray(cards.added) ? cards.added : [];
            const removed = Array.isArray(cards.removed) ? cards.removed : [];
            const changed = (Array.isArray(cards.changed) ? cards.changed : [])
                .map((change) => {
                    if (!change || typeof change !== 'object') return null;
                    const before = change.before && typeof change.before === 'object' ? change.before : {};
                    const after = change.after && typeof change.after === 'object' ? change.after : {};
                    const lines = runestoneDiffLines(before, after);
                    if (lines.length === 0) return null;
                    const id = change.id ?? after.id ?? before.id;
                    return {
                        id,
                        name: after.name || before.name || `#${id}`,
                        before,
                        after,
                        lines,
                    };
                })
                .filter(Boolean);
            return {
                at: run.at,
                added,
                changed,
                removed,
                addedCount: added.length,
                changedCount: changed.length,
                removedCount: removed.length,
            };
        })
        .filter((run) => run.addedCount + run.changedCount + run.removedCount > 0);
}
