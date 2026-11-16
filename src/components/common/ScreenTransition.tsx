import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  TouchableWithoutFeedback,
  ViewStyle,
  StyleProp,
} from 'react-native';

export interface ScreenTransitionProps {
  children: React.ReactNode;
  transitionKey: string | number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Lightweight native-driver screen transition container.
 * Mounts each `transitionKey` directly at opacity 0.7 and smoothly fades to 1.0
 * over 140ms using Easing.out(Easing.quad) with zero vertical shift or paint flash.
 */
export const ScreenTransition: React.FC<ScreenTransitionProps> = ({
  children,
  transitionKey,
  style,
}) => {
  const fadeAnim = useMemo(() => new Animated.Value(0.7), [transitionKey]);

  useEffect(() => {
    const anim = Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 140,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });

    anim.start();

    return () => {
      anim.stop();
    };
  }, [fadeAnim]);

  return (
    <Animated.View
      key={transitionKey}
      style={[
        styles.container,
        style,
        {
          opacity: fadeAnim,
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

export interface PressableScaleProps {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  scaleTo?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * Tactile press-scale wrapper for dashboard cards, metric tiles, and interactive rows.
 * Uses React Native's built-in Animated API with `useNativeDriver: true`.
 */
export const PressableScale: React.FC<PressableScaleProps> = ({
  children,
  onPress,
  disabled = false,
  scaleTo = 0.985,
  style,
  accessibilityLabel,
}) => {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    if (disabled || !onPress) return;
    Animated.timing(scaleAnim, {
      toValue: scaleTo,
      duration: 70,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    if (disabled || !onPress) return;
    Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 8,
      tension: 140,
      useNativeDriver: true,
    }).start();
  };

  if (!onPress) {
    return <Animated.View style={[styles.pressableContainer, style]}>{children}</Animated.View>;
  }

  return (
    <TouchableWithoutFeedback
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View
        style={[
          styles.pressableContainer,
          style,
          { transform: [{ scale: scaleAnim }] },
        ]}
      >
        {children}
      </Animated.View>
    </TouchableWithoutFeedback>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  pressableContainer: {
    overflow: 'visible',
  },
});
