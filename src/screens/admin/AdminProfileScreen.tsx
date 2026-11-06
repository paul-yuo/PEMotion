import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RADIUS, SPACING, SHADOWS } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { AdminProfile } from '../../types';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { UserAvatar } from '../../components/common/UserAvatar';
import { AvatarActionModal } from '../../components/modals/AvatarActionModal';
import { AvatarService } from '../../services/avatarService';

interface AdminProfileScreenProps {
  adminProfile: AdminProfile;
  isConfigured: boolean;
  onLogout: () => void;
  onUpdateAvatar?: (avatarUrl: string | null) => void;
}

export const AdminProfileScreen: React.FC<AdminProfileScreenProps> = ({
  adminProfile,
  isConfigured,
  onLogout,
  onUpdateAvatar,
}) => {
  const { colors } = useTheme();
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  const handleTakePhoto = async () => {
    try {
      const localUri = await AvatarService.captureFromCamera();
      if (!localUri) return;
      setIsUploadingAvatar(true);
      if (adminProfile.id) {
        const publicUrl = await AvatarService.uploadAvatar(adminProfile.id, localUri);
        onUpdateAvatar?.(publicUrl);
        Alert.alert('Profile Photo Updated', 'Your new photo has been saved to your administrator profile.');
      }
    } catch (err) {
      Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setIsUploadingAvatar(false);
      setIsAvatarModalOpen(false);
    }
  };

  const handleChooseGallery = async () => {
    try {
      const localUri = await AvatarService.pickFromGallery();
      if (!localUri) return;
      setIsUploadingAvatar(true);
      if (adminProfile.id) {
        const publicUrl = await AvatarService.uploadAvatar(adminProfile.id, localUri);
        onUpdateAvatar?.(publicUrl);
        Alert.alert('Profile Photo Updated', 'Your new photo has been saved to your administrator profile.');
      }
    } catch (err) {
      Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setIsUploadingAvatar(false);
      setIsAvatarModalOpen(false);
    }
  };

  const handleRemovePhoto = async () => {
    Alert.alert(
      'Remove Photo',
      'Are you sure you want to remove your profile photo and revert to your initials?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsUploadingAvatar(true);
              if (adminProfile.id) {
                await AvatarService.removeAvatar(adminProfile.id);
                onUpdateAvatar?.(null);
                Alert.alert('Photo Removed', 'Your profile now displays your institutional initials.');
              }
            } catch (err) {
              Alert.alert('Error', err instanceof Error ? err.message : 'Unable to remove photo.');
            } finally {
              setIsUploadingAvatar(false);
              setIsAvatarModalOpen(false);
            }
          },
        },
      ]
    );
  };

  const handleLogout = () => {
    Alert.alert(
      'Log Out of Admin Portal',
      'Are you sure you want to end your administrative session?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            try {
              await onLogout();
            } catch (err) {
              Alert.alert('Sign Out Failed', err instanceof Error ? err.message : 'Error logging out.');
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      {/* Identity Card */}
      <View
        style={[
          styles.profileCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <UserAvatar
          uri={adminProfile.avatarUrl}
          initials={adminProfile.initials}
          size={84}
          showEditBadge
          loading={isUploadingAvatar}
          onEditPress={() => setIsAvatarModalOpen(true)}
          style={{ marginBottom: SPACING.md }}
        />
        <Text style={[styles.name, { color: colors.textPrimary }]}>{adminProfile.name}</Text>
        <Text style={[styles.email, { color: colors.textMuted }]}>{adminProfile.email}</Text>

        <View
          style={[
            styles.roleBadge,
            {
              backgroundColor: colors.primarySoft,
              borderColor: colors.primaryBorder,
            },
          ]}
        >
          <Feather name="shield" size={13} color={colors.primary} style={{ marginRight: 4 }} />
          <Text style={[styles.roleBadgeText, { color: colors.primary }]}>Administrator</Text>
        </View>
      </View>

      {/* Institutional Details */}
      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
        Institutional Affiliation
      </Text>
      <View
        style={[
          styles.infoCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <View style={styles.infoRow}>
          <Feather name="credit-card" size={16} color={colors.primary} style={{ marginRight: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Administrator ID</Text>
            <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{adminProfile.adminId}</Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        <View style={styles.infoRow}>
          <Feather name="briefcase" size={16} color={colors.primary} style={{ marginRight: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Office / Department</Text>
            <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{adminProfile.department}</Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        <View style={styles.infoRow}>
          <Feather name="map-pin" size={16} color={colors.primary} style={{ marginRight: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Campus Assignment</Text>
            <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{adminProfile.campus}</Text>
          </View>
        </View>
      </View>

      {/* Appearance Settings */}
      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Appearance</Text>
      <Card style={styles.appearanceCard}>
        <ThemeToggle />
      </Card>

      {/* System & Cloud Status */}
      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
        Cloud Infrastructure
      </Text>
      <View
        style={[
          styles.infoCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <View style={styles.infoRow}>
          <Feather
            name={isConfigured ? 'check-circle' : 'alert-circle'}
            size={16}
            color={isConfigured ? '#059669' : '#DC2626'}
            style={{ marginRight: 10 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Supabase Backend</Text>
            <Text style={[styles.infoValue, { color: isConfigured ? '#059669' : '#DC2626' }]}>
              {isConfigured ? 'Connected & Synchronized' : 'Offline / Unconfigured'}
            </Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        <View style={styles.infoRow}>
          <Feather name="lock" size={16} color={colors.primary} style={{ marginRight: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Security Level</Text>
            <Text style={[styles.infoValue, { color: colors.textPrimary }]}>Row Level Security (RLS) Enforced</Text>
          </View>
        </View>
      </View>

      {/* Logout Action */}
      <View style={{ marginTop: SPACING.md }}>
        <Button
          title="Sign Out of Admin Portal"
          variant="outline"
          onPress={handleLogout}
          style={{ borderColor: '#FCA5A5' }}
          textStyle={{ color: '#DC2626' }}
        />
      </View>

      <AvatarActionModal
        visible={isAvatarModalOpen}
        onClose={() => setIsAvatarModalOpen(false)}
        onTakePhoto={handleTakePhoto}
        onChooseGallery={handleChooseGallery}
        onRemovePhoto={handleRemovePhoto}
        hasExistingAvatar={Boolean(adminProfile.avatarUrl)}
        loading={isUploadingAvatar}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: SPACING.lg,
    paddingBottom: 40,
  },
  profileCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    alignItems: 'center',
    marginBottom: SPACING.lg,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  avatarWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '800',
  },
  name: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 4,
  },
  email: {
    fontSize: 13,
    marginBottom: SPACING.md,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: SPACING.sm,
    marginTop: SPACING.sm,
  },
  appearanceCard: {
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  infoCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: 11,
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  divider: {
    height: 1,
    marginVertical: 12,
  },
});
