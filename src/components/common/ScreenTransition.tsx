import React, { useEffect, useRef } from 'react';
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
 * Smoothly animates opacity (0.3 -> 1.0) and translateY (8 -> 0) over 180ms
 * whenever `transitionKey` changes, running 100% on the native UI thread.
 */
export const ScreenTransition: React.FC<ScreenTransitionProps> = ({
  children,
  transitionKey,
  style,
}) => {
  const opacityAnim = useRef(new Animated.Value(0.3)).current;
  const translateYAnim = useRef(new Animated.Value(8)).current;

  useEffect(() => {
    opacityAnim.stopAnimation();
    translateYAnim.stopAnimation();
    opacityAnim.setValue(0.3);
    translateYAnim.setValue(8);

    const anim = Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateYAnim, {
        toValue: 0,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    anim.start();

    return () => {
      anim.stop();
    };
  }, [transitionKey, opacityAnim, translateYAnim]);

  return (
    <Animated.View
      style={[
        styles.container,
        style,
        {
          opacity: opacityAnim,
          transform: [{ translateY: translateYAnim }],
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
  scaleTo = 0.98,
  style,
  accessibilityLabel,
}) => {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    if (disabled || !onPress) return;
    Animated.timing(scaleAnim, {
      toValue: scaleTo,
      duration: 80,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    if (disabled || !onPress) return;
    Animated.spring(scaleAnim, {
      toValue: 1,
      bounciness: 6,
      speed: 18,
      useNativeDriver: true,
    }).start();
  };

  if (!onPress) {
    return <Animated.View style={style}>{children}</Animated.View>;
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
      <Animated.View style={[style, { transform: [{ scale: scaleAnim }] }]}>
        {children}
      </Animated.View>
    </TouchableWithoutFeedback>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
