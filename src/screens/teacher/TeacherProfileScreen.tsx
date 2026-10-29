import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  Modal,
  TouchableOpacity,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { TeacherProfile } from '../../types';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';

interface TeacherProfileScreenProps {
  profile: TeacherProfile;
  onLogout: () => void;
  onChangePassword?: (newPassword: string) => Promise<void>;
}

export const TeacherProfileScreen: React.FC<TeacherProfileScreenProps> = ({
  profile,
  onLogout,
  onChangePassword,
}) => {
  const [isPassModalOpen, setIsPassModalOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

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
      Alert.alert('Password Updated', 'Your Supabase instructor password has been updated.');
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
      'Are you sure you want to end your teacher session?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log Out', style: 'destructive', onPress: onLogout },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <Text style={styles.screenTitle}>My Profile</Text>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Profile Card */}
        <Card style={styles.profileHeaderCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{profile.initials}</Text>
          </View>
          <Text style={styles.userName}>{profile.name}</Text>
          <Text style={styles.deptLabel}>{profile.department}</Text>
        </Card>

        {/* Personal Information */}
        <Text style={styles.sectionHeading}>Personal Information</Text>
        <Card style={styles.infoCard}>
          <View style={styles.infoItem}>
            <Text style={styles.infoFieldLabel}>Instructor ID</Text>
            <Text style={styles.infoFieldValue}>{profile.instructorId}</Text>
          </View>

          <View style={styles.infoDivider} />

          <View style={styles.infoItem}>
            <Text style={styles.infoFieldLabel}>Email address</Text>
            <Text style={styles.infoFieldValue}>{profile.email}</Text>
          </View>

          <View style={styles.infoDivider} />

          <View style={styles.infoItem}>
            <Text style={styles.infoFieldLabel}>Department</Text>
            <Text style={styles.infoFieldValue}>{profile.department}</Text>
          </View>

          <View style={styles.infoDivider} />

          <View style={styles.infoItem}>
            <Text style={styles.infoFieldLabel}>Campus</Text>
            <Text style={styles.infoFieldValue}>{profile.campus}</Text>
          </View>
        </Card>

        {/* Account Settings */}
        <Text style={styles.sectionHeading}>Account settings</Text>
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
            textStyle={{ color: COLORS.error }}
          />
        </Card>

        {/* Campus Affiliation */}
        <View style={styles.footerInfo}>
          <Text style={styles.footerCampus}>{profile.campus}</Text>
          <Text style={styles.footerAccountType}>
            Verified Teacher Account (Supabase RLS)
          </Text>
        </View>
      </ScrollView>

      {/* Password Update Modal */}
      <Modal
        visible={isPassModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsPassModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Change Account Password</Text>
              <TouchableOpacity
                onPress={() => setIsPassModalOpen(false)}
                style={styles.closeBtn}
              >
                <Feather name="x" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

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
              leftIcon="lock"
              isPassword
            />

            <View style={styles.modalFooter}>
              <Button
                title="Cancel"
                variant="outline"
                onPress={() => setIsPassModalOpen(false)}
                style={{ flex: 1, marginRight: SPACING.sm }}
              />
              <Button
                title="Update Password"
                variant="primary"
                loading={savingPass}
                onPress={handleSavePassword}
                style={{ flex: 1.4 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingHorizontal: SPACING.lg,
    paddingTop: 16,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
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
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  userName: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  deptLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 4,
    fontWeight: '500',
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  infoCard: {
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  infoItem: {
    paddingVertical: 6,
  },
  infoFieldLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginBottom: 2,
  },
  infoFieldValue: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  infoDivider: {
    height: 1,
    backgroundColor: COLORS.border,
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
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  footerAccountType: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: COLORS.surface,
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
    color: COLORS.textPrimary,
  },
  closeBtn: {
    padding: SPACING.xs,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceSubtle,
  },
  modalFooter: {
    flexDirection: 'row',
    marginTop: SPACING.md,
  },
});
