import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import Svg, { Circle } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { RADIUS, SPACING } from '../../constants/theme';
import { Button } from '../common/Button';
import { Activity } from '../../types';
import {
  BiometricVerificationSession,
  EnrolledBiometricTemplate,
  FacialVerificationEngine,
  VerificationSessionSnapshot,
} from '../../utils/facialVerificationEngine';
import { FACIAL_BIOMETRIC_WORKER_HTML } from '../../utils/facialWorkerHtml';

interface FacialVerificationModalProps {
  visible: boolean;
  activity: Activity | null;
  userId: string;
  userName?: string;
  enrolledEmbedding?: number[] | null;
  onClose: () => void;
  onVerificationSuccess: (confidencePercent: number) => void;
  onBypassVerification: () => void;
  onEnrollFaceNow?: () => void;
}

type FaceCaptureMode = 'live_webview' | 'native_capture';

const RING_SIZE = 240;
const RING_STROKE = 6;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const FacialVerificationModal: React.FC<
  FacialVerificationModalProps
> = (props) => {
  if (!props.visible) return null;
  return <FacialVerificationModalContent {...props} />;
};

const FacialVerificationModalContent: React.FC<
  FacialVerificationModalProps
> = ({
  visible,
  activity,
  userId,
  userName = 'Student',
  enrolledEmbedding,
  onClose,
  onVerificationSuccess,
  onBypassVerification,
  onEnrollFaceNow,
}) => {
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();

  const sessionRef = useRef<BiometricVerificationSession>(
    new BiometricVerificationSession(enrolledEmbedding || [])
  );

  const [captureMode, setCaptureMode] = useState<FaceCaptureMode>('live_webview');
  const [isWebViewReady, setIsWebViewReady] = useState(false);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isWorkerReady, setIsWorkerReady] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [webViewKey, setWebViewKey] = useState(0);

  const [snapshot, setSnapshot] = useState<VerificationSessionSnapshot>(() => ({
    stage: 'liveness',
    livenessConfirmed: false,
    blinkPhase: 'await_open',
    probeProgress: 0,
    attemptsRemaining: 3,
    matchConfidence: 0,
    guidanceMessage:
      'Step 1/2: Position your face inside the circle and blink once',
  }));
  const [hasBaseline, setHasBaseline] = useState<boolean>(
    Boolean(enrolledEmbedding && enrolledEmbedding.length > 0)
  );

  const cameraRef = useRef<CameraView | null>(null);
  const webViewRef = useRef<WebView<object> | null>(null);
  const captureModeRef = useRef<FaceCaptureMode>('live_webview');
  const frameLoopRef = useRef<boolean>(false);
  const isCapturingRef = useRef<boolean>(false);
  const liveStartedRef = useRef<boolean>(false);
  const liveFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const verificationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didSucceedRef = useRef<boolean>(false);

  const clearFallbackTimer = useCallback(() => {
    if (liveFallbackTimerRef.current) {
      clearTimeout(liveFallbackTimerRef.current);
      liveFallbackTimerRef.current = null;
    }
  }, []);

  const activateNativeFallback = useCallback(() => {
    if (captureModeRef.current === 'native_capture') return;
    clearFallbackTimer();
    captureModeRef.current = 'native_capture';
    setCaptureMode('native_capture');
    setIsCameraReady(false);
    webViewRef.current?.injectJavaScript(
      'window.stopLiveFaceCamera && window.stopLiveFaceCamera(); true;'
    );
  }, [clearFallbackTimer]);

  const stopCameraAndWorker = useCallback(() => {
    clearFallbackTimer();
    if (verificationTimerRef.current) {
      clearTimeout(verificationTimerRef.current);
      verificationTimerRef.current = null;
    }
    frameLoopRef.current = false;
    isCapturingRef.current = false;
    liveStartedRef.current = false;
    webViewRef.current?.injectJavaScript(
      'window.cleanupFaceLandmarker && window.cleanupFaceLandmarker(); true;'
    );
  }, [clearFallbackTimer]);

  const handleClose = useCallback(() => {
    stopCameraAndWorker();
    onClose();
  }, [stopCameraAndWorker, onClose]);

  const resetVerification = useCallback(() => {
    didSucceedRef.current = false;
    sessionRef.current.reset();
    setSnapshot(
      sessionRef.current.getSnapshot(
        'Step 1/2: Center your face and blink once to confirm liveness'
      )
    );
    frameLoopRef.current = true;
    webViewRef.current?.injectJavaScript(
      'window.setFaceTrackingActive && window.setFaceTrackingActive(true); true;'
    );
  }, []);

  const handleRetryModel = useCallback(() => {
    clearFallbackTimer();
    liveStartedRef.current = false;
    captureModeRef.current = 'live_webview';
    setCaptureMode('live_webview');
    setModelError(null);
    setIsWebViewReady(false);
    setIsWorkerReady(false);
    setIsCameraReady(false);
    setWebViewKey((k) => k + 1);
  }, [clearFallbackTimer]);

  // Load enrolled baseline & optional local multi-angle template when modal opens
  useEffect(() => {
    let isMounted = true;
    if (visible && userId) {
      didSucceedRef.current = false;
      frameLoopRef.current = true;
      liveStartedRef.current = false;
      captureModeRef.current = 'live_webview';

      Promise.all([
        FacialVerificationEngine.getLocalEnrolledEmbedding(userId),
        FacialVerificationEngine.getLocalEnrolledTemplate(userId),
      ]).then(([localEmbedding, localTemplate]) => {
        if (!isMounted) return;
        const resolvedBaseline =
          enrolledEmbedding && enrolledEmbedding.length > 0
            ? enrolledEmbedding
            : localTemplate?.frontEmbedding || localEmbedding || [];
        const resolvedTemplate: EnrolledBiometricTemplate | null =
          localTemplate || null;
        sessionRef.current.reset(resolvedBaseline, resolvedTemplate);
        setHasBaseline(resolvedBaseline.length > 0);
        setSnapshot(
          sessionRef.current.getSnapshot(
            resolvedBaseline.length > 0
              ? 'Step 1/2: Center your face and blink once to confirm liveness'
              : 'No enrolled baseline found. Please enroll your face in Profile first.'
          )
        );
      });
    } else if (!visible) {
      stopCameraAndWorker();
    }

    return () => {
      isMounted = false;
      stopCameraAndWorker();
    };
  }, [visible, userId, enrolledEmbedding, stopCameraAndWorker]);

  // Primary Mode (live_webview): start getUserMedia front camera
  useEffect(() => {
    if (
      !visible ||
      !permission?.granted ||
      !isWebViewReady ||
      captureMode !== 'live_webview' ||
      liveStartedRef.current
    ) {
      return;
    }
    liveStartedRef.current = true;
    clearFallbackTimer();
    liveFallbackTimerRef.current = setTimeout(() => {
      if (captureModeRef.current === 'live_webview') {
        activateNativeFallback();
      }
    }, 5000);

    webViewRef.current?.injectJavaScript(
      'window.startLiveFaceCamera && window.startLiveFaceCamera(); true;'
    );
  }, [
    visible,
    permission?.granted,
    isWebViewReady,
    captureMode,
    clearFallbackTimer,
    activateNativeFallback,
  ]);

  // Sync live face inference active state
  useEffect(() => {
    if (captureMode !== 'live_webview' || !isWebViewReady) return;
    const active =
      visible &&
      isCameraReady &&
      isWorkerReady &&
      hasBaseline &&
      snapshot.stage !== 'matched' &&
      snapshot.stage !== 'exhausted';
    webViewRef.current?.injectJavaScript(
      `window.setFaceTrackingActive && window.setFaceTrackingActive(${active ? 'true' : 'false'}); true;`
    );
  }, [
    visible,
    captureMode,
    isWebViewReady,
    isCameraReady,
    isWorkerReady,
    hasBaseline,
    snapshot.stage,
  ]);

  // Fallback Native Capture Loop
  const captureNativeFrame = useCallback(async () => {
    if (
      captureModeRef.current !== 'native_capture' ||
      !frameLoopRef.current ||
      isCapturingRef.current ||
      !isCameraReady ||
      !isWorkerReady ||
      !cameraRef.current ||
      !hasBaseline ||
      snapshot.stage === 'matched' ||
      snapshot.stage === 'exhausted'
    ) {
      return;
    }

    try {
      isCapturingRef.current = true;
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.3,
        base64: true,
        skipProcessing: false,
        shutterSound: false,
      });

      if (photo?.base64 && webViewRef.current && frameLoopRef.current) {
        const js = `window.processBase64Frame && window.processBase64Frame(${JSON.stringify(
          photo.base64
        )}, ${Date.now()}, 1); true;`;
        webViewRef.current.injectJavaScript(js);
      }
    } catch {
      // Transient capture failure
    } finally {
      isCapturingRef.current = false;
    }
  }, [isCameraReady, isWorkerReady, hasBaseline, snapshot.stage]);

  useEffect(() => {
    if (
      captureMode !== 'native_capture' ||
      !visible ||
      !isCameraReady ||
      !isWorkerReady ||
      !hasBaseline ||
      snapshot.stage === 'matched' ||
      snapshot.stage === 'exhausted'
    ) {
      return;
    }
    const interval = setInterval(() => {
      captureNativeFrame();
    }, 220);
    return () => clearInterval(interval);
  }, [
    captureMode,
    visible,
    isCameraReady,
    isWorkerReady,
    hasBaseline,
    snapshot.stage,
    captureNativeFrame,
  ]);

  const handleWorkerMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const data = JSON.parse(event.nativeEvent.data);

        if (data.type === 'WEBVIEW_READY') {
          setIsWebViewReady(true);
          return;
        }

        if (data.type === 'LIVE_CAMERA_READY') {
          clearFallbackTimer();
          setIsCameraReady(true);
          return;
        }

        if (data.type === 'LIVE_CAMERA_UNAVAILABLE') {
          activateNativeFallback();
          return;
        }

        if (data.type === 'MODEL_READY') {
          setIsWorkerReady(true);
          setModelError(null);
          return;
        }

        if (data.type === 'MODEL_ERROR') {
          setModelError(
            data.error ||
              'Failed to load MediaPipe Face Landmarker. Check internet connectivity or request teacher review.'
          );
          return;
        }

        if (didSucceedRef.current) return;

        if (data.type === 'NO_FACE') {
          setSnapshot((prev) =>
            prev.stage === 'matched' || prev.stage === 'exhausted'
              ? prev
              : sessionRef.current.getSnapshot(
                  'Looking for face... Center your face inside the circle.'
                )
          );
          return;
        }

        if (data.type === 'FACE_ERROR') {
          setSnapshot((prev) =>
            prev.stage === 'matched' || prev.stage === 'exhausted'
              ? prev
              : sessionRef.current.getSnapshot(
                  data.message || 'Only one student face should be visible.'
                )
          );
          return;
        }

        if (data.type === 'FACE_EMBEDDING' && Array.isArray(data.embedding)) {
          const nextSnap = sessionRef.current.processFrame({
            embedding: data.embedding,
            alignment: data.alignment || {
              yaw: 0,
              pitch: 0,
              roll: 0,
              isAligned: false,
            },
            liveness: data.liveness || {
              avgEar: 0.25,
              isBlinking: false,
              eyesOpen: true,
            },
            quality: data.quality,
            faceCount: data.faceCount ?? 1,
            timestampMs: data.timestampMs || Date.now(),
          });

          setSnapshot(nextSnap);

          if (nextSnap.stage === 'matched' && !didSucceedRef.current) {
            didSucceedRef.current = true;
            frameLoopRef.current = false;
            webViewRef.current?.injectJavaScript(
              'window.setFaceTrackingActive && window.setFaceTrackingActive(false); true;'
            );

            verificationTimerRef.current = setTimeout(() => {
              stopCameraAndWorker();
              onVerificationSuccess(nextSnap.matchConfidence);
              onClose();
            }, 850);
          } else if (nextSnap.stage === 'exhausted') {
            frameLoopRef.current = false;
            webViewRef.current?.injectJavaScript(
              'window.setFaceTrackingActive && window.setFaceTrackingActive(false); true;'
            );
          }
        }
      } catch {
        // Ignore malformed bridge message
      }
    },
    [
      clearFallbackTimer,
      activateNativeFallback,
      stopCameraAndWorker,
      onVerificationSuccess,
      onClose,
    ]
  );

  if (!visible) return null;

  const overallProgress =
    snapshot.stage === 'matched'
      ? 1
      : snapshot.livenessConfirmed
      ? 0.5 + snapshot.probeProgress * 0.5
      : snapshot.blinkPhase === 'eyes_closed'
      ? 0.35
      : 0.15;

  const progressDashOffset =
    RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, overallProgress)));

  const ringStrokeColor =
    snapshot.stage === 'matched'
      ? colors.primary
      : snapshot.stage === 'mismatch' || snapshot.stage === 'exhausted'
      ? colors.error
      : snapshot.livenessConfirmed
      ? colors.primary
      : colors.warning;

  const showLiveWebView =
    Boolean(permission?.granted) && captureMode === 'live_webview' && !modelError;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <SafeAreaView
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flex: 1, paddingRight: SPACING.sm }}>
            <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
              Pre-Assessment Identity Gate
            </Text>
            <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
              {activity?.exerciseType || 'Exercise'} • Liveness + 1:1 Biometric Match
            </Text>
          </View>
          <TouchableOpacity
            onPress={handleClose}
            style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
          >
            <Feather name="x" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Camera Permission Gate */}
        {!permission?.granted ? (
          <View style={styles.permissionBox}>
            <Feather name="shield" size={48} color={colors.primary} />
            <Text
              style={[styles.permissionTitle, { color: colors.textPrimary }]}
            >
              Identity Verification Required
            </Text>
            <Text
              style={[
                styles.permissionText,
                { color: colors.textSecondary },
              ]}
            >
              Please grant camera access to confirm live presence and verify
              your student identity before starting your exercise assessment.
            </Text>
            <Button
              title={
                permission?.canAskAgain === false
                  ? 'Open Device Settings'
                  : 'Grant Camera Access'
              }
              onPress={
                permission?.canAskAgain === false
                  ? () => Linking.openSettings()
                  : requestPermission
              }
              variant="primary"
              style={{ marginTop: SPACING.md }}
            />
          </View>
        ) : (
          <View style={styles.content}>
            {/* Viewfinder Container */}
            <View
              style={[
                styles.viewfinderWrapper,
                { borderColor: colors.border, backgroundColor: '#0F172A' },
              ]}
            >
              {/* Persistent MediaPipe Face WebView */}
              <View
                style={showLiveWebView ? StyleSheet.absoluteFill : styles.hiddenWorker}
                pointerEvents="none"
              >
                <WebView
                  key={`face-verify-wv-${webViewKey}`}
                  ref={webViewRef}
                  style={styles.liveWebView}
                  originWhitelist={['*']}
                  androidLayerType="hardware"
                  source={{
                    html: FACIAL_BIOMETRIC_WORKER_HTML,
                    baseUrl: 'https://cdn.jsdelivr.net',
                  }}
                  onMessage={handleWorkerMessage}
                  onLoadEnd={() => setIsWebViewReady(true)}
                  mediaPlaybackRequiresUserAction={false}
                  allowsInlineMediaPlayback={true}
                  mediaCapturePermissionGrantType="grant"
                  javaScriptEnabled={true}
                  domStorageEnabled={true}
                  mixedContentMode="never"
                />
              </View>

              {/* Fallback Native CameraView */}
              {captureMode === 'native_capture' && !modelError && (
                <CameraView
                  ref={cameraRef}
                  style={StyleSheet.absoluteFill}
                  facing="front"
                  animateShutter={false}
                  onCameraReady={() => setIsCameraReady(true)}
                />
              )}

              {/* Loading / Model Error Overlay */}
              {modelError ? (
                <View style={styles.modelOverlay}>
                  <Feather name="wifi-off" size={38} color={colors.warning} />
                  <Text style={styles.modelOverlayTitle}>
                    Biometric Model Unavailable
                  </Text>
                  <Text style={styles.modelOverlayText}>{modelError}</Text>
                  <Button
                    title="Retry Loading Model"
                    variant="primary"
                    onPress={handleRetryModel}
                    style={{ marginTop: SPACING.md }}
                  />
                </View>
              ) : !isWorkerReady || !isCameraReady ? (
                <View style={styles.modelOverlay}>
                  <ActivityIndicator size="large" color={colors.primaryLight} />
                  <Text style={styles.modelOverlayTitle}>
                    Preparing Biometric Gate...
                  </Text>
                  <Text style={styles.modelOverlayText}>
                    Starting front camera and anti-spoofing liveness check
                  </Text>
                </View>
              ) : null}

              {/* Circular Target Frame + Progress Ring */}
              {!modelError && isWorkerReady && isCameraReady && (
                <View style={styles.overlayContainer} pointerEvents="none">
                  <View
                    style={[
                      styles.stepBadge,
                      {
                        backgroundColor:
                          snapshot.stage === 'matched'
                            ? colors.primary
                            : 'rgba(15, 23, 42, 0.82)',
                      },
                    ]}
                  >
                    <Feather
                      name={
                        snapshot.stage === 'matched'
                          ? 'check'
                          : snapshot.livenessConfirmed
                          ? 'shield'
                          : 'eye'
                      }
                      size={15}
                      color={
                        snapshot.stage === 'matched'
                          ? '#FFFFFF'
                          : colors.primaryLight
                      }
                    />
                    <Text style={styles.stepBadgeText}>
                      {snapshot.stage === 'matched'
                        ? 'IDENTITY VERIFIED'
                        : snapshot.livenessConfirmed
                        ? 'HOLD STILL • VERIFYING'
                        : 'BLINK ONCE TO PROVE LIVENESS'}
                    </Text>
                  </View>

                  <View style={styles.ringWrapper}>
                    <Svg width={RING_SIZE} height={RING_SIZE}>
                      <Circle
                        cx={RING_SIZE / 2}
                        cy={RING_SIZE / 2}
                        r={RING_RADIUS}
                        stroke="rgba(255,255,255,0.28)"
                        strokeWidth={RING_STROKE}
                        fill="transparent"
                      />
                      <Circle
                        cx={RING_SIZE / 2}
                        cy={RING_SIZE / 2}
                        r={RING_RADIUS}
                        stroke={ringStrokeColor}
                        strokeWidth={RING_STROKE}
                        strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
                        strokeDashoffset={progressDashOffset}
                        strokeLinecap="round"
                        fill="transparent"
                        rotation="-90"
                        origin={`${RING_SIZE / 2}, ${RING_SIZE / 2}`}
                      />
                    </Svg>
                  </View>
                </View>
              )}

              {/* Live Status Pill */}
              <View
                style={[
                  styles.statusBanner,
                  {
                    backgroundColor:
                      snapshot.stage === 'matched'
                        ? colors.primarySoft
                        : snapshot.stage === 'exhausted' ||
                          snapshot.stage === 'mismatch'
                        ? colors.errorLight
                        : colors.surfaceSecondary,
                    borderColor:
                      snapshot.stage === 'matched'
                        ? colors.primaryBorder
                        : snapshot.stage === 'exhausted' ||
                          snapshot.stage === 'mismatch'
                        ? colors.errorBorder
                        : colors.border,
                  },
                ]}
              >
                <Feather
                  name={
                    snapshot.stage === 'matched'
                      ? 'check-circle'
                      : snapshot.stage === 'exhausted' ||
                        snapshot.stage === 'mismatch'
                      ? 'alert-triangle'
                      : 'shield'
                  }
                  size={15}
                  color={
                    snapshot.stage === 'matched'
                      ? colors.primary
                      : snapshot.stage === 'exhausted' ||
                        snapshot.stage === 'mismatch'
                      ? colors.error
                      : colors.primary
                  }
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    styles.statusText,
                    {
                      color:
                        snapshot.stage === 'matched'
                          ? colors.primary
                          : snapshot.stage === 'exhausted' ||
                            snapshot.stage === 'mismatch'
                          ? colors.error
                          : colors.textPrimary,
                    },
                  ]}
                  numberOfLines={2}
                >
                  {snapshot.guidanceMessage}
                </Text>
              </View>
            </View>

            {/* Bottom Decision / Verification Status Card */}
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
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.studentNameLabel,
                      { color: colors.textPrimary },
                    ]}
                  >
                    Student: {userName}
                  </Text>
                  <Text
                    style={[
                      styles.biometricTypeLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    1:1 Cosine Verification • Attempts Left: {snapshot.attemptsRemaining}
                    {typeof snapshot.processingTimeMs === 'number'
                      ? ` • ${(snapshot.processingTimeMs / 1000).toFixed(1)}s`
                      : ''}
                  </Text>
                </View>
                {snapshot.stage === 'verifying' ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : snapshot.matchConfidence > 0 ? (
                  <View
                    style={[
                      styles.confidenceChip,
                      {
                        backgroundColor:
                          snapshot.stage === 'matched'
                            ? colors.primarySoft
                            : colors.warningLight,
                        borderColor:
                          snapshot.stage === 'matched'
                            ? colors.primaryBorder
                            : colors.warningBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.confidenceChipText,
                        {
                          color:
                            snapshot.stage === 'matched'
                              ? colors.primary
                              : colors.warning,
                        },
                      ]}
                    >
                      {snapshot.matchConfidence}% Match
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* 2-Stage Verification Checklist */}
              <View style={styles.checksRow}>
                <View
                  style={[
                    styles.checkPill,
                    {
                      backgroundColor: snapshot.livenessConfirmed
                        ? colors.primarySoft
                        : colors.warningLight,
                      borderColor: snapshot.livenessConfirmed
                        ? colors.primaryBorder
                        : colors.warningBorder,
                    },
                  ]}
                >
                  <Feather
                    name={snapshot.livenessConfirmed ? 'check-circle' : 'eye'}
                    size={13}
                    color={
                      snapshot.livenessConfirmed
                        ? colors.primary
                        : colors.warning
                    }
                    style={{ marginRight: 5 }}
                  />
                  <Text
                    style={[
                      styles.checkPillText,
                      {
                        color: snapshot.livenessConfirmed
                          ? colors.primary
                          : colors.warning,
                      },
                    ]}
                  >
                    1. Blink Liveness
                  </Text>
                </View>

                <View
                  style={[
                    styles.checkPill,
                    {
                      backgroundColor:
                        snapshot.stage === 'matched'
                          ? colors.primarySoft
                          : colors.surfaceSubtle,
                      borderColor:
                        snapshot.stage === 'matched'
                          ? colors.primaryBorder
                          : colors.border,
                    },
                  ]}
                >
                  <Feather
                    name={
                      snapshot.stage === 'matched' ? 'check-circle' : 'user-check'
                    }
                    size={13}
                    color={
                      snapshot.stage === 'matched'
                        ? colors.primary
                        : colors.textMuted
                    }
                    style={{ marginRight: 5 }}
                  />
                  <Text
                    style={[
                      styles.checkPillText,
                      {
                        color:
                          snapshot.stage === 'matched'
                            ? colors.primary
                            : colors.textSecondary,
                      },
                    ]}
                  >
                    2. 1:1 Face Match
                  </Text>
                </View>
              </View>

              {/* Actions on Missing Baseline, Exhausted Attempts, or Model Error */}
              {!hasBaseline ? (
                <View style={styles.exhaustedActionContainer}>
                  <Text
                    style={[
                      styles.exhaustedNotice,
                      { color: colors.textSecondary },
                    ]}
                  >
                    No enrolled facial biometric baseline was found for your account. Enroll your face now or request manual instructor review.
                  </Text>
                  {onEnrollFaceNow ? (
                    <Button
                      title="Enroll Face Now"
                      variant="primary"
                      onPress={() => {
                        stopCameraAndWorker();
                        onClose();
                        onEnrollFaceNow();
                      }}
                      style={{ marginBottom: SPACING.sm }}
                    />
                  ) : null}
                  <Button
                    title="Request Teacher Review / Flag Identity"
                    variant={onEnrollFaceNow ? 'outline' : 'primary'}
                    onPress={() => {
                      stopCameraAndWorker();
                      onBypassVerification();
                      onClose();
                    }}
                  />
                </View>
              ) : snapshot.stage === 'exhausted' || modelError ? (
                <View style={styles.exhaustedActionContainer}>
                  <Text
                    style={[
                      styles.exhaustedNotice,
                      { color: colors.textSecondary },
                    ]}
                  >
                    If lighting conditions or camera issues prevent automatic
                    matching, you may request manual instructor review to
                    proceed with your exercise assessment.
                  </Text>
                  <Button
                    title="Request Teacher Review / Flag Identity"
                    variant="primary"
                    onPress={() => {
                      stopCameraAndWorker();
                      onBypassVerification();
                      onClose();
                    }}
                    style={{ marginBottom: SPACING.sm }}
                  />
                  {snapshot.stage === 'exhausted' && (
                    <Button
                      title="Retry Verification"
                      variant="outline"
                      onPress={resetVerification}
                    />
                  )}
                </View>
              ) : null}
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    padding: SPACING.xs,
    borderRadius: RADIUS.full,
  },
  content: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  permissionTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  permissionText: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  viewfinderWrapper: {
    flex: 1,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    borderWidth: 1,
    position: 'relative',
  },
  liveWebView: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  overlayContainer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringWrapper: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    marginBottom: 12,
  },
  stepBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  modelOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  modelOverlayTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginTop: SPACING.md,
    textAlign: 'center',
  },
  modelOverlayText: {
    color: '#CBD5E1',
    fontSize: 12,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 18,
  },
  statusBanner: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  infoCard: {
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    marginTop: SPACING.sm,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  studentNameLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  biometricTypeLabel: {
    fontSize: 11,
    marginTop: 2,
  },
  confidenceChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  confidenceChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  checksRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: SPACING.sm,
  },
  checkPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  checkPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  exhaustedActionContainer: {
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.2)',
  },
  exhaustedNotice: {
    fontSize: 11,
    lineHeight: 16,
    marginBottom: SPACING.md,
  },
  hiddenWorker: {
    width: 1,
    height: 1,
    opacity: 0,
    position: 'absolute',
    top: -1000,
    left: -1000,
  },
});
