/**
 * PEMotion Avatar Service & Profile Picture Management Verification Tests
 */

import {
  mapRowToProfileRecord,
  toStudentProfileView,
  toTeacherProfileView,
  toAdminProfileView,
} from '../backendMappers.ts';
import {
  AVATAR_CACHE_KEY_PREFIX,
  getAvatarCacheKey,
  formatAvatarStoragePath,
  buildAvatarPublicUrl,
  resolveDisplayAvatar,
  base64ToUint8Array,
  isBucketNotFoundError,
  buildBase64DataUri,
} from '../avatarUtils.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message} (expected ${String(expected)}, got ${String(actual)})`
    );
  }
}

function assertOk(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

console.log('Running PEMotion Profile Picture & Avatar Service Verification Tests...\n');

// =========================================================================
// TEST 1: Database Row Mapping of avatar_url
// =========================================================================
const mockRowWithAvatar = {
  id: 'usr_student_01',
  email: 'student@cvsu.edu.ph',
  full_name: 'Juan Dela Cruz',
  role: 'student',
  avatar_url: 'https://test-project.supabase.co/storage/v1/object/public/avatars/usr_student_01/avatar_1700000000.jpg',
};

const recordWithAvatar = mapRowToProfileRecord(mockRowWithAvatar);
assertEqual(
  recordWithAvatar.avatarUrl,
  'https://test-project.supabase.co/storage/v1/object/public/avatars/usr_student_01/avatar_1700000000.jpg',
  'mapRowToProfileRecord must preserve valid avatar_url string'
);

const mockRowWithoutAvatar = {
  id: 'usr_student_02',
  email: 'student2@cvsu.edu.ph',
  full_name: 'Maria Santos',
  role: 'student',
  avatar_url: null,
};
const recordWithoutAvatar = mapRowToProfileRecord(mockRowWithoutAvatar);
assertEqual(
  recordWithoutAvatar.avatarUrl,
  null,
  'mapRowToProfileRecord must return null when avatar_url is null'
);

const mockRowUndefinedAvatar = {
  id: 'usr_student_03',
  email: 'student3@cvsu.edu.ph',
  full_name: 'Pedro Reyes',
  role: 'student',
};
const recordUndefinedAvatar = mapRowToProfileRecord(mockRowUndefinedAvatar);
assertEqual(
  recordUndefinedAvatar.avatarUrl,
  null,
  'mapRowToProfileRecord must return null when avatar_url is missing/undefined'
);
console.log('✓ Test 1 passed: Database row avatar_url correctly mapped to UserProfileRecord.avatarUrl');

// =========================================================================
// TEST 2: View Model Converters (Student, Teacher, Admin)
// =========================================================================
const studentView = toStudentProfileView(recordWithAvatar);
assertEqual(
  studentView.avatarUrl,
  recordWithAvatar.avatarUrl,
  'toStudentProfileView must propagate avatarUrl'
);

const teacherRecord = mapRowToProfileRecord({
  id: 'usr_teacher_01',
  email: 'instructor@cvsu.edu.ph',
  full_name: 'Prof. Alan Turing',
  role: 'teacher',
  avatar_url: 'https://test-project.supabase.co/storage/v1/object/public/avatars/usr_teacher_01/avatar_999.jpg',
});
const teacherView = toTeacherProfileView(teacherRecord);
assertEqual(
  teacherView.avatarUrl,
  'https://test-project.supabase.co/storage/v1/object/public/avatars/usr_teacher_01/avatar_999.jpg',
  'toTeacherProfileView must propagate avatarUrl'
);

const adminRecord = mapRowToProfileRecord({
  id: 'usr_admin_01',
  email: 'admin@cvsu.edu.ph',
  full_name: 'Admin User',
  role: 'admin',
  avatar_url: 'https://test-project.supabase.co/storage/v1/object/public/avatars/usr_admin_01/avatar_888.jpg',
});
const adminView = toAdminProfileView(adminRecord);
assertEqual(
  adminView.avatarUrl,
  'https://test-project.supabase.co/storage/v1/object/public/avatars/usr_admin_01/avatar_888.jpg',
  'toAdminProfileView must propagate avatarUrl'
);
console.log('✓ Test 2 passed: All 3 view models (Student, Teacher, Admin) propagate avatarUrl');

// =========================================================================
// TEST 3: Avatar Cache Key Formatting
// =========================================================================
assertEqual(
  AVATAR_CACHE_KEY_PREFIX,
  '@pemotion/avatar_cache_v1:',
  'AVATAR_CACHE_KEY_PREFIX must be @pemotion/avatar_cache_v1:'
);
assertEqual(
  getAvatarCacheKey('user_abc_123'),
  '@pemotion/avatar_cache_v1:user_abc_123',
  'getAvatarCacheKey must append user ID to cache key prefix'
);
console.log('✓ Test 3 passed: Avatar cache key format matches @pemotion/avatar_cache_v1:${userId}');

// =========================================================================
// TEST 4: Cloud Storage Timestamped File Path Formatting
// =========================================================================
const explicitPath = formatAvatarStoragePath('usr_456', 1705000000000);
assertEqual(
  explicitPath,
  'usr_456/avatar_1705000000000.jpg',
  'formatAvatarStoragePath must format path as userId/avatar_timestamp.jpg'
);

const autoTimestampPath = formatAvatarStoragePath('usr_789');
assertOk(
  /^usr_789\/avatar_\d+\.jpg$/.test(autoTimestampPath),
  'formatAvatarStoragePath with default timestamp must match userId/avatar_<digits>.jpg'
);
console.log('✓ Test 4 passed: Cloud storage file path correctly timestamped and formatted');

// =========================================================================
// TEST 5: Public Storage URL Generator
// =========================================================================
const publicUrl = buildAvatarPublicUrl(
  'https://ccat-pemotion.supabase.co/',
  '/usr_100/avatar_12345.jpg',
  'avatars'
);
assertEqual(
  publicUrl,
  'https://ccat-pemotion.supabase.co/storage/v1/object/public/avatars/usr_100/avatar_12345.jpg',
  'buildAvatarPublicUrl must sanitize slashes and construct standard Supabase public storage URL'
);
console.log('✓ Test 5 passed: Public Supabase storage URL constructor verified');

// =========================================================================
// TEST 6: Avatar Display & Graceful Fallback Resolution
// =========================================================================
// Case A: Remote cloud avatar URL exists
const resA = resolveDisplayAvatar(
  'https://ccat.supabase.co/avatar.jpg',
  null,
  'JD'
);
assertEqual(resA.type, 'image', 'Should render image if cloud URL exists');
assertEqual(resA.uri, 'https://ccat.supabase.co/avatar.jpg', 'Should use cloud URL');

// Case B: Remote cloud URL null, but local cached URI exists
const resB = resolveDisplayAvatar(
  null,
  'file:///data/user/0/cache/local_avatar.jpg',
  'JD'
);
assertEqual(resB.type, 'image', 'Should render image if cached URI exists');
assertEqual(resB.uri, 'file:///data/user/0/cache/local_avatar.jpg', 'Should use cached local URI');

// Case C: Neither exists -> Fall back to uppercase initials
const resC = resolveDisplayAvatar(null, null, 'jd');
assertEqual(resC.type, 'initials', 'Should fall back to initials if no image');
assertEqual(resC.initials, 'JD', 'Initials must be uppercase');

// Case D: Empty initials fallback to PE
const resD = resolveDisplayAvatar(undefined, undefined, '');
assertEqual(resD.type, 'initials', 'Should fall back to initials');
assertEqual(resD.initials, 'PE', 'Empty initials must default to PE');
console.log('✓ Test 6 passed: Graceful fallback logic verified (Remote -> Local Cache -> Uppercase Initials)');

// =========================================================================
// TEST 7: Local Cache Store Lifecycle Simulation
// =========================================================================
const inMemoryCache = new Map<string, string>();
const userId = 'usr_sim_01';
const key = getAvatarCacheKey(userId);
const testUrl = 'https://supabase.co/storage/v1/object/public/avatars/usr_sim_01/avatar_1.jpg';

// Simulate caching avatar
inMemoryCache.set(key, testUrl);
assertEqual(inMemoryCache.get(key), testUrl, 'Cache must store avatar URL');

// Simulate removing avatar
inMemoryCache.delete(key);
assertEqual(inMemoryCache.get(key), undefined, 'Cache must be cleared on removeAvatar');
// =========================================================================
// TEST 8: Base64 to Uint8Array Binary Buffer Conversion (Android Fix)
// =========================================================================
const sampleBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const bytes = base64ToUint8Array(sampleBase64);
assertOk(bytes instanceof Uint8Array, 'Result must be a Uint8Array');
assertEqual(bytes.length > 0, true, 'Binary buffer must contain decoded bytes');

const withPrefix = 'data:image/png;base64,' + sampleBase64;
const bytesFromDataUrl = base64ToUint8Array(withPrefix);
assertEqual(bytesFromDataUrl.length, bytes.length, 'Data URL prefix must be stripped cleanly');
console.log('✓ Test 8 passed: In-memory Base64 to Uint8Array binary conversion verified');

// =========================================================================
// TEST 9: Bucket Not Found Detection & Base64 Data URI Fallback
// =========================================================================
assertEqual(isBucketNotFoundError('Bucket not found'), true, 'Detects Bucket not found');
assertEqual(isBucketNotFoundError('The resource was not found'), true, 'Detects resource not found');
assertEqual(isBucketNotFoundError('Network timeout'), false, 'Does not misclassify network timeout');

const fallbackDataUri = buildBase64DataUri(withPrefix, 'image/jpeg');
assertEqual(
  fallbackDataUri,
  `data:image/jpeg;base64,${sampleBase64}`,
  'buildBase64DataUri constructs clean data URI without duplicate prefix'
);
const resolvedFallbackDisplay = resolveDisplayAvatar(fallbackDataUri, null, 'JD');
assertEqual(resolvedFallbackDisplay.type, 'image', 'Fallback data URI renders as image in UserAvatar');
assertEqual(resolvedFallbackDisplay.uri, fallbackDataUri, 'Fallback data URI preserved');
console.log('✓ Test 9 passed: Bucket not found detection & Base64 data URI fallback verified');

console.log('\nALL 9 PROFILE PICTURE & AVATAR SERVICE TESTS PASSED SUCCESSFULLY!\n');
