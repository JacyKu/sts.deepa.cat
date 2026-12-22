// Discord's CDN resizes avatars through the `size` query parameter (powers of
// two up to 1024). Animated avatar hashes start with `a_` and need the `.gif`
// extension; requesting `.png` only returns a single still frame.
export const DISCORD_AVATAR_SIZE = 256;

export function buildDiscordAvatarUrl(userId, avatar, size = DISCORD_AVATAR_SIZE) {
    if (!userId || !avatar || typeof avatar !== 'string') return null;
    const extension = avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${userId}/${avatar}.${extension}?size=${size}`;
}

// Author avatars are either a Discord hash, an absolute URL (Minecraft head),
// or a site-relative URL (uploaded picture).
export function resolveAvatarUrl(userId, avatar, size = DISCORD_AVATAR_SIZE) {
    if (!avatar || typeof avatar !== 'string') return null;
    if (avatar.startsWith('http') || avatar.startsWith('/')) return avatar;
    return buildDiscordAvatarUrl(userId, avatar, size);
}
