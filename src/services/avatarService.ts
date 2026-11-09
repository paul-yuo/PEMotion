import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, assertSupabaseConfigured } from './supabaseClient';
import {
  AVATAR_CACHE_KEY_PREFIX,
  getAvatarCacheKey,
  formatAvatarStoragePath,
  buildAvatarPublicUrl,
  resolveDisplayAvatar,
  base64ToUint8Array,
  isBucketNotFoundError,
  buildBase64DataUri,
} from './avatarUtils';

export interface ImagePickerResultData {
  uri: string;
  base64?: string | null;
}

export {
  AVATAR_CACHE_KEY_PREFIX,
  getAvatarCacheKey,
  formatAvatarStoragePath,
  buildAvatarPublicUrl,
  resolveDisplayAvatar,
  base64ToUint8Array,
  isBucketNotFoundError,
  buildBase64DataUri,
};

export const AvatarService = {
  /**
   * Prompts user to select an image from the device's photo gallery with base64 enabled.
   */
  async pickFromGallery(): Promise<ImagePickerResultData | null> {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Gallery permission is required to select a profile picture.');
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true, // Native in-memory base64 avoids filesystem fetch errors
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    return {
      uri: result.assets[0].uri,
      base64: result.assets[0].base64,
    };
  },

  /**
   * Prompts user to take a selfie using the FRONT-FACING camera.
   */
  async captureFromCamera(): Promise<ImagePickerResultData | null> {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Camera permission is required to take a profile photo.');
    }

    let result: ImagePicker.ImagePickerResult;
    try {
      // 1. Attempt with front selfie camera and square cropping
      result = await ImagePicker.launchCameraAsync({
        cameraType: ImagePicker.CameraType.front,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
        base64: true,
      });
    } catch {
      // 2. Fallback without allowsEditing for Android devices where crop intent fails
      result = await ImagePicker.launchCameraAsync({
        cameraType: ImagePicker.CameraType.front,
        allowsEditing: false,
        quality: 0.7,
        base64: true,
      });
    }

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    return {
      uri: result.assets[0].uri,
      base64: result.assets[0].base64,
    };
  },

  /**
   * Uploads an avatar image to the Supabase 'avatars' storage bucket using
   * a pure Uint8Array binary buffer, updates public.profiles.avatar_url, and caches locally.
   * Includes automatic bucket provisioning retry and Base64 data URI fallback if the
   * 'avatars' storage bucket has not been created yet on the Supabase project.
   */
  async uploadAvatar(
    userId: string,
    imageInput: ImagePickerResultData | string
  ): Promise<string> {
    assertSupabaseConfigured();

    const localUri = typeof imageInput === 'string' ? imageInput : imageInput.uri;
    const base64Data = typeof imageInput === 'object' ? imageInput.base64 : null;
    const filePath = formatAvatarStoragePath(userId);

    let uploadBody: Uint8Array | FormData;

    if (base64Data) {
      // Direct binary buffer upload (100% reliable across all Android/iOS devices)
      uploadBody = base64ToUint8Array(base64Data);
    } else {
      // Fallback to FormData if base64 is missing
      const formData = new FormData();
      formData.append('file', {
        uri: localUri,
        name: `avatar_${Date.now()}.jpg`,
        type: 'image/jpeg',
      } as any);
      uploadBody = formData;
    }

    let { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(filePath, uploadBody, {
        contentType: 'image/jpeg',
        upsert: true,
      });

    if (uploadError && isBucketNotFoundError(uploadError.message)) {
      try {
        await supabase.storage.createBucket('avatars', { public: true });
        const retryResult = await supabase.storage
          .from('avatars')
          .upload(filePath, uploadBody, {
            contentType: 'image/jpeg',
            upsert: true,
          });
        uploadError = retryResult.error;
      } catch {
        // Ignore client bucket creation permission error; fallback handled below
      }
    }

    let finalAvatarUrl: string;

    if (uploadError) {
      if (isBucketNotFoundError(uploadError.message) && base64Data) {
        finalAvatarUrl = buildBase64DataUri(base64Data, 'image/jpeg');
      } else {
        throw new Error(`Avatar upload failed: ${uploadError.message}`);
      }
    } else {
      const { data: urlData } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath);
      finalAvatarUrl = urlData.publicUrl;
    }

    // Update public.profiles row in database
    const { error: profileError } = await supabase
      .from('profiles')
      .update({ avatar_url: finalAvatarUrl })
      .eq('id', userId);

    if (profileError) {
      throw new Error(`Failed to update profile: ${profileError.message}`);
    }

    // Cache locally for instant offline display
    await AsyncStorage.setItem(getAvatarCacheKey(userId), finalAvatarUrl);

    return finalAvatarUrl;
  },

  async removeAvatar(userId: string): Promise<void> {
    assertSupabaseConfigured();
    const { error } = await supabase
      .from('profiles')
      .update({ avatar_url: null })
      .eq('id', userId);

    if (error) {
      throw new Error(`Failed to remove avatar: ${error.message}`);
    }
    await AsyncStorage.removeItem(getAvatarCacheKey(userId));
  },

  async getCachedAvatar(userId: string): Promise<string | null> {
    return AsyncStorage.getItem(getAvatarCacheKey(userId));
  },

  async setCachedAvatar(userId: string, avatarUrl: string): Promise<void> {
    await AsyncStorage.setItem(getAvatarCacheKey(userId), avatarUrl);
  },
};
