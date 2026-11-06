import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';

export interface UserAvatarProps {
  uri?: string | null;
  initials: string;
  size?: number;
  showEditBadge?: boolean;
  onEditPress?: () => void;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  uri,
  initials,
  size = 48,
  showEditBadge = false,
  onEditPress,
  loading = false,
  style,
}) => {
  const { colors } = useTheme();
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    // Reset error state if uri changes
    setImageError(false);
  }, [uri]);

  const hasValidImage = Boolean(uri && !imageError);
  const badgeSize = Math.max(20, Math.round(size * 0.32));
  const iconSize = Math.max(10, Math.round(size * 0.16));
  const fontSize = Math.max(12, Math.round(size * 0.36));

  const avatarContent = (
    <View
      style={[
        styles.avatarContainer,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: hasValidImage ? colors.surfaceSubtle : colors.primarySoft,
          borderColor: colors.primaryBorder,
        },
        style,
      ]}
    >
      {hasValidImage ? (
        <Image
          source={{ uri: uri! }}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
          }}
          resizeMode="cover"
          onError={() => setImageError(true)}
        />
      ) : (
        <Text
          style={[
            styles.initialsText,
            {
              fontSize,
              color: colors.primaryDark,
            },
          ]}
        >
          {(initials || 'PE').toUpperCase()}
        </Text>
      )}

      {loading && (
        <View
          style={[
            styles.loadingOverlay,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: 'rgba(0, 0, 0, 0.45)',
            },
          ]}
        >
          <ActivityIndicator size="small" color="#FFFFFF" />
        </View>
      )}

      {showEditBadge && (
        <View
          style={[
            styles.editBadge,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius: badgeSize / 2,
              backgroundColor: colors.primary,
              borderColor: colors.surface,
            },
          ]}
        >
          <Feather name="camera" size={iconSize} color="#FFFFFF" />
        </View>
      )}
    </View>
  );

  if (onEditPress) {
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onEditPress}
        disabled={loading}
      >
        {avatarContent}
      </TouchableOpacity>
    );
  }

  return avatarContent;
};

const styles = StyleSheet.create({
  avatarContainer: {
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
    position: 'relative',
  },
  initialsText: {
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2,
  },
});
