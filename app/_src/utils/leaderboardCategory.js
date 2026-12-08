// The Monumenta API uses compound category names (BonusDungeon,
// WoolDungeon, ...) as identifiers. They read badly in headings, so split
// the camel-case words for display while keeping the raw value for grouping.
export function formatCategory(category) {
    if (!category) return '';
    return category.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
}
