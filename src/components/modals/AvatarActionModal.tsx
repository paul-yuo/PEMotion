import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Button } from '../common/Button';

export interface AvatarActionModalProps {
  visible: boolean;
  onClose: () => void;
  onTakePhoto: () => void;
  onChooseGallery: () => void;
  onRemovePhoto: () => void;
  hasExistingAvatar: boolean;
  loading?: boolean;
  loadingLabel?: string;
  activeAction?: 'upload' | 'remove';
}

export const AvatarActionModal: React.FC<AvatarActionModalProps> = ({
  visible,
  onClose,
  onTakePhoto,
  onChooseGallery,
  onRemovePhoto,
  hasExistingAvatar,
  loading = false,
  loadingLabel,
  activeAction = 'upload',
}) => {
  const { colors } = useTheme();
  const resolvedLoadingLabel =
    loadingLabel ||
    (activeAction === 'remove' ? 'Removing photo...' : 'Uploading photo...');

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!loading) onClose();
      }}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.modalContainer,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              Profile Photo
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Select an option to update or remove your profile picture.
            </Text>
          </View>

          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text
                style={[
                  styles.loadingText,
                  { color: colors.textSecondary },
                ]}
              >
                {resolvedLoadingLabel}
              </Text>
            </View>
          ) : (
            <View style={styles.actionsList}>
              {/* Option 1: Take Photo */}
              <TouchableOpacity
                style={[
                  styles.actionItem,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
                activeOpacity={0.7}
                onPress={onTakePhoto}
              >
                <View
                  style={[
                    styles.iconCircle,
                    {
                      backgroundColor: colors.primarySoft,
                      borderColor: colors.primaryBorder,
                    },
                  ]}
                >
                  <Feather name="camera" size={20} color={colors.primary} />
                </View>
                <View style={styles.actionTextGroup}>
                  <Text
                    style={[
                      styles.actionLabel,
                      { color: colors.textPrimary },
                    ]}
                  >
                    Take Photo
                  </Text>
                  <Text
                    style={[
                      styles.actionDescription,
                      { color: colors.textMuted },
                    ]}
                  >
                    Capture a new picture using your camera
                  </Text>
                </View>
              </TouchableOpacity>

              {/* Option 2: Choose from Gallery */}
              <TouchableOpacity
                style={[
                  styles.actionItem,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
                activeOpacity={0.7}
                onPress={onChooseGallery}
              >
                <View
                  style={[
                    styles.iconCircle,
                    {
                      backgroundColor: colors.primarySoft,
                      borderColor: colors.primaryBorder,
                    },
                  ]}
                >
                  <Feather name="image" size={20} color={colors.primary} />
                </View>
                <View style={styles.actionTextGroup}>
                  <Text
                    style={[
                      styles.actionLabel,
                      { color: colors.textPrimary },
                    ]}
                  >
                    Choose from Gallery
                  </Text>
                  <Text
                    style={[
                      styles.actionDescription,
                      { color: colors.textMuted },
                    ]}
                  >
                    Select an image from your photo library
                  </Text>
                </View>
              </TouchableOpacity>

              {/* Option 3: Remove Photo (if active) */}
              {hasExistingAvatar && (
                <TouchableOpacity
                  style={[
                    styles.actionItem,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.border,
                    },
                  ]}
                  activeOpacity={0.7}
                  onPress={onRemovePhoto}
                >
                  <View
                    style={[
                      styles.iconCircle,
                      {
                        backgroundColor: '#FEE2E2',
                        borderColor: '#FCA5A5',
                      },
                    ]}
                  >
                    <Feather name="trash-2" size={20} color="#EF4444" />
                  </View>
                  <View style={styles.actionTextGroup}>
                    <Text style={[styles.actionLabel, { color: '#EF4444' }]}>
                      Remove Photo
                    </Text>
                    <Text
                      style={[
                        styles.actionDescription,
                        { color: colors.textMuted },
                      ]}
                    >
                      Revert back to your institutional initials
                    </Text>
                  </View>
                </TouchableOpacity>
              )}
            </View>
          )}

          <Button
            title="Cancel"
            variant="outline"
            onPress={onClose}
            disabled={loading}
            style={styles.cancelButton}
          />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  modalContainer: {
    width: '100%',
    maxWidth: 420,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    ...SHADOWS.modal,
  },
  header: {
    marginBottom: SPACING.lg,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  actionsList: {
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
  },
  actionTextGroup: {
    flex: 1,
  },
  actionLabel: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  actionDescription: {
    fontSize: 12,
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xxl,
    gap: SPACING.md,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '600',
  },
  cancelButton: {
    width: '100%',
  },
});
