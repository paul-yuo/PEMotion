/**
 * PEMotion Avatar Utility Functions & Cache Constants
 */

export const AVATAR_CACHE_KEY_PREFIX = '@pemotion/avatar_cache_v1:';

/**
 * Returns the standard cache key for a given user ID.
 */
export function getAvatarCacheKey(userId: string): string {
  return `${AVATAR_CACHE_KEY_PREFIX}${userId}`;
}

/**
 * Generates a timestamped cloud storage file path for user avatar.
 */
export function formatAvatarStoragePath(
  userId: string,
  timestamp: number = Date.now()
): string {
  return `${userId}/avatar_${timestamp}.jpg`;
}

/**
 * Formats a public Supabase Storage URL for a given bucket and file path.
 */
export function buildAvatarPublicUrl(
  supabaseUrl: string,
  filePath: string,
  bucket: string = 'avatars'
): string {
  const cleanBase = supabaseUrl.replace(/\/+$/, '');
  const cleanPath = filePath.replace(/^\/+/, '');
  return `${cleanBase}/storage/v1/object/public/${bucket}/${cleanPath}`;
}

/**
 * Determines whether to render an image URL or fall back to initials.
 * Prioritizes active avatar URL, then local cached avatar URI, then initials.
 */
export function resolveDisplayAvatar(
  avatarUrl: string | null | undefined,
  cachedUrl: string | null | undefined,
  initials: string
): { type: 'image' | 'initials'; uri?: string; initials: string } {
  const resolvedUri = (avatarUrl || cachedUrl || '').trim();
  if (resolvedUri) {
    return {
      type: 'image',
      uri: resolvedUri,
      initials: (initials || 'PE').toUpperCase(),
    };
  }
  return {
    type: 'initials',
    initials: (initials || 'PE').toUpperCase(),
  };
}
