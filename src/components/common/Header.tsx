import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { UserAvatar } from './UserAvatar';

interface HeaderProps {
  initials: string;
  subtitle: string;
  title: string;
  avatarUrl?: string | null;
  notificationCount?: number;
  onPressNotification?: () => void;
  onPressAvatar?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  initials,
  subtitle,
  title,
  avatarUrl,
  notificationCount,
  onPressNotification,
  onPressAvatar,
}) => {
  const { colors } = useTheme();

  return (
    <View style={styles.header}>
      <TouchableOpacity
        style={styles.avatarContainer}
        onPress={onPressAvatar}
        activeOpacity={0.8}
      >
        <UserAvatar
          size={44}
          uri={avatarUrl}
          initials={initials}
          style={{ marginRight: SPACING.md }}
        />
        <View style={styles.titleGroup}>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
          <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
        </View>
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.notificationButton,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
        onPress={onPressNotification}
        activeOpacity={0.7}
      >
        <Feather name="bell" size={20} color={colors.textPrimary} />
        {typeof notificationCount === 'number' && notificationCount > 0 ? (
          <View
            style={[
              styles.badgeContainer,
              {
                backgroundColor: colors.error || '#EF4444',
                borderColor: colors.background,
              },
            ]}
          >
            <Text style={styles.badgeText}>
              {notificationCount > 9 ? '9+' : notificationCount}
            </Text>
          </View>
        ) : null}
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.md,
    marginBottom: SPACING.md,
  },
  avatarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  titleGroup: {
    flex: 1,
  },
  subtitle: {
    fontSize: 12,
    marginBottom: 2,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  notificationButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badgeContainer: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
});
