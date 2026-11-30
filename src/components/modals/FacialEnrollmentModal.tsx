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
import {
  BiometricEnrollmentSession,
  ENROLLMENT_STEPS,
  EnrollmentStepSnapshot,
  FacialVerificationEngine,
} from '../../utils/facialVerificationEngine';
import { FACIAL_BIOMETRIC_WORKER_HTML } from '../../utils/facialWorkerHtml';
import { AuthService } from '../../services/authService';

interface FacialEnrollmentModalProps {
  visible: boolean;
  userId: string;
  userName?: string;
  onClose: () => void;
  onEnrollmentSuccess: (embedding: number[]) => void;
}

type FaceCaptureMode = 'live_webview' | 'native_capture';

const RING_SIZE = 246;
const RING_STROKE = 6;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const FacialEnrollmentModal: React.FC<FacialEnrollmentModalProps> = (
  props
) => {
  if (!props.visible) return null;
  return <FacialEnrollmentModalContent {...props} />;
};

const FacialEnrollmentModalContent: React.FC<FacialEnrollmentModalProps> = ({
  visible,
  userId,
  userName = 'Student',
  onClose,
  onEnrollmentSuccess,
}) => {
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();

  const sessionRef = useRef<BiometricEnrollmentSession>(
    new BiometricEnrollmentSession()
  );
  const [captureMode, setCaptureMode] = useState<FaceCaptureMode>('live_webview');
  const [isWebViewReady, setIsWebViewReady] = useState(false);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isWorkerReady, setIsWorkerReady] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [webViewKey, setWebViewKey] = useState(0);

  const [snapshot, setSnapshot] = useState<EnrollmentStepSnapshot>(() => ({
    currentStepIndex: 0,
    currentStep: ENROLLMENT_STEPS[0],
    completedSteps: [],
    stepProgress: 0,
    overallProgress: 0,
    isStepConditionMet: false,
    guidanceMessage: 'Position your face inside the circle',
    isComplete: false,
  }));
  const [liveYaw, setLiveYaw] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const cameraRef = useRef<CameraView | null>(null);
  const webViewRef = useRef<WebView<object> | null>(null);
  const captureModeRef = useRef<FaceCaptureMode>('live_webview');
  const frameLoopRef = useRef<boolean>(false);
  const isCapturingRef = useRef<boolean>(false);
  const liveStartedRef = useRef<boolean>(false);
  const liveFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFinalizingRef = useRef<boolean>(false);
  const completionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    if (completionTimerRef.current) {
      clearTimeout(completionTimerRef.current);
      completionTimerRef.current = null;
    }
    frameLoopRef.current = false;
    isCapturingRef.current = false;
    liveStartedRef.current = false;
    webViewRef.current?.injectJavaScript(
      'window.cleanupFaceLandmarker && window.cleanupFaceLandmarker(); true;'
    );
  }, [clearFallbackTimer]);

  const resetEnrollment = useCallback(() => {
    sessionRef.current.reset();
    isFinalizingRef.current = false;
    setIsSaving(false);
    setIsComplete(false);
    setErrorMessage(null);
    setLiveYaw(0);
    setSnapshot(
      sessionRef.current.getSnapshot('Position your face inside the circle')
    );
    frameLoopRef.current = true;
    webViewRef.current?.injectJavaScript(
      'window.setFaceTrackingActive && window.setFaceTrackingActive(true); true;'
    );
  }, []);

  const handleClose = useCallback(() => {
    stopCameraAndWorker();
    onClose();
  }, [stopCameraAndWorker, onClose]);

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

  // Reset session when modal closes/unmounts
  useEffect(() => {
    if (visible) {
      sessionRef.current.reset();
      isFinalizingRef.current = false;
      frameLoopRef.current = true;
      liveStartedRef.current = false;
      captureModeRef.current = 'live_webview';
    } else {
      stopCameraAndWorker();
    }
    return () => {
      stopCameraAndWorker();
    };
  }, [visible, stopCameraAndWorker]);

  // Primary Mode (live_webview): start getUserMedia front camera once permission & WebView ready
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

  // Pause/resume live face inference when saving or complete
  useEffect(() => {
    if (captureMode !== 'live_webview' || !isWebViewReady) return;
    const active = visible && isCameraReady && isWorkerReady && !isSaving && !isComplete;
    webViewRef.current?.injectJavaScript(
      `window.setFaceTrackingActive && window.setFaceTrackingActive(${active ? 'true' : 'false'}); true;`
    );
  }, [visible, captureMode, isWebViewReady, isCameraReady, isWorkerReady, isSaving, isComplete]);

  // Fallback Native Capture Loop (only when getUserMedia is unavailable)
  const captureNativeFrame = useCallback(async () => {
    if (
      captureModeRef.current !== 'native_capture' ||
      !frameLoopRef.current ||
      isCapturingRef.current ||
      !isCameraReady ||
      !isWorkerReady ||
      !cameraRef.current ||
      isSaving ||
      isComplete ||
      isFinalizingRef.current
    ) {
      return;
    }

    try {
      isCapturingRef.current = true;
      // skipProcessing: false ensures Android EXIF rotates the selfie upright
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
  }, [isCameraReady, isWorkerReady, isSaving, isComplete]);

  useEffect(() => {
    if (
      captureMode !== 'native_capture' ||
      !visible ||
      !isCameraReady ||
      !isWorkerReady ||
      isComplete ||
      isSaving
    ) {
      return;
    }
    const interval = setInterval(() => {
      captureNativeFrame();
    }, 220);
    return () => clearInterval(interval);
  }, [captureMode, visible, isCameraReady, isWorkerReady, isComplete, isSaving, captureNativeFrame]);

  const persistCompletedEnrollment = useCallback(
    async (completedSnap: EnrollmentStepSnapshot) => {
      if (isFinalizingRef.current) return;
      if (!completedSnap.template || !completedSnap.finalResult?.normalizedMeanEmbedding) {
        return;
      }

      isFinalizingRef.current = true;
      frameLoopRef.current = false;
      setIsSaving(true);
      webViewRef.current?.injectJavaScript(
        'window.setFaceTrackingActive && window.setFaceTrackingActive(false); true;'
      );

      const template = completedSnap.template;
      const meanEmbedding = template.frontEmbedding;

      try {
        let localSaved = false;
        let cloudSaved = false;
        let lastErr: unknown = null;

        try {
          await FacialVerificationEngine.saveEnrolledTemplateLocally(userId, template);
          localSaved = true;
        } catch (localErr) {
          lastErr = localErr;
          console.warn('Local face template persistence failed:', localErr);
        }

        try {
          await AuthService.updateFaceBiometrics(userId, meanEmbedding);
          cloudSaved = true;
        } catch (cloudErr) {
          lastErr = cloudErr;
          console.warn(
            'Cloud face embedding sync postponed; local biometric template cached.',
            cloudErr
          );
        }

        if (!localSaved && !cloudSaved) {
          throw lastErr instanceof Error
            ? lastErr
            : new Error('Unable to save biometric template locally or to cloud. Please retry.');
        }

        setIsComplete(true);
        setIsSaving(false);

        completionTimerRef.current = setTimeout(() => {
          stopCameraAndWorker();
          onEnrollmentSuccess(meanEmbedding);
          onClose();
        }, 1100);
      } catch (saveErr) {
        isFinalizingRef.current = false;
        setIsSaving(false);
        setErrorMessage(
          saveErr instanceof Error
            ? saveErr.message
            : 'Unable to save biometric template. Please retry.'
        );
      }
    },
    [userId, onEnrollmentSuccess, onClose, stopCameraAndWorker]
  );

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
              'Failed to load MediaPipe Face Landmarker. Check internet connectivity and retry.'
          );
          return;
        }

        if (isFinalizingRef.current || isComplete) return;

        if (data.type === 'NO_FACE') {
          setLiveYaw(0);
          setSnapshot(
            sessionRef.current.getSnapshot(
              'No face detected. Center your face inside the circle.',
              false
            )
          );
          return;
        }

        if (data.type === 'FACE_ERROR') {
          setSnapshot(
            sessionRef.current.getSnapshot(
              data.message || 'Only one student face should be visible.',
              false
            )
          );
          return;
        }

        if (data.type === 'FACE_EMBEDDING' && Array.isArray(data.embedding)) {
          if (typeof data.alignment?.yaw === 'number') {
            setLiveYaw(data.alignment.yaw);
          }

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
          if (nextSnap.error) {
            setErrorMessage(nextSnap.error);
          } else {
            setErrorMessage(null);
          }

          if (nextSnap.isComplete) {
            persistCompletedEnrollment(nextSnap);
          }
        }
      } catch {
        // Ignore malformed bridge message
      }
    },
    [
      clearFallbackTimer,
      activateNativeFallback,
      isComplete,
      persistCompletedEnrollment,
    ]
  );

  if (!visible) return null;

  const progressDashOffset =
    RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, snapshot.overallProgress)));
  const activeStepId = snapshot.currentStep.id;
  const ringStrokeColor = isComplete
    ? colors.primary
    : snapshot.isStepConditionMet
    ? colors.primary
    : colors.warning;
  const showLiveWebView =
    Boolean(permission?.granted) && captureMode === 'live_webview' && !modelError;

  const renderDirectionHint = () => {
    if (isComplete) {
      return (
        <View style={[styles.directionBadge, { backgroundColor: colors.primary }]}>
          <Feather name="check" size={16} color="#FFFFFF" />
          <Text style={styles.directionBadgeText}>ENROLLED</Text>
        </View>
      );
    }
    if (activeStepId === 'turn_left') {
      return (
        <View style={[styles.directionBadge, { backgroundColor: 'rgba(15, 23, 42, 0.82)' }]}>
          <Feather name="arrow-left" size={16} color={colors.primaryLight} />
          <Text style={styles.directionBadgeText}>TURN HEAD LEFT</Text>
        </View>
      );
    }
    if (activeStepId === 'turn_right') {
      return (
        <View style={[styles.directionBadge, { backgroundColor: 'rgba(15, 23, 42, 0.82)' }]}>
          <Text style={styles.directionBadgeText}>TURN HEAD RIGHT</Text>
          <Feather name="arrow-right" size={16} color={colors.primaryLight} />
        </View>
      );
    }
    if (activeStepId === 'blink_liveness') {
      return (
        <View style={[styles.directionBadge, { backgroundColor: 'rgba(15, 23, 42, 0.82)' }]}>
          <Feather name="eye" size={16} color={colors.primaryLight} />
          <Text style={styles.directionBadgeText}>BLINK BOTH EYES</Text>
        </View>
      );
    }
    return (
      <View style={[styles.directionBadge, { backgroundColor: 'rgba(15, 23, 42, 0.82)' }]}>
        <Feather name="crosshair" size={15} color={colors.primaryLight} />
        <Text style={styles.directionBadgeText}>
          {activeStepId === 'front_confirm' ? 'FINAL FRONT SCAN' : 'LOOK STRAIGHT AHEAD'}
        </Text>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <SafeAreaView
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        {/* Top Header */}
        <View style={styles.header}>
          <View style={{ flex: 1, paddingRight: SPACING.sm }}>
            <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
              Guided Facial Enrollment
            </Text>
            <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
              Multi-Angle + Blink Liveness • {userName}
            </Text>
          </View>
          <TouchableOpacity
            onPress={handleClose}
            style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
          >
            <Feather name="x" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Permission Gate */}
        {!permission?.granted ? (
          <View style={styles.permissionBox}>
            <Feather name="camera" size={48} color={colors.primary} />
            <Text style={[styles.permissionTitle, { color: colors.textPrimary }]}>
              Camera Permission Required
            </Text>
            <Text style={[styles.permissionText, { color: colors.textSecondary }]}>
              PEMotion requires front camera access to capture your multi-angle
              facial biometric template and confirm live presence (no raw photos
              are stored).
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
              {/* Persistent MediaPipe Face WebView (full-bleed live front video or hidden 1x1 worker) */}
              <View
                style={showLiveWebView ? StyleSheet.absoluteFill : styles.hiddenWorker}
                pointerEvents="none"
              >
                <WebView
                  key={`face-enroll-wv-${webViewKey}`}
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

              {/* Fallback Native Front CameraView (only if WebView getUserMedia unavailable) */}
              {captureMode === 'native_capture' && !modelError && (
                <CameraView
                  ref={cameraRef}
                  style={StyleSheet.absoluteFill}
                  facing="front"
                  animateShutter={false}
                  onCameraReady={() => setIsCameraReady(true)}
                />
              )}

              {/* Model Loading / Error Overlay */}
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
                    Initializing Face Landmarker...
                  </Text>
                  <Text style={styles.modelOverlayText}>
                    Preparing 478-point facial geometry & blink liveness checks
                  </Text>
                </View>
              ) : null}

              {/* Circular Face Guide + Animated SVG Progress Ring */}
              {!modelError && isWorkerReady && isCameraReady && (
                <View style={styles.overlayContainer} pointerEvents="none">
                  {renderDirectionHint()}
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

              {/* Top Live Coaching Banner */}
              <View
                style={[
                  styles.statusBanner,
                  {
                    backgroundColor: snapshot.isStepConditionMet
                      ? colors.primarySoft
                      : colors.surfaceSecondary,
                    borderColor: snapshot.isStepConditionMet
                      ? colors.primaryBorder
                      : colors.border,
                  },
                ]}
              >
                <Feather
                  name={
                    isComplete || snapshot.isStepConditionMet
                      ? 'check-circle'
                      : 'info'
                  }
                  size={15}
                  color={
                    isComplete || snapshot.isStepConditionMet
                      ? colors.primary
                      : colors.warning
                  }
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    styles.statusText,
                    {
                      color:
                        isComplete || snapshot.isStepConditionMet
                          ? colors.primary
                          : colors.textPrimary,
                    },
                  ]}
                  numberOfLines={2}
                >
                  {snapshot.guidanceMessage}
                </Text>
              </View>
            </View>

            {/* Error Notice */}
            {errorMessage ? (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: colors.errorLight,
                    borderColor: colors.errorBorder,
                  },
                ]}
              >
                <Feather
                  name="alert-circle"
                  size={16}
                  color={colors.error}
                  style={{ marginRight: 8 }}
                />
                <Text style={[styles.errorText, { color: colors.error }]}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {/* 5-Step Guided Biometric Checklist Card */}
            <View
              style={[
                styles.progressCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.progressHeader}>
                <Text
                  style={[
                    styles.progressLabel,
                    { color: colors.textPrimary },
                  ]}
                >
                  Step {Math.min(snapshot.currentStepIndex + 1, ENROLLMENT_STEPS.length)} of{' '}
                  {ENROLLMENT_STEPS.length}: {snapshot.currentStep.title}
                </Text>
                <Text style={[styles.progressCount, { color: colors.primary }]}>
                  {Math.round(snapshot.overallProgress * 100)}%
                </Text>
              </View>

              <View style={styles.stepsRow}>
                {ENROLLMENT_STEPS.map((step, idx) => {
                  const done = snapshot.completedSteps.includes(step.id);
                  const active =
                    !isComplete && snapshot.currentStepIndex === idx;
                  return (
                    <View
                      key={step.id}
                      style={[
                        styles.stepChip,
                        {
                          backgroundColor: done
                            ? colors.primarySoft
                            : active
                            ? colors.warningLight
                            : colors.surfaceSubtle,
                          borderColor: done
                            ? colors.primaryBorder
                            : active
                            ? colors.warningBorder
                            : colors.border,
                        },
                      ]}
                    >
                      <Feather
                        name={done ? 'check' : active ? 'radio' : 'circle'}
                        size={11}
                        color={
                          done
                            ? colors.primary
                            : active
                            ? colors.warning
                            : colors.textMuted
                        }
                        style={{ marginRight: 3 }}
                      />
                      <Text
                        style={[
                          styles.stepChipText,
                          {
                            color: done
                              ? colors.primary
                              : active
                              ? colors.warning
                              : colors.textMuted,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {step.shortLabel}
                      </Text>
                    </View>
                  );
                })}
              </View>

              <Text style={[styles.instructionsText, { color: colors.textMuted }]}>
                {isComplete
                  ? '✓ Multi-angle biometric template enrolled! Saving...'
                  : isSaving
                  ? 'Computing normalized 128-d biometric embedding...'
                  : `Head Yaw: ${liveYaw > 0 ? `+${liveYaw}° (R)` : liveYaw < 0 ? `${liveYaw}° (L)` : '0° (Center)'} • Privacy: Only numerical templates are saved, never raw face photos.`}
              </Text>
            </View>

            {/* Restart Button */}
            <Button
              title="Restart Guided Enrollment"
              variant="outline"
              onPress={resetEnrollment}
              style={{ marginTop: SPACING.sm }}
              disabled={isSaving || isComplete}
            />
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
  directionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    marginBottom: 12,
  },
  directionBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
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
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    marginTop: SPACING.sm,
  },
  errorText: {
    fontSize: 12,
    flex: 1,
  },
  progressCard: {
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    marginTop: SPACING.sm,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  progressLabel: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
    paddingRight: 8,
  },
  progressCount: {
    fontSize: 13,
    fontWeight: '800',
  },
  stepsRow: {
    flexDirection: 'row',
    gap: 5,
    marginBottom: SPACING.sm,
  },
  stepChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5,
    paddingHorizontal: 4,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  stepChipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  instructionsText: {
    fontSize: 11,
    lineHeight: 15,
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
