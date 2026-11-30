import React, { useEffect, useState } from 'react';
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
import { RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { StudentProfile } from '../../types';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { UserAvatar } from '../../components/common/UserAvatar';
import { AvatarActionModal } from '../../components/modals/AvatarActionModal';
import { FacialEnrollmentModal } from '../../components/modals/FacialEnrollmentModal';
import { AvatarService } from '../../services/avatarService';
import { FacialVerificationEngine } from '../../utils/facialVerificationEngine';

interface StudentProfileScreenProps {
  profile: StudentProfile;
  onLogout: () => void;
  onChangePassword?: (newPassword: string) => Promise<void>;
  onUpdateAvatar?: (avatarUrl: string | null) => void;
  onUpdateFaceBiometrics?: (embedding: number[]) => void;
}

export const StudentProfileScreen: React.FC<StudentProfileScreenProps> = ({
  profile,
  onLogout,
  onChangePassword,
  onUpdateAvatar,
  onUpdateFaceBiometrics,
}) => {
  const { colors } = useTheme();
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [isBiometricModalOpen, setIsBiometricModalOpen] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarAction, setAvatarAction] = useState<'upload' | 'remove'>('upload');
  const [localFaceEnrolled, setLocalFaceEnrolled] = useState(false);
  const [isPassModalOpen, setIsPassModalOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  useEffect(() => {
    let active = true;
    if (!profile.id) return;
    FacialVerificationEngine.getLocalEnrolledEmbedding(profile.id)
      .then((emb) => {
        if (active && emb && emb.length > 0) {
          setLocalFaceEnrolled(true);
        }
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [profile.id]);

  const isFaceEnrolled = Boolean(
    profile.isFaceEnrolled ||
      (profile.faceEmbedding && profile.faceEmbedding.length > 0) ||
      localFaceEnrolled
  );

  const handleClosePassModal = () => {
    if (savingPass) return;
    setIsPassModalOpen(false);
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleTakePhoto = async () => {
    setIsAvatarModalOpen(false);
    setAvatarAction('upload');
    try {
      const imageResult = await AvatarService.captureFromCamera();
      if (!imageResult) return;
      setIsUploadingAvatar(true);
      if (profile.id) {
        const publicUrl = await AvatarService.uploadAvatar(profile.id, imageResult);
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
      if (profile.id) {
        const publicUrl = await AvatarService.uploadAvatar(profile.id, imageResult);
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
              if (profile.id) {
                await AvatarService.removeAvatar(profile.id);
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

  const handleSavePassword = async () => {
    if (newPassword.length < 6) {
      Alert.alert('Invalid Password', 'Password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Password Mismatch', 'Passwords do not match.');
      return;
    }
    if (!onChangePassword) return;

    setSavingPass(true);
    try {
      await onChangePassword(newPassword);
      setIsPassModalOpen(false);
      setNewPassword('');
      setConfirmPassword('');
      Alert.alert('Password Updated', 'Your Supabase account password has been updated.');
    } catch (err) {
      Alert.alert(
        'Update Failed',
        err instanceof Error ? err.message : 'Unable to update password.'
      );
    } finally {
      setSavingPass(false);
    }
  };

  const handleConfirmLogout = () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to end your student session?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log Out', style: 'destructive', onPress: onLogout },
      ]
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>My Profile</Text>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Profile Card */}
        <Card style={styles.profileHeaderCard}>
          <UserAvatar
            uri={profile.avatarUrl}
            initials={profile.initials}
            size={84}
            showEditBadge
            loading={isUploadingAvatar}
            onEditPress={() => setIsAvatarModalOpen(true)}
            style={{ marginBottom: SPACING.md }}
          />
          <Text style={[styles.userName, { color: colors.textPrimary }]}>{profile.name}</Text>
          <Text style={[styles.studentIdLabel, { color: colors.textSecondary }]}>
            Student ID: {profile.studentId}
          </Text>
          <Text style={[styles.sectionLabel, { color: colors.primary }]}>
            {profile.section.split(' - ')[0]}
          </Text>
        </Card>

        {/* Personal Information */}
        <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>Personal Information</Text>
        <Card style={styles.infoCard}>
          <View style={styles.infoItem}>
            <Text style={[styles.infoFieldLabel, { color: colors.textMuted }]}>Email address</Text>
            <Text style={[styles.infoFieldValue, { color: colors.textPrimary }]}>{profile.email}</Text>
          </View>

          <View style={[styles.infoDivider, { backgroundColor: colors.border }]} />

          <View style={styles.infoItem}>
            <Text style={[styles.infoFieldLabel, { color: colors.textMuted }]}>Course</Text>
            <Text style={[styles.infoFieldValue, { color: colors.textPrimary }]}>{profile.program}</Text>
          </View>

          <View style={[styles.infoDivider, { backgroundColor: colors.border }]} />

          <View style={styles.infoItem}>
            <Text style={[styles.infoFieldLabel, { color: colors.textMuted }]}>Section</Text>
            <Text style={[styles.infoFieldValue, { color: colors.textPrimary }]}>{profile.section}</Text>
          </View>
        </Card>

        {/* Biometric Security (Chapter 1 Objective 1b & Chapter 3 Figure 2) */}
        <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>Biometric Identity</Text>
        <Card style={styles.infoCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flex: 1, paddingRight: SPACING.sm }}>
              <Text style={[styles.infoFieldValue, { color: colors.textPrimary }]}>
                {isFaceEnrolled
                  ? 'Biometrics: Enrolled ✓'
                  : 'Facial Biometrics: Not Enrolled'}
              </Text>
              <Text style={[styles.infoFieldLabel, { color: colors.textSecondary, marginTop: 4, lineHeight: 16 }]}>
                {isFaceEnrolled
                  ? 'Your 1:1 facial biometric feature vector is enrolled for verified exercise submissions.'
                  : 'Enroll your facial biometrics to unlock and verify exercise camera assessments.'}
              </Text>
            </View>
            <Button
              title={isFaceEnrolled ? 'Re-enroll' : 'Enroll'}
              variant={isFaceEnrolled ? 'outline' : 'primary'}
              onPress={() => setIsBiometricModalOpen(true)}
              style={{ minWidth: 90 }}
            />
          </View>
        </Card>

        {/* Appearance Settings */}
        <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>Appearance</Text>
        <Card style={styles.appearanceCard}>
          <ThemeToggle />
        </Card>

        {/* Account Settings */}
        <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>Account settings</Text>
        <Card style={styles.actionsCard}>
          <Button
            title="Change Password"
            variant="outline"
            onPress={() => setIsPassModalOpen(true)}
            style={styles.actionBtn}
          />
          <Button
            title="Log Out"
            variant="outline"
            onPress={handleConfirmLogout}
            style={styles.actionBtn}
            textStyle={{ color: colors.error }}
          />
        </Card>

        {/* Campus Affiliation */}
        <View style={styles.footerInfo}>
          <Text style={[styles.footerCampus, { color: colors.textSecondary }]}>{profile.campus}</Text>
          <Text style={[styles.footerAccountType, { color: colors.textMuted }]}>
            Verified Student Account (Supabase RLS)
          </Text>
        </View>
      </ScrollView>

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
        hasExistingAvatar={Boolean(profile.avatarUrl)}
        loading={isUploadingAvatar}
        activeAction={avatarAction}
      />

      <FacialEnrollmentModal
        visible={isBiometricModalOpen}
        userId={profile.id || ''}
        userName={profile.name}
        onClose={() => setIsBiometricModalOpen(false)}
        onEnrollmentSuccess={(embedding) => {
          setLocalFaceEnrolled(true);
          onUpdateFaceBiometrics?.(embedding);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: 16,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: SPACING.md,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  profileHeaderCard: {
    alignItems: 'center',
    paddingVertical: SPACING.xl,
    marginBottom: SPACING.lg,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '700',
  },
  userName: {
    fontSize: 20,
    fontWeight: '700',
  },
  studentIdLabel: {
    fontSize: 12,
    marginTop: 4,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: SPACING.xs,
  },
  infoCard: {
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  appearanceCard: {
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  infoItem: {
    paddingVertical: 6,
  },
  infoFieldLabel: {
    fontSize: 11,
    marginBottom: 2,
  },
  infoFieldValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  infoDivider: {
    height: 1,
    marginVertical: 4,
  },
  actionsCard: {
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  actionBtn: {
    width: '100%',
    marginBottom: SPACING.sm,
  },
  footerInfo: {
    alignItems: 'center',
    paddingVertical: SPACING.md,
  },
  footerCampus: {
    fontSize: 12,
    fontWeight: '600',
  },
  footerAccountType: {
    fontSize: 11,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalContainer: {
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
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
