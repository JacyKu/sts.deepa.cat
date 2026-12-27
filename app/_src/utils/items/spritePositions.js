import initialItemsheetPositions from '../../../../public/spritesheets/itemsheet-positions.json';
import minecraftPositions from '../../../../public/spritesheets/minecraft-positions.json';

// The bundled positions JSON is the build-time fallback. After a runtime
// texture upload the client fetches the fresh positions file (versioned) and
// swaps this map in before resolving the sprite map.
let itemsheetPositions = initialItemsheetPositions;

export function setItemsheetPositions(next) {
    if (next && typeof next === 'object' && !Array.isArray(next)) {
        itemsheetPositions = next;
    }
}

function hasOwn(map, key) {
    return Object.prototype.hasOwnProperty.call(map, key);
}

const LEGACY_TOKEN_SUFFIX = /_[0-9a-f]{8}$/;
function withoutLegacyHash(token) {
    return typeof token === 'string' ? token.replace(LEGACY_TOKEN_SUFFIX, '') : token;
}

function itemsheetPosition(token) {
    if (!token) return undefined;
    if (hasOwn(itemsheetPositions, token)) return itemsheetPositions[token];
    const legacy = withoutLegacyHash(token);
    return legacy !== token && hasOwn(itemsheetPositions, legacy) ? itemsheetPositions[legacy] : undefined;
}

function hasItemSpriteToken(token) {
    return Boolean(token) && itemsheetPosition(token) !== undefined;
}

function hasMinecraftSpriteKey(key) {
    return Boolean(key) && hasOwn(minecraftPositions, key);
}

export function hasSpriteClass(className) {
    if (!className) return false;
    return String(className)
        .split(/\s+/)
        .some((cls) => {
            if (cls.startsWith('monumenta-')) return hasItemSpriteToken(cls.slice('monumenta-'.length));
            if (cls.startsWith('minecraft-')) return hasMinecraftSpriteKey(cls.slice('minecraft-'.length));
            return false;
        });
}

// Sprite classes keep their names, but the per-token background-position rules
// come from compact JSON metadata and are applied inline instead of shipping a
// megabyte-scale stylesheet with thousands of single-declaration rules.
export function getSpriteStyle(className) {
    if (!className) return undefined;
    const classes = String(className).split(/\s+/);
    for (const cls of classes) {
        if (cls.startsWith('monumenta-')) {
            const pos = itemsheetPosition(cls.slice('monumenta-'.length));
            if (pos) return { backgroundPosition: `${pos[0]}px ${pos[1]}px` };
        } else if (cls.startsWith('minecraft-')) {
            const pos = minecraftPositions[cls.slice('minecraft-'.length)];
            if (pos) return { backgroundPosition: `${pos[0]}px ${pos[1]}px` };
        }
    }
    return undefined;
}
