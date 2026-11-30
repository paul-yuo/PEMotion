import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  Modal,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RADIUS, SPACING, SHADOWS } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { AdminProfile } from '../../types';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Input } from '../../components/common/Input';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { UserAvatar } from '../../components/common/UserAvatar';
import { AvatarActionModal } from '../../components/modals/AvatarActionModal';
import { AvatarService } from '../../services/avatarService';

interface AdminProfileScreenProps {
  adminProfile: AdminProfile;
  isConfigured: boolean;
  isOffline?: boolean;
  onLogout: () => void;
  onChangePassword?: (newPassword: string) => Promise<void>;
  onUpdateAvatar?: (avatarUrl: string | null) => void;
}

export const AdminProfileScreen: React.FC<AdminProfileScreenProps> = ({
  adminProfile,
  isConfigured,
  isOffline = false,
  onLogout,
  onChangePassword,
  onUpdateAvatar,
}) => {
  const { colors, isDark } = useTheme();
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarAction, setAvatarAction] = useState<'upload' | 'remove'>('upload');
  const [isPassModalOpen, setIsPassModalOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const handleClosePassModal = () => {
    if (savingPass) return;
    setIsPassModalOpen(false);
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleSavePassword = async () => {
    if (!newPassword || newPassword.length < 6) {
      Alert.alert('Invalid Password', 'New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Password Mismatch', 'New password and confirmation do not match.');
      return;
    }
    if (!onChangePassword) return;

    setSavingPass(true);
    try {
      await onChangePassword(newPassword);
      setIsPassModalOpen(false);
      setNewPassword('');
      setConfirmPassword('');
      Alert.alert('Password Updated', 'Your administrator account password has been changed.');
    } catch (err) {
      Alert.alert(
        'Update Failed',
        err instanceof Error ? err.message : 'Unable to update password.'
      );
    } finally {
      setSavingPass(false);
    }
  };

  const handleTakePhoto = async () => {
    setIsAvatarModalOpen(false);
    setAvatarAction('upload');
    try {
      const imageResult = await AvatarService.captureFromCamera();
      if (!imageResult) return;
      setIsUploadingAvatar(true);
      if (adminProfile.id) {
        const publicUrl = await AvatarService.uploadAvatar(adminProfile.id, imageResult);
        onUpdateAvatar?.(publicUrl);
        Alert.alert('Profile Photo Updated', 'Your new selfie has been saved.');
      }
    } catch (err) {
      Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleChooseGallery = async () => {
    setIsAvatarModalOpen(false);
    setAvatarAction('upload');
    try {
      const imageResult = await AvatarService.pickFromGallery();
      if (!imageResult) return;
      setIsUploadingAvatar(true);
      if (adminProfile.id) {
        const publicUrl = await AvatarService.uploadAvatar(adminProfile.id, imageResult);
        onUpdateAvatar?.(publicUrl);
        Alert.alert('Profile Photo Updated', 'Your new photo has been saved.');
      }
    } catch (err) {
      Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleRemovePhoto = async () => {
    setIsAvatarModalOpen(false);
    Alert.alert(
      'Remove Photo',
      'Are you sure you want to remove your profile photo and revert to your initials?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setAvatarAction('remove');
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

  const backendStatusColor = !isConfigured
    ? isDark
      ? '#F87171'
      : '#DC2626'
    : isOffline
    ? isDark
      ? '#FBBF24'
      : '#D97706'
    : isDark
    ? '#34D399'
    : '#059669';

  const backendStatusIcon: 'check-circle' | 'wifi-off' | 'alert-circle' = !isConfigured
    ? 'alert-circle'
    : isOffline
    ? 'wifi-off'
    : 'check-circle';

  const backendStatusLabel = !isConfigured
    ? 'Offline / Unconfigured'
    : isOffline
    ? 'Offline — Using Local Cache'
    : 'Connected & Synchronized';

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Identity Card */}
      <View
        style={[
          styles.profileCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderLight,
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
        <Text style={[styles.email, { color: colors.textSecondary }]}>{adminProfile.email}</Text>

        <View
          style={[
            styles.roleBadge,
            {
              backgroundColor: colors.primarySoft,
              borderColor: colors.primaryBorder,
            },
          ]}
        >
          <Feather name="shield" size={13} color={colors.primary} style={{ marginRight: 5 }} />
          <Text style={[styles.roleBadgeText, { color: colors.primary }]}>Campus Administrator</Text>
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
            borderColor: colors.borderLight,
          },
        ]}
      >
        <View style={styles.infoRow}>
          <Feather name="credit-card" size={16} color={colors.primary} style={{ marginRight: 12 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Administrator ID</Text>
            <Text style={[styles.infoValue, { color: colors.textPrimary }]}>
              {adminProfile.adminId || 'ADM-2026-001'}
            </Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

        <View style={styles.infoRow}>
          <Feather name="briefcase" size={16} color={colors.primary} style={{ marginRight: 12 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Office / Department</Text>
            <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{adminProfile.department}</Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

        <View style={styles.infoRow}>
          <Feather name="map-pin" size={16} color={colors.primary} style={{ marginRight: 12 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Campus Assignment</Text>
            <Text style={[styles.infoValue, { color: colors.textPrimary }]}>
              {adminProfile.campus || 'CvSU-CCAT Campus'}
            </Text>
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
            borderColor: colors.borderLight,
          },
        ]}
      >
        <View style={styles.infoRow}>
          <Feather
            name={backendStatusIcon}
            size={16}
            color={backendStatusColor}
            style={{ marginRight: 12 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Supabase Backend</Text>
            <Text style={[styles.infoValue, { color: backendStatusColor }]}>
              {backendStatusLabel}
            </Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

        <View style={styles.infoRow}>
          <Feather name="lock" size={16} color={colors.primary} style={{ marginRight: 12 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Security Level</Text>
            <Text style={[styles.infoValue, { color: colors.textPrimary }]}>
              Row Level Security (RLS) Enforced
            </Text>
          </View>
        </View>
      </View>

      {/* Account Actions */}
      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
        Account Settings
      </Text>
      <Card style={styles.actionsCard}>
        <Button
          title="Change Password"
          variant="outline"
          onPress={() => setIsPassModalOpen(true)}
          style={{ marginBottom: SPACING.sm }}
        />
        <Button
          title="Sign Out of Admin Portal"
          variant="outline"
          onPress={handleLogout}
          style={{
            borderColor: isDark ? 'rgba(239, 68, 68, 0.4)' : '#FCA5A5',
            backgroundColor: isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEF2F2',
          }}
          textStyle={{ color: isDark ? '#F87171' : '#DC2626' }}
        />
      </Card>

      {/* Password Update Modal */}
      <Modal
        visible={isPassModalOpen}
        transparent
        animationType="slide"
        onRequestClose={handleClosePassModal}
      >
        <KeyboardAvoidingView
          style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={[styles.modalContainer, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                Change Account Password
              </Text>
              <TouchableOpacity
                onPress={handleClosePassModal}
                disabled={savingPass}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle, opacity: savingPass ? 0.45 : 1 }]}
              >
                <Feather name="x" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Input
                label="New Password"
                placeholder="At least 6 characters"
                value={newPassword}
                onChangeText={setNewPassword}
                leftIcon="lock"
                isPassword
              />

              <Input
                label="Confirm New Password"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                onSubmitEditing={handleSavePassword}
                returnKeyType="done"
                leftIcon="lock"
                isPassword
              />

              <View style={styles.modalFooter}>
                <Button
                  title="Cancel"
                  variant="outline"
                  onPress={handleClosePassModal}
                  disabled={savingPass}
                  style={{ flex: 1, marginRight: SPACING.sm }}
                />
                <Button
                  title="Update"
                  variant="primary"
                  onPress={handleSavePassword}
                  loading={savingPass}
                  style={{ flex: 1, marginLeft: SPACING.sm }}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <AvatarActionModal
        visible={isAvatarModalOpen}
        onClose={() => setIsAvatarModalOpen(false)}
        onTakePhoto={handleTakePhoto}
        onChooseGallery={handleChooseGallery}
        onRemovePhoto={handleRemovePhoto}
        hasExistingAvatar={Boolean(adminProfile.avatarUrl)}
        loading={isUploadingAvatar}
        activeAction={avatarAction}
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
  actionsCard: {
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
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalContainer: {
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
    maxHeight: '85%',
    ...SHADOWS.modal,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  closeBtn: {
    padding: SPACING.xs,
    borderRadius: RADIUS.full,
  },
  modalFooter: {
    flexDirection: 'row',
    marginTop: SPACING.md,
  },
});
