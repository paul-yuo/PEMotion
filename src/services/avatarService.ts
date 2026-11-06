import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, assertSupabaseConfigured } from './supabaseClient';
import {
  AVATAR_CACHE_KEY_PREFIX,
  getAvatarCacheKey,
  formatAvatarStoragePath,
  buildAvatarPublicUrl,
  resolveDisplayAvatar,
} from './avatarUtils';

export {
  AVATAR_CACHE_KEY_PREFIX,
  getAvatarCacheKey,
  formatAvatarStoragePath,
  buildAvatarPublicUrl,
  resolveDisplayAvatar,
};

export const AvatarService = {
  /**
   * Prompts user to select an image from the device's photo gallery.
   */
  async pickFromGallery(): Promise<string | null> {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Gallery permission is required to select a profile picture.');
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }
    return result.assets[0].uri;
  },

  /**
   * Prompts user to take a photo using the device camera.
   */
  async captureFromCamera(): Promise<string | null> {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Camera permission is required to take a profile photo.');
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }
    return result.assets[0].uri;
  },

  /**
   * Uploads an avatar image blob to the Supabase 'avatars' storage bucket,
   * updates public.profiles.avatar_url, and caches the URL locally.
   */
  async uploadAvatar(userId: string, localUri: string): Promise<string> {
    assertSupabaseConfigured();

    const response = await fetch(localUri);
    const blob = await response.blob();
    const filePath = formatAvatarStoragePath(userId);

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(filePath, blob, {
        contentType: 'image/jpeg',
        upsert: true,
      });

    if (uploadError) {
      throw new Error(`Avatar upload failed: ${uploadError.message}`);
    }

    const { data: urlData } = supabase.storage
      .from('avatars')
      .getPublicUrl(filePath);

    const publicUrl = urlData.publicUrl;

    // Update public.profiles row
    const { error: profileError } = await supabase
      .from('profiles')
      .update({ avatar_url: publicUrl })
      .eq('id', userId);

    if (profileError) {
      throw new Error(`Failed to update profile: ${profileError.message}`);
    }

    // Cache locally for instant offline display
    await AsyncStorage.setItem(getAvatarCacheKey(userId), publicUrl);

    return publicUrl;
  },

  /**
   * Removes avatar URL from public.profiles and clears the local cache.
   */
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

  /**
   * Retrieves cached avatar URL from local storage.
   */
  async getCachedAvatar(userId: string): Promise<string | null> {
    return AsyncStorage.getItem(getAvatarCacheKey(userId));
  },

  /**
   * Caches an avatar URL locally.
   */
  async setCachedAvatar(userId: string, avatarUrl: string): Promise<void> {
    await AsyncStorage.setItem(getAvatarCacheKey(userId), avatarUrl);
  },
};
