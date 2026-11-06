import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Easing,
  Dimensions,
  AccessibilityInfo,
  Platform,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { GREEN_PALETTE } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';

interface AnimatedWaveBackgroundProps {
  /**
   * Optional custom testID or accessibility label
   */
  testID?: string;
  /**
   * When true, disables horizontal/vertical animation loops
   */
  disableAnimation?: boolean;
}

/**
 * Generates a seamless 2-period sine-harmonic wave SVG path.
 * Period: W. Width: 2*W. Height: H.
 * Repeating the wave over 2 periods guarantees that shifting translateX
 * from 0 to -W produces a mathematically seamless, glitch-free loop.
 */
function createSeamlessWavePath(
  periodW: number,
  heightH: number,
  baseY: number,
  amplitudeA: number,
  phaseOffset: number = 0
): string {
  const points: string[] = [];
  const totalW = periodW * 2;

  // Start at bottom-left
  points.push(`M 0 ${heightH}`);
  // Line to initial wave height at x = 0
  const yStart = baseY + amplitudeA * Math.sin((phaseOffset / periodW) * 2 * Math.PI);
  points.push(`L 0 ${yStart.toFixed(1)}`);

  // Approximate sine wave across two periods with smooth cubic Bézier segments (4 per period)
  const segments = 8;
  const dx = totalW / segments;

  for (let i = 0; i < segments; i++) {
    const x0 = i * dx;
    const x1 = (i + 1) * dx;
    const angle0 = ((x0 + phaseOffset) / periodW) * 2 * Math.PI;
    const angle1 = ((x1 + phaseOffset) / periodW) * 2 * Math.PI;

    const y0 = baseY + amplitudeA * Math.sin(angle0);
    const y1 = baseY + amplitudeA * Math.sin(angle1);

    // Tangents for sine wave: dy/dx = A * (2*pi/W) * cos(angle)
    const slopeFactor = (2 * Math.PI) / periodW;
    const slope0 = amplitudeA * slopeFactor * Math.cos(angle0);
    const slope1 = amplitudeA * slopeFactor * Math.cos(angle1);

    // Cubic Bézier control points matching sine slopes
    const cpx1 = x0 + dx / 3;
    const cpy1 = y0 + (slope0 * dx) / 3;
    const cpx2 = x1 - dx / 3;
    const cpy2 = y1 - (slope1 * dx) / 3;

    points.push(
      `C ${cpx1.toFixed(1)} ${cpy1.toFixed(1)}, ${cpx2.toFixed(1)} ${cpy2.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`
    );
  }

  // Close the SVG path down to bottom-right and back to bottom-left
  points.push(`L ${totalW} ${heightH}`);
  points.push(`L 0 ${heightH}`);
  points.push('Z');

  return points.join(' ');
}

/**
 * AnimatedWaveBackground
 *
 * Provides a soothing, organic green wave backdrop for authentication screens.
 * Uses native driver transforms for 60 FPS performance without form re-renders.
 * Automatically respects user's reduced-motion preferences.
 */
export const AnimatedWaveBackground: React.FC<AnimatedWaveBackgroundProps> = ({
  testID = 'animated-wave-background',
  disableAnimation = false,
}) => {
  const { isDark, colors } = useTheme();
  const [reduceMotion, setReduceMotion] = useState(false);
  const windowWidth = Dimensions.get('window').width;
  const periodW = Math.max(windowWidth, 420);
  const waveHeight = 280;

  // Parallax animation values (useNativeDriver: true compatible)
  const wave1AnimX = useRef(new Animated.Value(0)).current;
  const wave1AnimY = useRef(new Animated.Value(0)).current;
  const wave2AnimX = useRef(new Animated.Value(0)).current;
  const wave2AnimY = useRef(new Animated.Value(0)).current;
  const wave3AnimX = useRef(new Animated.Value(0)).current;
  const wave3AnimY = useRef(new Animated.Value(0)).current;
  const wave4AnimX = useRef(new Animated.Value(0)).current;
  const wave4AnimY = useRef(new Animated.Value(0)).current;

  // Top gentle crest anim
  const topWaveAnimX = useRef(new Animated.Value(0)).current;

  // Detect system reduced motion accessibility setting
  useEffect(() => {
    let isMounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (isMounted) setReduceMotion(enabled);
    });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      }
    );

    return () => {
      isMounted = false;
      subscription?.remove();
    };
  }, []);

  // Animation lifecycle
  useEffect(() => {
    if (reduceMotion || disableAnimation) {
      wave1AnimX.setValue(0);
      wave1AnimY.setValue(0);
      wave2AnimX.setValue(0);
      wave2AnimY.setValue(0);
      wave3AnimX.setValue(0);
      wave3AnimY.setValue(0);
      wave4AnimX.setValue(0);
      wave4AnimY.setValue(0);
      topWaveAnimX.setValue(0);
      return;
    }

    // Helper for continuous horizontal looping with linear easing
    const createHorizontalLoop = (
      anim: Animated.Value,
      duration: number,
      reverse: boolean = false
    ) => {
      anim.setValue(reverse ? 1 : 0);
      return Animated.loop(
        Animated.timing(anim, {
          toValue: reverse ? 0 : 1,
          duration,
          easing: Easing.linear,
          useNativeDriver: true,
          isInteraction: false,
        })
      );
    };

    // Helper for vertical floating breathing effect
    const createVerticalOscillation = (
      anim: Animated.Value,
      duration: number
    ) => {
      return Animated.loop(
        Animated.sequence([
          Animated.timing(anim, {
            toValue: 1,
            duration: duration / 2,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
            isInteraction: false,
          }),
          Animated.timing(anim, {
            toValue: 0,
            duration: duration / 2,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
            isInteraction: false,
          }),
        ])
      );
    };

    // Parallax wave timings:
    // Layer 1 (Soft secondary #CAEDD0): 28s duration
    const animLoop1X = createHorizontalLoop(wave1AnimX, 28000, false);
    const animLoop1Y = createVerticalOscillation(wave1AnimY, 8000);

    // Layer 2 (Medium wave #85D594): 22s duration (reverse direction)
    const animLoop2X = createHorizontalLoop(wave2AnimX, 22000, true);
    const animLoop2Y = createVerticalOscillation(wave2AnimY, 7000);

    // Layer 3 (Prominent accent #41BE58): 17s duration
    const animLoop3X = createHorizontalLoop(wave3AnimX, 17000, false);
    const animLoop3Y = createVerticalOscillation(wave3AnimY, 6000);

    // Layer 4 (Darker depth #2D853D): 13s duration (reverse direction)
    const animLoop4X = createHorizontalLoop(wave4AnimX, 13000, true);
    const animLoop4Y = createVerticalOscillation(wave4AnimY, 5000);

    // Top gentle ambient aura: 32s
    const animTopLoopX = createHorizontalLoop(topWaveAnimX, 32000, false);

    // Start all animation loops
    animLoop1X.start();
    animLoop1Y.start();
    animLoop2X.start();
    animLoop2Y.start();
    animLoop3X.start();
    animLoop3Y.start();
    animLoop4X.start();
    animLoop4Y.start();
    animTopLoopX.start();

    // Clean up all animation loops on unmount or screen transition
    return () => {
      animLoop1X.stop();
      animLoop1Y.stop();
      animLoop2X.stop();
      animLoop2Y.stop();
      animLoop3X.stop();
      animLoop3Y.stop();
      animLoop4X.stop();
      animLoop4Y.stop();
      animTopLoopX.stop();
    };
  }, [
    reduceMotion,
    disableAnimation,
    wave1AnimX,
    wave1AnimY,
    wave2AnimX,
    wave2AnimY,
    wave3AnimX,
    wave3AnimY,
    wave4AnimX,
    wave4AnimY,
    topWaveAnimX,
  ]);

  // Memoized SVG paths (recalculated only if screen dimensions change)
  const pathLayer1 = useMemo(
    () => createSeamlessWavePath(periodW, waveHeight, 80, 24, 0),
    [periodW, waveHeight]
  );
  const pathLayer2 = useMemo(
    () => createSeamlessWavePath(periodW, waveHeight, 115, 28, periodW * 0.35),
    [periodW, waveHeight]
  );
  const pathLayer3 = useMemo(
    () => createSeamlessWavePath(periodW, waveHeight, 150, 22, periodW * 0.65),
    [periodW, waveHeight]
  );
  const pathLayer4 = useMemo(
    () => createSeamlessWavePath(periodW, waveHeight, 190, 18, periodW * 0.2),
    [periodW, waveHeight]
  );
  const pathTopCrest = useMemo(
    () => createSeamlessWavePath(periodW, 160, 45, 16, periodW * 0.5),
    [periodW]
  );

  // Parallax transform interpolations
  const transformWave1 = {
    transform: [
      {
        translateX: wave1AnimX.interpolate({
          inputRange: [0, 1],
          outputRange: [0, -periodW],
        }),
      },
      {
        translateY: wave1AnimY.interpolate({
          inputRange: [0, 1],
          outputRange: [-6, 6],
        }),
      },
    ],
  };

  const transformWave2 = {
    transform: [
      {
        translateX: wave2AnimX.interpolate({
          inputRange: [0, 1],
          outputRange: [0, -periodW],
        }),
      },
      {
        translateY: wave2AnimY.interpolate({
          inputRange: [0, 1],
          outputRange: [-7, 7],
        }),
      },
    ],
  };

  const transformWave3 = {
    transform: [
      {
        translateX: wave3AnimX.interpolate({
          inputRange: [0, 1],
          outputRange: [0, -periodW],
        }),
      },
      {
        translateY: wave3AnimY.interpolate({
          inputRange: [0, 1],
          outputRange: [-5, 5],
        }),
      },
    ],
  };

  const transformWave4 = {
    transform: [
      {
        translateX: wave4AnimX.interpolate({
          inputRange: [0, 1],
          outputRange: [0, -periodW],
        }),
      },
      {
        translateY: wave4AnimY.interpolate({
          inputRange: [0, 1],
          outputRange: [-4, 4],
        }),
      },
    ],
  };

  const transformTop = {
    transform: [
      {
        translateX: topWaveAnimX.interpolate({
          inputRange: [0, 1],
          outputRange: [0, -periodW],
        }),
      },
    ],
  };

  return (
    <View
      style={styles.container}
      pointerEvents="none"
      accessibilityElementsHidden={true}
      importantForAccessibility="no-hide-descendants"
      testID={testID}
    >
      {/* Base soothing green background #ECF8EE / wireframe dark #101E15 */}
      <View style={[styles.baseCanvas, { backgroundColor: colors.background }]} />

      {/* Top gentle ambient aura */}
      <View style={styles.topContainer}>
        <Animated.View style={[styles.waveRow, transformTop]}>
          <Svg
            width={periodW * 2}
            height={160}
            viewBox={`0 0 ${periodW * 2} 160`}
          >
            <Path
              d={pathTopCrest}
              fill={isDark ? '#17281C' : GREEN_PALETTE[100]}
              opacity={0.35}
            />
          </Svg>
        </Animated.View>
      </View>

      {/* Bottom organic parallax green waves */}
      <View style={styles.bottomContainer}>
        {/* Layer 1: Soft secondary wave */}
        <Animated.View style={[styles.waveRow, transformWave1]}>
          <Svg
            width={periodW * 2}
            height={waveHeight}
            viewBox={`0 0 ${periodW * 2} ${waveHeight}`}
          >
            <Path
              d={pathLayer1}
              fill={isDark ? '#17281C' : GREEN_PALETTE[100]}
              opacity={0.9}
            />
          </Svg>
        </Animated.View>

        {/* Layer 2: Medium green wave */}
        <Animated.View style={[styles.waveRow, transformWave2]}>
          <Svg
            width={periodW * 2}
            height={waveHeight}
            viewBox={`0 0 ${periodW * 2} ${waveHeight}`}
          >
            <Path
              d={pathLayer2}
              fill={isDark ? '#243D2C' : GREEN_PALETTE[300]}
              opacity={0.65}
            />
          </Svg>
        </Animated.View>

        {/* Layer 3: Prominent accent wave */}
        <Animated.View style={[styles.waveRow, transformWave3]}>
          <Svg
            width={periodW * 2}
            height={waveHeight}
            viewBox={`0 0 ${periodW * 2} ${waveHeight}`}
          >
            <Path
              d={pathLayer3}
              fill={isDark ? '#2C7542' : GREEN_PALETTE[500]}
              opacity={0.45}
            />
          </Svg>
        </Animated.View>

        {/* Layer 4: Subtle depth wave */}
        <Animated.View style={[styles.waveRow, transformWave4]}>
          <Svg
            width={periodW * 2}
            height={waveHeight}
            viewBox={`0 0 ${periodW * 2} ${waveHeight}`}
          >
            <Path
              d={pathLayer4}
              fill={isDark ? '#365D42' : GREEN_PALETTE[700]}
              opacity={0.25}
            />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    zIndex: 0,
  },
  baseCanvas: {
    ...StyleSheet.absoluteFill,
    backgroundColor: GREEN_PALETTE[50],
  },
  topContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 160,
    overflow: 'hidden',
    transform: [{ rotate: '180deg' }],
  },
  bottomContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 280,
    overflow: 'hidden',
  },
  waveRow: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: '200%',
  },
});
