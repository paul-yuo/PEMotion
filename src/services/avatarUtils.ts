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

/**
 * Converts a base64 string directly into a Uint8Array binary buffer
 * without relying on fetch() or external filesystem dependencies.
 */
export function base64ToUint8Array(base64: string): Uint8Array {
  // Strip data URL prefixes if present
  const cleanBase64 = base64.replace(/^data:image\/\w+;base64,/, '');
  const globalAtob = typeof atob === 'function' ? atob : (globalThis as any).atob;
  if (typeof globalAtob === 'function') {
    const binaryString = globalAtob(cleanBase64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  }
  const globalBuffer = (globalThis as any).Buffer;
  if (globalBuffer && typeof globalBuffer.from === 'function') {
    return new Uint8Array(globalBuffer.from(cleanBase64, 'base64'));
  }
  const fallbackString = (globalThis as any).atob(cleanBase64);
  const len = fallbackString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = fallbackString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Checks whether a Supabase Storage error message indicates a missing storage bucket.
 */
export function isBucketNotFoundError(errorMessage?: string | null): boolean {
  if (!errorMessage) return false;
  const lower = String(errorMessage).toLowerCase();
  return (
    lower.includes('bucket not found') ||
    lower.includes('not found') ||
    lower.includes('does not exist')
  );
}

/**
 * Constructs a clean Base64 data URI (`data:image/jpeg;base64,...`) for fallback profile avatar storage.
 */
export function buildBase64DataUri(
  base64: string,
  mimeType: string = 'image/jpeg'
): string {
  const cleanBase64 = base64.replace(/^data:image\/\w+;base64,/, '').trim();
  return `data:${mimeType};base64,${cleanBase64}`;
}
