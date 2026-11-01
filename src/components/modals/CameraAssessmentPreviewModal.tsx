import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  LayoutChangeEvent,
  AppState,
  AppStateStatus,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, CameraType, useCameraPermissions } from 'expo-camera';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import Svg, { Line, Circle } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../constants/theme';
import { Activity, PoseLandmark, ExerciseSessionMetrics } from '../../types';
import { Button } from '../common/Button';
import {
  BODY_SKELETON_CONNECTIONS,
  EXERCISE_THRESHOLDS,
  ExercisePoseAnalyzer,
  ExerciseAnalysisSnapshot,
  parseTargetValue,
} from '../../utils/poseAssessmentEngine';
import { MEDIAPIPE_POSE_WORKER_HTML } from '../../utils/mediapipePoseHtml';

interface CameraAssessmentPreviewModalProps {
  visible: boolean;
  activity: Activity | null;
  onClose: () => void;
  onCompleteAssessment: (
    activityId: string,
    repsOrDuration: string,
    score: number,
    sessionMetrics: ExerciseSessionMetrics
  ) => void;
}

type ModelStatus = 'loading' | 'ready' | 'error';

export const CameraAssessmentPreviewModal: React.FC<
  CameraAssessmentPreviewModalProps
> = ({ visible, activity, onClose, onCompleteAssessment }) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('front');
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [cameraMountError, setCameraMountError] = useState<string | null>(null);

  const [modelStatus, setModelStatus] = useState<ModelStatus>('loading');
  const [modelErrorMessage, setModelErrorMessage] = useState<string | null>(null);
  const [isAssessmentActive, setIsAssessmentActive] = useState(false);
  const [elapsedSessionSeconds, setElapsedSessionSeconds] = useState(0);

  const [landmarks, setLandmarks] = useState<PoseLandmark[]>([]);
  const [snapshot, setSnapshot] = useState<ExerciseAnalysisSnapshot | null>(null);
  const [viewfinderSize, setViewfinderSize] = useState({ width: 320, height: 420 });

  const cameraRef = useRef<CameraView | null>(null);
  const webViewRef = useRef<WebView<{}> | null>(null);
  const analyzerRef = useRef<ExercisePoseAnalyzer | null>(null);

  // Single-loop synchronization guards & dedicated frame watchdog
  const isLoopActiveRef = useRef(false);
  const isFrameInFlightRef = useRef(false);
  const isTakingPictureRef = useRef(false);
  const frameSequenceRef = useRef(0);
  const lastProcessedFrameIdRef = useRef(0);
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedInModalRef = useRef(false);

  const targetCount = activity
    ? activity.targetValue ??
      parseTargetValue(activity.exerciseType, activity.targetDescription)
    : 15;
  const isPlank = activity?.exerciseType === 'Plank';

  const stopCaptureLoop = useCallback(() => {
    isLoopActiveRef.current = false;
    isFrameInFlightRef.current = false;
    isTakingPictureRef.current = false;
    if (captureTimerRef.current) {
      clearTimeout(captureTimerRef.current);
      captureTimerRef.current = null;
    }
    if (watchdogTimerRef.current) {
      clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
  }, []);

  // Pause capture loop when mobile app enters background or is inactive
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState !== 'active') {
        stopCaptureLoop();
        setIsAssessmentActive(false);
      }
    });
    return () => sub.remove();
  }, [stopCaptureLoop]);

  // Initialize or reset analyzer when modal opens or activity changes
  useEffect(() => {
    isMountedInModalRef.current = visible;
    if (visible && activity) {
      const target =
        activity.targetValue ??
        parseTargetValue(activity.exerciseType, activity.targetDescription);
      analyzerRef.current = new ExercisePoseAnalyzer(activity.exerciseType, target);
      setLandmarks([]);
      setSnapshot(null);
      setCameraMountError(null);
      setIsCameraReady(false);
      setIsAssessmentActive(false);
      setElapsedSessionSeconds(0);
      frameSequenceRef.current = 0;
      lastProcessedFrameIdRef.current = 0;

      if (!permission?.granted && permission?.canAskAgain !== false) {
        requestPermission();
      }
    } else {
      stopCaptureLoop();
      setIsAssessmentActive(false);
      setIsCameraReady(false);
      setLandmarks([]);
    }

    return () => {
      stopCaptureLoop();
    };
  }, [visible, activity, permission?.granted, permission?.canAskAgain, requestPermission, stopCaptureLoop]);

  // Session elapsed wall-clock timer (only tracks session time while active; NEVER increments repetitions)
  useEffect(() => {
    if (!visible || !isAssessmentActive) return;
    const timer = setInterval(() => {
      setElapsedSessionSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [visible, isAssessmentActive]);

  const scheduleNextFrameCapture = useCallback(() => {
    if (!isLoopActiveRef.current || !isMountedInModalRef.current) return;
    if (captureTimerRef.current) {
      clearTimeout(captureTimerRef.current);
    }
    captureTimerRef.current = setTimeout(async () => {
      if (
        !isLoopActiveRef.current ||
        !isMountedInModalRef.current ||
        isFrameInFlightRef.current ||
        isTakingPictureRef.current ||
        !cameraRef.current
      ) {
        return;
      }

      isFrameInFlightRef.current = true;
      isTakingPictureRef.current = true;
      try {
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.25,
          base64: true,
          skipProcessing: true,
          shutterSound: false,
        });

        isTakingPictureRef.current = false;

        if (
          photo?.base64 &&
          isLoopActiveRef.current &&
          isMountedInModalRef.current &&
          webViewRef.current
        ) {
          const ts = Date.now();
          const frameId = ++frameSequenceRef.current;

          // Dedicated frame watchdog: if worker fails to respond within 2500ms, recover
          if (watchdogTimerRef.current) {
            clearTimeout(watchdogTimerRef.current);
          }
          watchdogTimerRef.current = setTimeout(() => {
            isFrameInFlightRef.current = false;
            webViewRef.current?.injectJavaScript(
              'window.resetFrameProcessing && window.resetFrameProcessing(); true;'
            );
            if (isLoopActiveRef.current && isMountedInModalRef.current) {
              scheduleNextFrameCapture();
            }
          }, 2500);

          webViewRef.current.injectJavaScript(
            `window.processBase64Frame && window.processBase64Frame(${JSON.stringify(
              photo.base64
            )}, ${ts}, ${frameId}); true;`
          );
        } else {
          isFrameInFlightRef.current = false;
          scheduleNextFrameCapture();
        }
      } catch {
        isTakingPictureRef.current = false;
        isFrameInFlightRef.current = false;
        if (isLoopActiveRef.current && isMountedInModalRef.current) {
          scheduleNextFrameCapture();
        }
      }
    }, 140);
  }, []);

  // Manage frame capture loop lifecycle
  useEffect(() => {
    if (
      visible &&
      isAssessmentActive &&
      isCameraReady &&
      modelStatus === 'ready' &&
      permission?.granted &&
      !cameraMountError
    ) {
      if (!isLoopActiveRef.current) {
        isLoopActiveRef.current = true;
        scheduleNextFrameCapture();
      }
    } else {
      stopCaptureLoop();
    }
  }, [
    visible,
    isAssessmentActive,
    isCameraReady,
    modelStatus,
    permission?.granted,
    cameraMountError,
    scheduleNextFrameCapture,
    stopCaptureLoop,
  ]);

  const handleWebViewMessage = useCallback(
    (event: WebViewMessageEvent) => {
      // Clear dedicated watchdog timer whenever worker responds
      if (watchdogTimerRef.current) {
        clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
      isFrameInFlightRef.current = false;
      isTakingPictureRef.current = false;

      try {
        const payload = JSON.parse(event.nativeEvent.data);
        if (payload.type === 'MODEL_READY') {
          setModelStatus('ready');
          setModelErrorMessage(null);
        } else if (payload.type === 'MODEL_ERROR') {
          setModelStatus('error');
          setModelErrorMessage(
            payload.error || 'Unable to load MediaPipe Pose Landmarker model.'
          );
          stopCaptureLoop();
        } else if (payload.type === 'POSE_RESULT') {
          const incomingFrameId = Number(payload.frameId || 0);
          // Reject stale frames that completed after a subsequent frame was already processed
          if (incomingFrameId > 0 && incomingFrameId < lastProcessedFrameIdRef.current) {
            if (isLoopActiveRef.current) {
              scheduleNextFrameCapture();
            }
            return;
          }
          if (incomingFrameId > 0) {
            lastProcessedFrameIdRef.current = incomingFrameId;
          }

          const detected: PoseLandmark[] = Array.isArray(payload.landmarks)
            ? payload.landmarks
            : [];
          setLandmarks(detected);

          if (analyzerRef.current && isLoopActiveRef.current) {
            const analysis = analyzerRef.current.processFrame(
              detected,
              payload.timestampMs || Date.now()
            );
            setSnapshot(analysis);
          }

          if (isLoopActiveRef.current) {
            scheduleNextFrameCapture();
          }
        } else if (
          payload.type === 'FRAME_SKIPPED' ||
          payload.type === 'DETECT_ERROR'
        ) {
          if (isLoopActiveRef.current) {
            scheduleNextFrameCapture();
          }
        }
      } catch {
        if (isLoopActiveRef.current) {
          scheduleNextFrameCapture();
        }
      }
    },
    [scheduleNextFrameCapture, stopCaptureLoop]
  );

  const handleToggleFacing = () => {
    setFacing((prev) => (prev === 'front' ? 'back' : 'front'));
  };

  const handleRetryModelInit = () => {
    setModelStatus('loading');
    setModelErrorMessage(null);
    if (webViewRef.current) {
      webViewRef.current.reload();
    }
  };

  const handleStartOrPauseSession = () => {
    if (modelStatus === 'error') {
      handleRetryModelInit();
      return;
    }
    if (modelStatus !== 'ready') {
      Alert.alert(
        'Pose Model Not Ready',
        'Please wait for MediaPipe Pose Landmarker to finish initializing. An active internet connection is required for initial model download.'
      );
      return;
    }
    setIsAssessmentActive((prev) => !prev);
  };

  const handleResetSession = () => {
    stopCaptureLoop();
    setIsAssessmentActive(false);
    setElapsedSessionSeconds(0);
    setLandmarks([]);
    setSnapshot(null);
    if (analyzerRef.current && activity) {
      analyzerRef.current.reset(activity.exerciseType, targetCount);
    }
  };

  const handleCloseModal = () => {
    stopCaptureLoop();
    setIsAssessmentActive(false);
    if (webViewRef.current) {
      webViewRef.current.injectJavaScript(
        'window.cleanupPoseLandmarker && window.cleanupPoseLandmarker(); true;'
      );
    }
    onClose();
  };

  const handleFinishAssessment = () => {
    stopCaptureLoop();
    setIsAssessmentActive(false);

    if (!activity || !analyzerRef.current) {
      onClose();
      return;
    }

    const summary = analyzerRef.current.buildSessionSummary();
    const achieved = isPlank
      ? summary.metrics.validHoldSeconds
      : summary.metrics.completedReps;

    if (achieved <= 0) {
      Alert.alert(
        'No Valid Exercise Movement Recorded',
        isPlank
          ? 'MediaPipe Pose Landmarker did not detect any valid plank hold duration yet. Perform the plank in view of the camera before submitting, or cancel.'
          : `MediaPipe Pose Landmarker recorded 0 completed ${activity.exerciseType} repetitions. Perform at least 1 valid repetition in view of the camera before submitting.`
      );
      return;
    }

    onCompleteAssessment(
      activity.id,
      summary.completedSummaryText,
      summary.preliminaryScore,
      summary.metrics
    );
    onClose();
  };

  const handleViewfinderLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setViewfinderSize({ width, height });
    }
  };

  if (!activity) return null;

  const currentCount = isPlank
    ? snapshot?.holdSeconds ?? 0
    : snapshot?.repCount ?? 0;
  const progressPercent = Math.min(
    100,
    Math.round((currentCount / Math.max(1, targetCount)) * 100)
  );

  // Determine status pill state
  const getPoseStatusPill = () => {
    if (modelStatus === 'loading') {
      return {
        label: 'Loading MediaPipe...',
        color: COLORS.warning,
        bg: 'rgba(217, 119, 6, 0.25)',
      };
    }
    if (modelStatus === 'error') {
      return {
        label: 'Pose Model Error',
        color: COLORS.error,
        bg: 'rgba(220, 38, 38, 0.25)',
      };
    }
    if (!isAssessmentActive) {
      return {
        label: 'Pose Ready (Paused)',
        color: COLORS.primaryLight,
        bg: 'rgba(34, 197, 94, 0.22)',
      };
    }
    if (!snapshot || !snapshot.isBodyVisible) {
      return {
        label: 'No Body in Frame',
        color: COLORS.warning,
        bg: 'rgba(217, 119, 6, 0.25)',
      };
    }
    return {
      label: `33 Landmarks (${snapshot.visibilityScore}%)`,
      color: COLORS.primaryLight,
      bg: 'rgba(22, 163, 74, 0.3)',
    };
  };

  const statusPill = getPoseStatusPill();

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="slide"
      onRequestClose={handleCloseModal}
    >
      <SafeAreaView style={styles.container}>
        {/* Hidden MediaPipe Pose Landmarker WebView Engine */}
        <View style={styles.hiddenWorkerContainer} pointerEvents="none">
          <WebView
            ref={webViewRef}
            originWhitelist={[
              'https://cdn.jsdelivr.net*',
              'https://storage.googleapis.com*',
              'about:blank',
            ]}
            source={{
              html: MEDIAPIPE_POSE_WORKER_HTML,
              baseUrl: 'https://cdn.jsdelivr.net',
            }}
            javaScriptEnabled
            domStorageEnabled
            mixedContentMode="never"
            onShouldStartLoadWithRequest={(request) => {
              return (
                request.url.startsWith('https://cdn.jsdelivr.net') ||
                request.url.startsWith('https://storage.googleapis.com') ||
                request.url === 'about:blank' ||
                request.url.startsWith('data:')
              );
            }}
            onMessage={handleWebViewMessage}
            onError={() => {
              setModelStatus('error');
              setModelErrorMessage(
                'MediaPipe Pose Landmarker model failed to initialize. Please check your internet connection and retry.'
              );
            }}
          />
        </View>

        {/* Top Camera HUD */}
        <View style={styles.topHud}>
          <TouchableOpacity
            onPress={handleCloseModal}
            style={styles.hudIconButton}
            activeOpacity={0.7}
          >
            <Feather name="x" size={20} color={COLORS.textInverse} />
          </TouchableOpacity>

          <View style={styles.exerciseHeader}>
            <Text style={styles.hudExercise}>{activity.title}</Text>
            <Text style={styles.hudTarget}>
              Target: {activity.targetDescription}
            </Text>
          </View>

          <TouchableOpacity
            onPress={handleToggleFacing}
            style={styles.hudIconButton}
            activeOpacity={0.7}
          >
            <Feather name="refresh-cw" size={18} color={COLORS.textInverse} />
          </TouchableOpacity>
        </View>

        {/* Status Bar Strip */}
        <View style={styles.statusStrip}>
          <View
            style={[
              styles.hudBadge,
              { backgroundColor: statusPill.bg, borderColor: statusPill.color },
            ]}
          >
            <View
              style={[styles.statusDot, { backgroundColor: statusPill.color }]}
            />
            <Text style={styles.hudBadgeText}>{statusPill.label}</Text>
          </View>

          <Text style={styles.cameraFacingTag}>
            {facing === 'front' ? 'Front Camera' : 'Rear Camera'} •{' '}
            {snapshot?.phase ? snapshot.phase.toUpperCase() : 'STANDBY'}
          </Text>
        </View>

        {/* Main Camera Viewfinder */}
        <View style={styles.viewfinder} onLayout={handleViewfinderLayout}>
          {!permission ? (
            <View style={styles.centerStateBox}>
              <ActivityIndicator size="large" color={COLORS.primaryLight} />
              <Text style={styles.stateTitle}>Checking Camera Permission...</Text>
            </View>
          ) : !permission.granted ? (
            <View style={styles.centerStateBox}>
              <Feather name="camera-off" size={42} color={COLORS.warning} />
              <Text style={styles.stateTitle}>Camera Access Required</Text>
              <Text style={styles.stateSubtitle}>
                PEMotion requires live camera access to detect your body landmarks with MediaPipe Pose Landmarker and count valid exercise repetitions.
              </Text>
              <Button
                title="Grant Camera Permission"
                variant="primary"
                onPress={requestPermission}
                style={{ marginTop: SPACING.md }}
              />
            </View>
          ) : cameraMountError ? (
            <View style={styles.centerStateBox}>
              <Feather name="alert-triangle" size={42} color={COLORS.error} />
              <Text style={styles.stateTitle}>Camera Initialization Error</Text>
              <Text style={styles.stateSubtitle}>{cameraMountError}</Text>
              <Button
                title="Switch Camera & Retry"
                variant="outline"
                onPress={() => {
                  setCameraMountError(null);
                  handleToggleFacing();
                }}
                style={{ marginTop: SPACING.md }}
              />
            </View>
          ) : (
            <>
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing={facing}
                animateShutter={false}
                onCameraReady={() => setIsCameraReady(true)}
                onMountError={(err) =>
                  setCameraMountError(
                    err.message || 'Unable to access camera hardware on this device.'
                  )
                }
              />

              {/* Real-Time MediaPipe Skeleton & Landmark Overlay */}
              {landmarks.length >= 29 && (
                <Svg
                  style={StyleSheet.absoluteFill}
                  width={viewfinderSize.width}
                  height={viewfinderSize.height}
                >
                  {BODY_SKELETON_CONNECTIONS.map(([startIdx, endIdx]) => {
                    const start = landmarks[startIdx];
                    const end = landmarks[endIdx];
                    if (
                      !start ||
                      !end ||
                      (start.visibility ?? 0) <
                        EXERCISE_THRESHOLDS.MIN_LANDMARK_VISIBILITY ||
                      (end.visibility ?? 0) <
                        EXERCISE_THRESHOLDS.MIN_LANDMARK_VISIBILITY
                    ) {
                      return null;
                    }
                    // CameraView front camera mirrors display on Android; mirror X for front camera alignment
                    const x1 =
                      (facing === 'front' ? 1 - start.x : start.x) *
                      viewfinderSize.width;
                    const y1 = start.y * viewfinderSize.height;
                    const x2 =
                      (facing === 'front' ? 1 - end.x : end.x) *
                      viewfinderSize.width;
                    const y2 = end.y * viewfinderSize.height;

                    return (
                      <Line
                        key={`bone-${startIdx}-${endIdx}`}
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={
                          snapshot?.isPostureValid
                            ? COLORS.primaryLight
                            : COLORS.warning
                        }
                        strokeWidth={3.5}
                        strokeLinecap="round"
                      />
                    );
                  })}

                  {/* Body joint nodes (indices 11..28 only — no facial landmarks rendered) */}
                  {landmarks.slice(11, 29).map((lm, offset) => {
                    const idx = offset + 11;
                    if (
                      (lm.visibility ?? 0) <
                      EXERCISE_THRESHOLDS.MIN_LANDMARK_VISIBILITY
                    ) {
                      return null;
                    }
                    const cx =
                      (facing === 'front' ? 1 - lm.x : lm.x) *
                      viewfinderSize.width;
                    const cy = lm.y * viewfinderSize.height;
                    return (
                      <Circle
                        key={`joint-${idx}`}
                        cx={cx}
                        cy={cy}
                        r={5}
                        fill="#FFFFFF"
                        stroke={COLORS.primary}
                        strokeWidth={2.5}
                      />
                    );
                  })}
                </Svg>
              )}

              {/* Viewfinder framing corners */}
              <View style={styles.cornerTL} pointerEvents="none" />
              <View style={styles.cornerTR} pointerEvents="none" />
              <View style={styles.cornerBL} pointerEvents="none" />
              <View style={styles.cornerBR} pointerEvents="none" />

              {/* Top Joint Angle / Posture Telemetry Overlay */}
              <View style={styles.telemetryRow} pointerEvents="none">
                <View style={styles.telemetryChip}>
                  <Text style={styles.telemetryLabel}>
                    {snapshot?.primaryMetricLabel || 'Joint Metric'}
                  </Text>
                  <Text style={styles.telemetryValue}>
                    {snapshot?.primaryMetricValue || '--'}
                  </Text>
                </View>

                <View style={styles.telemetryChip}>
                  <Text style={styles.telemetryLabel}>
                    {snapshot?.secondaryMetricLabel || 'Secondary'}
                  </Text>
                  <Text style={styles.telemetryValue}>
                    {snapshot?.secondaryMetricValue || '--'}
                  </Text>
                </View>

                <View style={styles.telemetryChip}>
                  <Text style={styles.telemetryLabel}>Form Accuracy</Text>
                  <Text style={styles.telemetryValue}>
                    {snapshot ? `${snapshot.formAccuracyPercent}%` : '--'}
                  </Text>
                </View>
              </View>

              {/* Live Feedback Banner */}
              <View style={styles.feedbackOverlay} pointerEvents="none">
                <View
                  style={[
                    styles.feedbackChip,
                    !isAssessmentActive
                      ? styles.feedbackChipNeutral
                      : snapshot?.isBodyVisible && snapshot?.isPostureValid
                      ? styles.feedbackChipValid
                      : styles.feedbackChipWarning,
                  ]}
                >
                  <Feather
                    name={
                      !isAssessmentActive
                        ? 'play-circle'
                        : snapshot?.isBodyVisible && snapshot?.isPostureValid
                        ? 'check-circle'
                        : 'alert-circle'
                    }
                    size={16}
                    color="#FFFFFF"
                  />
                  <Text style={styles.feedbackText}>
                    {modelStatus === 'loading'
                      ? 'Initializing MediaPipe Pose Landmarker (33 body keypoints)...'
                      : modelStatus === 'error'
                      ? modelErrorMessage ||
                        'Pose estimation unavailable — check internet connection for WASM bundle.'
                      : !isAssessmentActive
                      ? 'Press "Start Pose Tracking" and step into the camera frame to begin.'
                      : snapshot?.feedback ||
                        'Position your full body in view of the camera.'}
                  </Text>
                </View>
              </View>

              {/* Bottom Counters Overlay */}
              <View style={styles.statsOverlay} pointerEvents="none">
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>
                    {isPlank ? 'VALID HOLD TIME' : 'VALID REPETITIONS'}
                  </Text>
                  <Text style={styles.statValue}>
                    {isPlank
                      ? `${(snapshot?.holdSeconds ?? 0).toFixed(1)}s`
                      : `${snapshot?.repCount ?? 0} / ${targetCount}`}
                  </Text>
                </View>

                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>PROGRESS</Text>
                  <Text style={styles.statValue}>{progressPercent}%</Text>
                  <Text style={styles.statSubtext}>
                    Session{' '}
                    {Math.floor(elapsedSessionSeconds / 60)
                      .toString()
                      .padStart(2, '0')}
                    :{(elapsedSessionSeconds % 60).toString().padStart(2, '0')}
                  </Text>
                </View>
              </View>
            </>
          )}
        </View>

        {/* Bottom Session Controls */}
        <View style={styles.bottomControls}>
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${progressPercent}%` },
              ]}
            />
          </View>

          <View style={styles.controlButtonsRow}>
            <Button
              title={
                modelStatus === 'error'
                  ? 'Retry Pose Model'
                  : isAssessmentActive
                  ? 'Pause'
                  : 'Start Pose Tracking'
              }
              variant={
                modelStatus === 'error'
                  ? 'secondary'
                  : isAssessmentActive
                  ? 'outline'
                  : 'primary'
              }
              onPress={handleStartOrPauseSession}
              disabled={!permission?.granted || modelStatus === 'loading'}
              style={{ flex: 1.3, marginRight: SPACING.sm }}
            />

            <Button
              title="Reset"
              variant="outline"
              onPress={handleResetSession}
              style={{ flex: 0.7, marginRight: SPACING.sm }}
            />

            <Button
              title="Submit"
              variant="secondary"
              onPress={handleFinishAssessment}
              disabled={currentCount <= 0}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.darkBackground, // Deep athletic dark green camera backdrop (#071309)
  },
  hiddenWorkerContainer: {
    width: 1,
    height: 1,
    opacity: 0,
    position: 'absolute',
    top: -10,
    left: -10,
  },
  topHud: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  hudIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseHeader: {
    alignItems: 'center',
    flex: 1,
    paddingHorizontal: SPACING.sm,
  },
  hudExercise: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textInverse,
  },
  hudTarget: {
    fontSize: 12,
    color: COLORS.accent,
    marginTop: 1,
  },
  statusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xs,
  },
  hudBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: 6,
  },
  hudBadgeText: {
    color: COLORS.textInverse,
    fontSize: 11,
    fontWeight: '600',
  },
  cameraFacingTag: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
  },
  viewfinder: {
    flex: 1,
    marginHorizontal: SPACING.md,
    marginVertical: SPACING.xs,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.3)',
    backgroundColor: '#0F172A',
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerStateBox: {
    paddingHorizontal: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textInverse,
    marginTop: SPACING.md,
    textAlign: 'center',
  },
  stateSubtitle: {
    fontSize: 13,
    color: '#CBD5E1',
    textAlign: 'center',
    marginTop: SPACING.xs,
    lineHeight: 19,
  },
  cornerTL: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 24,
    height: 24,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderColor: COLORS.primaryLight,
  },
  cornerTR: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 24,
    height: 24,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderColor: COLORS.primaryLight,
  },
  cornerBL: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    width: 24,
    height: 24,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderColor: COLORS.primaryLight,
  },
  cornerBR: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    width: 24,
    height: 24,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderColor: COLORS.primaryLight,
  },
  telemetryRow: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  telemetryChip: {
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    minWidth: 88,
    alignItems: 'center',
  },
  telemetryLabel: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '600',
  },
  telemetryValue: {
    fontSize: 14,
    color: COLORS.textInverse,
    fontWeight: '700',
    marginTop: 1,
  },
  feedbackOverlay: {
    position: 'absolute',
    bottom: 98,
    left: 14,
    right: 14,
    alignItems: 'center',
  },
  feedbackChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    width: '100%',
  },
  feedbackChipNeutral: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  feedbackChipValid: {
    backgroundColor: 'rgba(21, 128, 61, 0.88)',
    borderColor: COLORS.primaryLight,
  },
  feedbackChipWarning: {
    backgroundColor: 'rgba(180, 83, 9, 0.88)',
    borderColor: COLORS.warningBorder,
  },
  feedbackText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 8,
    flex: 1,
    lineHeight: 16,
  },
  statsOverlay: {
    position: 'absolute',
    bottom: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statBox: {
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.35)',
    alignItems: 'center',
    minWidth: 135,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.accent,
    marginBottom: 2,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textInverse,
  },
  statSubtext: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 1,
  },
  bottomControls: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  progressBarTrack: {
    height: 6,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: RADIUS.full,
    overflow: 'hidden',
    marginBottom: SPACING.sm,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADIUS.full,
  },
  controlButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
