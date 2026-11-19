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
import {
  calculateCenterCropTransform,
  mapLandmarkToViewfinder,
} from '../../utils/coordinateTransform';
import {
  CameraLifecycleCoordinator,
  CameraCaptureState,
} from '../../utils/cameraLifecycleCoordinator';

interface CameraAssessmentPreviewModalProps {
  visible: boolean;
  activity: Activity | null;
  facialVerificationStatus?: 'verified' | 'failed' | 'bypassed_review';
  facialMatchConfidence?: number;
  facialVerifiedAt?: string;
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
> = ({
  visible,
  activity,
  facialVerificationStatus = 'verified',
  facialMatchConfidence,
  facialVerifiedAt,
  onClose,
  onCompleteAssessment,
}) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('front');
  const [cameraKey, setCameraKey] = useState<number>(1);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false);
  const [cameraRecoveryState, setCameraRecoveryState] = useState<CameraCaptureState>('ready');
  const [cameraMountError, setCameraMountError] = useState<string | null>(null);

  const [modelStatus, setModelStatus] = useState<ModelStatus>('loading');
  const [modelDelegate, setModelDelegate] = useState<string>('GPU');
  const [modelErrorMessage, setModelErrorMessage] = useState<string | null>(null);
  const [isAssessmentActive, setIsAssessmentActive] = useState(false);
  const [elapsedSessionSeconds, setElapsedSessionSeconds] = useState(0);

  const [landmarks, setLandmarks] = useState<PoseLandmark[]>([]);
  const [snapshot, setSnapshot] = useState<ExerciseAnalysisSnapshot | null>(null);
  const [viewfinderSize, setViewfinderSize] = useState({ width: 320, height: 420 });

  // Lightweight performance telemetry for development verification (hidden in production)
  const [telemetry, setTelemetry] = useState({
    effectiveFps: 0,
    cameraFps: 0,
    averageLatencyMs: 0,
    landmarkAgeMs: 0,
    averageInferMs: 0,
    maxInferMs: 0,
    averageDecodeMs: 0,
    averageCaptureMs: 0,
    droppedFrames: 0,
    processingErrors: 0,
    totalProcessedFrames: 0,
    delegate: 'GPU',
    memoryUsageMB: undefined as number | undefined,
  });

  const cameraRef = useRef<CameraView | null>(null);
  const webViewRef = useRef<WebView<{}> | null>(null);
  const analyzerRef = useRef<ExercisePoseAnalyzer | null>(null);

  // Single-loop synchronization guards & dedicated frame watchdog
  const coordinatorRef = useRef<CameraLifecycleCoordinator>(
    new CameraLifecycleCoordinator({ maxConsecutiveTimeouts: 3 })
  );
  const capturedImageSizeRef = useRef<{ width: number; height: number }>({ width: 3, height: 4 });
  const overlayTimerGenRef = useRef<number>(0);

  const isLoopActiveRef = useRef(false);
  const isFrameInFlightRef = useRef(false);
  const isTakingPictureRef = useRef(false);
  const frameSequenceRef = useRef(0);
  const lastProcessedFrameIdRef = useRef(0);
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const preCaptureWatchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const overlayExpirationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedInModalRef = useRef(false);
  const activeSessionKeyRef = useRef<string | null>(null);

  // Telemetry accumulation refs
  const droppedFramesCountRef = useRef(0);
  const processingErrorsCountRef = useRef(0);
  const lastLandmarkTimestampRef = useRef(0);
  const lastCaptureDurationRef = useRef(0);
  const capturedFrameTimestampsRef = useRef<number[]>([]);
  const processedFrameTimestampsRef = useRef<number[]>([]);
  const latencyAccumulatorRef = useRef<number[]>([]);
  const inferDurationAccumulatorRef = useRef<number[]>([]);
  const decodeDurationAccumulatorRef = useRef<number[]>([]);
  const captureDurationAccumulatorRef = useRef<number[]>([]);
  const lastTelemetryUpdateRef = useRef(Date.now());

  const targetCount = activity
    ? activity.targetValue ??
      parseTargetValue(activity.exerciseType, activity.targetDescription)
    : 15;
  const isPlank = activity?.exerciseType === 'Plank';

  const updateTelemetryHud = useCallback(
    (
      now: number,
      latestFrameId: number = lastProcessedFrameIdRef.current,
      latestLatencyMs: number = 0,
      delegateName?: string
    ) => {
      if (now - lastTelemetryUpdateRef.current < 400) return;
      lastTelemetryUpdateRef.current = now;
      const oneSecAgo = now - 1000;
      processedFrameTimestampsRef.current =
        processedFrameTimestampsRef.current.filter((t) => t >= oneSecAgo);
      capturedFrameTimestampsRef.current =
        capturedFrameTimestampsRef.current.filter((t) => t >= oneSecAgo);

      const currentFps = processedFrameTimestampsRef.current.length;
      const currentCamFps = capturedFrameTimestampsRef.current.length;

      const avg = (arr: number[]) =>
        arr.length > 0 ? arr.reduce((acc, v) => acc + v, 0) / arr.length : 0;

      const maxInfer =
        inferDurationAccumulatorRef.current.length > 0
          ? Math.max(...inferDurationAccumulatorRef.current)
          : 0;

      let memoryMB: number | undefined;
      try {
        const heap = (globalThis as any).performance?.memory?.usedJSHeapSize;
        if (typeof heap === 'number' && heap > 0) {
          memoryMB = Math.round(heap / (1024 * 1024));
        }
      } catch {}

      setTelemetry((prev) => ({
        effectiveFps: currentFps,
        cameraFps: currentCamFps,
        averageLatencyMs: avg(latencyAccumulatorRef.current),
        landmarkAgeMs: latestLatencyMs,
        averageInferMs: avg(inferDurationAccumulatorRef.current),
        maxInferMs: maxInfer,
        averageDecodeMs: avg(decodeDurationAccumulatorRef.current),
        averageCaptureMs: avg(captureDurationAccumulatorRef.current),
        droppedFrames: droppedFramesCountRef.current,
        processingErrors: processingErrorsCountRef.current,
        totalProcessedFrames: latestFrameId,
        delegate: delegateName || prev.delegate || modelDelegate,
        memoryUsageMB: memoryMB ?? prev.memoryUsageMB,
      }));
    },
    [modelDelegate]
  );

  const stopCaptureLoop = useCallback((fullStop: boolean = false) => {
    isLoopActiveRef.current = false;
    isFrameInFlightRef.current = false;
    isTakingPictureRef.current = false;
    if (fullStop) {
      coordinatorRef.current.stop();
    } else {
      coordinatorRef.current.pauseCaptureLoop();
    }
    if (captureTimerRef.current) {
      clearTimeout(captureTimerRef.current);
      captureTimerRef.current = null;
    }
    if (watchdogTimerRef.current) {
      clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
    if (preCaptureWatchdogTimerRef.current) {
      clearTimeout(preCaptureWatchdogTimerRef.current);
      preCaptureWatchdogTimerRef.current = null;
    }
    overlayTimerGenRef.current += 1;
    if (overlayExpirationTimerRef.current) {
      clearTimeout(overlayExpirationTimerRef.current);
      overlayExpirationTimerRef.current = null;
    }
    webViewRef.current?.injectJavaScript(
      'window.resetFrameProcessing && window.resetFrameProcessing(); true;'
    );
  }, []);

  // Pause capture loop when mobile app enters background or is inactive
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState !== 'active') {
        stopCaptureLoop(false);
        setIsAssessmentActive(false);
      }
    });
    return () => sub.remove();
  }, [stopCaptureLoop]);

  // Request camera permission when modal opens if not yet granted
  useEffect(() => {
    if (visible && !permission?.granted && permission?.canAskAgain !== false) {
      requestPermission();
    }
  }, [visible, permission?.granted, permission?.canAskAgain, requestPermission]);

  // Initialize or reset analyzer ONLY when modal opens or activity changes
  // (never wipe isCameraReady when permission or callback references update while open)
  useEffect(() => {
    isMountedInModalRef.current = visible;
    if (visible && activity) {
      const sessionKey = `${activity.id}:${activity.exerciseType}`;
      if (activeSessionKeyRef.current !== sessionKey) {
        activeSessionKeyRef.current = sessionKey;
        const target =
          activity.targetValue ??
          parseTargetValue(activity.exerciseType, activity.targetDescription);
        analyzerRef.current = new ExercisePoseAnalyzer(activity.exerciseType, target);
        const nextGen = coordinatorRef.current.triggerManualRecovery();
        setCameraKey(nextGen);
        setLandmarks([]);
        setSnapshot(null);
        setCameraMountError(null);
        setIsCameraReady(false);
        setIsSwitchingCamera(false);
        setCameraRecoveryState('ready');
        setIsAssessmentActive(false);
        setElapsedSessionSeconds(0);
        frameSequenceRef.current = 0;
        lastProcessedFrameIdRef.current = 0;
        droppedFramesCountRef.current = 0;
        processingErrorsCountRef.current = 0;
        lastLandmarkTimestampRef.current = 0;
        capturedFrameTimestampsRef.current = [];
        processedFrameTimestampsRef.current = [];
        latencyAccumulatorRef.current = [];
        inferDurationAccumulatorRef.current = [];
        decodeDurationAccumulatorRef.current = [];
        captureDurationAccumulatorRef.current = [];
      }
    } else if (!visible) {
      activeSessionKeyRef.current = null;
      stopCaptureLoop(true);
      setIsAssessmentActive(false);
      setIsCameraReady(false);
      setLandmarks([]);
    }
  }, [visible, activity, stopCaptureLoop]);

  // Ensure cleanup on component unmount
  useEffect(() => {
    return () => {
      isMountedInModalRef.current = false;
      stopCaptureLoop(true);
    };
  }, [stopCaptureLoop]);

  const handleCameraReady = useCallback(() => {
    coordinatorRef.current.onCameraReady(coordinatorRef.current.getLifecycleGen());
    setIsCameraReady(true);
    setIsSwitchingCamera(false);
    setCameraMountError(null);
    setCameraRecoveryState('ready');
  }, []);

  // Fallback readiness guard: if CameraView is mounted with granted permission and onCameraReady
  // fired before listener attachment or was coalesced by Android CameraX, mark ready after 900ms
  useEffect(() => {
    if (
      !visible ||
      !permission?.granted ||
      cameraMountError ||
      isCameraReady ||
      cameraRecoveryState === 'camera_unavailable'
    ) {
      return;
    }
    const fallbackTimer = setTimeout(() => {
      if (isMountedInModalRef.current && cameraRef.current) {
        handleCameraReady();
      }
    }, 900);
    return () => clearTimeout(fallbackTimer);
  }, [
    visible,
    permission?.granted,
    cameraMountError,
    isCameraReady,
    cameraKey,
    cameraRecoveryState,
    handleCameraReady,
  ]);

  // Session elapsed wall-clock timer (only tracks active tracking time; NEVER increments repetitions)
  useEffect(() => {
    if (
      !visible ||
      !isAssessmentActive ||
      !isCameraReady ||
      modelStatus !== 'ready' ||
      cameraRecoveryState !== 'ready' ||
      isSwitchingCamera
    ) {
      return;
    }
    const timer = setInterval(() => {
      setElapsedSessionSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [
    visible,
    isAssessmentActive,
    isCameraReady,
    modelStatus,
    cameraRecoveryState,
    isSwitchingCamera,
  ]);

  const handleRestartCamera = useCallback(() => {
    const nextKey = coordinatorRef.current.triggerManualRecovery();
    setCameraKey(nextKey);
    setIsCameraReady(false);
    setIsSwitchingCamera(false);
    setCameraMountError(null);
    setCameraRecoveryState('recovering');
    setLandmarks([]);
    setSnapshot(null);
  }, []);

  const scheduleNextFrameCapture = useCallback(
    (delayMs: number = 0) => {
      if (!isLoopActiveRef.current || !isMountedInModalRef.current) return;
      if (captureTimerRef.current) {
        clearTimeout(captureTimerRef.current);
        captureTimerRef.current = null;
      }

      const executeCapture = async () => {
        if (!isLoopActiveRef.current || !isMountedInModalRef.current) {
          return;
        }
        // Never allow a transient ref attachment or in-flight capture to silently kill the loop:
        // always reschedule if the loop is still active.
        if (!cameraRef.current || !coordinatorRef.current.canStartCapture()) {
          scheduleNextFrameCapture(80);
          return;
        }

        const ticket = coordinatorRef.current.beginCapture();
        if (!ticket) {
          scheduleNextFrameCapture(80);
          return;
        }
        const { captureId, lifecycleGen } = ticket;
        isFrameInFlightRef.current = true;
        isTakingPictureRef.current = true;
        const tCapStart = Date.now();

        // Dedicated pre-capture watchdog (3500ms): bound to this exact captureId and camera generation
        if (preCaptureWatchdogTimerRef.current) {
          clearTimeout(preCaptureWatchdogTimerRef.current);
        }
        const localPreCaptureTimer = setTimeout(() => {
          if (preCaptureWatchdogTimerRef.current === localPreCaptureTimer) {
            preCaptureWatchdogTimerRef.current = null;
          }
          isTakingPictureRef.current = false;
          isFrameInFlightRef.current = false;
          droppedFramesCountRef.current += 1;
          processingErrorsCountRef.current += 1;
          updateTelemetryHud(Date.now());

          const timeoutResult = coordinatorRef.current.onCaptureTimeout(
            captureId,
            lifecycleGen
          );
          if (timeoutResult.shouldCircuitBreak) {
            // Bounded recovery circuit breaker: hardware permanently stalled
            stopCaptureLoop(false);
            setCameraRecoveryState('camera_unavailable');
          } else {
            // Bounded recovery: Remount native CameraView instance to release locked driver
            // without resetting consecutiveTimeouts so the circuit breaker trips after 3 consecutive failures
            const nextKey = coordinatorRef.current.beginAutomaticRecovery();
            setCameraKey(nextKey);
            setIsCameraReady(false);
            setCameraRecoveryState('recovering');
          }
        }, 3500);
        preCaptureWatchdogTimerRef.current = localPreCaptureTimer;

        try {
          // Use skipProcessing: false with 640x480 pictureSize and 0.22 JPEG quality:
          // On Android (ResolveTakenPicture.kt), skipProcessing: true ignores quality and dumps
          // a multi-megabyte unrotated raw sensor JPEG. With skipProcessing: false at 640x480,
          // native code rotates the bitmap upright using EXIF orientation and compresses to ~10KB.
          const photo = await cameraRef.current.takePictureAsync({
            quality: 0.22,
            base64: true,
            skipProcessing: false,
            shutterSound: false,
          });

          // Cancel only THIS capture's pre-capture watchdog upon resolution
          clearTimeout(localPreCaptureTimer);
          if (preCaptureWatchdogTimerRef.current === localPreCaptureTimer) {
            preCaptureWatchdogTimerRef.current = null;
          }

          // Strict immutable token validation:
          // If capture timed out, camera switched, or unmounted, reject stale photo and schedule next capture if active
          const isValid = coordinatorRef.current.onCaptureSuccess(captureId, lifecycleGen);
          if (!isValid || !photo?.base64) {
            if (captureId === coordinatorRef.current.getActiveCaptureId()) {
              isTakingPictureRef.current = false;
              isFrameInFlightRef.current = false;
            }
            droppedFramesCountRef.current += 1;
            updateTelemetryHud(Date.now());
            if (isLoopActiveRef.current && isMountedInModalRef.current) {
              scheduleNextFrameCapture(60);
            }
            return;
          }

          // Capture actual dimensions from photo payload (normalized to portrait when viewfinder is portrait)
          if (
            typeof photo.width === 'number' &&
            typeof photo.height === 'number' &&
            photo.width > 0 &&
            photo.height > 0
          ) {
            capturedImageSizeRef.current = {
              width: Math.min(photo.width, photo.height),
              height: Math.max(photo.width, photo.height),
            };
          }

          const capDuration = Date.now() - tCapStart;
          lastCaptureDurationRef.current = capDuration;
          capturedFrameTimestampsRef.current.push(Date.now());
          isTakingPictureRef.current = false;

          if (
            photo.base64 &&
            isLoopActiveRef.current &&
            isMountedInModalRef.current &&
            webViewRef.current
          ) {
            const ts = Date.now();
            const frameId = ++frameSequenceRef.current;

            // Dedicated WebView inference watchdog (3500ms):
            // Never advances lastProcessedFrameIdRef prematurely so late-finishing valid frames are still accepted
            if (watchdogTimerRef.current) {
              clearTimeout(watchdogTimerRef.current);
            }
            watchdogTimerRef.current = setTimeout(() => {
              isFrameInFlightRef.current = false;
              droppedFramesCountRef.current += 1;
              updateTelemetryHud(Date.now());
              webViewRef.current?.injectJavaScript(
                'window.resetFrameProcessing && window.resetFrameProcessing(); true;'
              );
              if (isLoopActiveRef.current && isMountedInModalRef.current) {
                scheduleNextFrameCapture(40);
              }
            }, 3500);

            webViewRef.current.injectJavaScript(
              `window.processBase64Frame && window.processBase64Frame(${JSON.stringify(
                photo.base64
              )}, ${ts}, ${frameId}); true;`
            );
          } else {
            isFrameInFlightRef.current = false;
            droppedFramesCountRef.current += 1;
            updateTelemetryHud(Date.now());
            scheduleNextFrameCapture(40);
          }
        } catch {
          clearTimeout(localPreCaptureTimer);
          if (preCaptureWatchdogTimerRef.current === localPreCaptureTimer) {
            preCaptureWatchdogTimerRef.current = null;
          }
          // Only clear coordinator pending state if this failed capture is still the active capture
          if (
            captureId === coordinatorRef.current.getActiveCaptureId() &&
            lifecycleGen === coordinatorRef.current.getLifecycleGen()
          ) {
            coordinatorRef.current.pauseCaptureLoop();
            isTakingPictureRef.current = false;
            isFrameInFlightRef.current = false;
          }
          droppedFramesCountRef.current += 1;
          processingErrorsCountRef.current += 1;
          updateTelemetryHud(Date.now());

          if (isLoopActiveRef.current && isMountedInModalRef.current) {
            scheduleNextFrameCapture(140);
          }
        }
      };

      if (delayMs <= 0) {
        executeCapture();
      } else {
        captureTimerRef.current = setTimeout(executeCapture, delayMs);
      }
    },
    [stopCaptureLoop, updateTelemetryHud]
  );

  // Manage frame capture loop lifecycle
  useEffect(() => {
    if (
      visible &&
      isAssessmentActive &&
      isCameraReady &&
      modelStatus === 'ready' &&
      permission?.granted &&
      !cameraMountError &&
      !isSwitchingCamera &&
      cameraRecoveryState === 'ready'
    ) {
      if (!isLoopActiveRef.current) {
        isLoopActiveRef.current = true;
        webViewRef.current?.injectJavaScript(
          'window.resetFrameProcessing && window.resetFrameProcessing(); true;'
        );
        scheduleNextFrameCapture(0);
      }
    } else {
      stopCaptureLoop(false);
    }
  }, [
    visible,
    isAssessmentActive,
    isCameraReady,
    modelStatus,
    permission?.granted,
    cameraMountError,
    isSwitchingCamera,
    cameraRecoveryState,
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
          if (payload.delegate) {
            setModelDelegate(payload.delegate);
          }
        } else if (payload.type === 'MODEL_ERROR') {
          setModelStatus('error');
          setModelErrorMessage(
            payload.error || 'Unable to load MediaPipe Pose Landmarker model.'
          );
          processingErrorsCountRef.current += 1;
          updateTelemetryHud(Date.now());
          stopCaptureLoop(false);
        } else if (payload.type === 'POSE_RESULT') {
          const incomingFrameId = Number(payload.frameId || 0);
          const captureTs = Number(payload.timestampMs || 0);
          const now = Date.now();
          const latencyMs = captureTs > 0 ? now - captureTs : 0;

          // Reject stale frames that completed after a newer frame was already processed
          if (incomingFrameId > 0 && incomingFrameId < lastProcessedFrameIdRef.current) {
            droppedFramesCountRef.current += 1;
            updateTelemetryHud(now, lastProcessedFrameIdRef.current, latencyMs, payload.delegate);
            if (isLoopActiveRef.current) {
              scheduleNextFrameCapture(10);
            }
            return;
          }
          if (incomingFrameId > 0) {
            lastProcessedFrameIdRef.current = incomingFrameId;
          }

          // Update decoded image dimensions from WebView (respecting EXIF orientation)
          const fw = Number(payload.frameWidth || 0);
          const fh = Number(payload.frameHeight || 0);
          if (fw > 0 && fh > 0) {
            capturedImageSizeRef.current = {
              width: Math.min(fw, fh),
              height: Math.max(fw, fh),
            };
          }

          // Performance telemetry recording
          const inferMs = Number(payload.inferDurationMs || 0);
          const decodeMs = Number(payload.decodeDurationMs || 0);
          const capMs = lastCaptureDurationRef.current;

          processedFrameTimestampsRef.current.push(now);
          latencyAccumulatorRef.current.push(latencyMs);
          inferDurationAccumulatorRef.current.push(inferMs);
          decodeDurationAccumulatorRef.current.push(decodeMs);
          captureDurationAccumulatorRef.current.push(capMs);

          // Maintain rolling window for metrics (last 20 frames)
          if (latencyAccumulatorRef.current.length > 20) {
            latencyAccumulatorRef.current.shift();
            inferDurationAccumulatorRef.current.shift();
            decodeDurationAccumulatorRef.current.shift();
            captureDurationAccumulatorRef.current.shift();
          }

          updateTelemetryHud(now, incomingFrameId, latencyMs, payload.delegate);

          const detected: PoseLandmark[] = Array.isArray(payload.landmarks)
            ? payload.landmarks
            : [];

          let analysis: ExerciseAnalysisSnapshot | null = null;
          if (analyzerRef.current && isLoopActiveRef.current) {
            analysis = analyzerRef.current.processFrame(
              detected,
              captureTs || now
            );
            setSnapshot(analysis);
          }

          // Render body landmarks whenever MediaPipe detects the 33-keypoint topology:
          // Never wipe landmarks after 600ms while the next camera capture/inference is still in flight
          if (detected.length >= 29) {
            lastLandmarkTimestampRef.current = captureTs || now;
            setLandmarks(detected);

            const timerGen = ++overlayTimerGenRef.current;
            if (overlayExpirationTimerRef.current) {
              clearTimeout(overlayExpirationTimerRef.current);
            }
            overlayExpirationTimerRef.current = setTimeout(() => {
              if (timerGen !== overlayTimerGenRef.current) return;
              // Do not clear overlay if a frame capture or inference is actively in flight
              if (isFrameInFlightRef.current || isTakingPictureRef.current) return;
              setLandmarks([]);
            }, 5000);
          } else {
            overlayTimerGenRef.current += 1;
            if (overlayExpirationTimerRef.current) {
              clearTimeout(overlayExpirationTimerRef.current);
              overlayExpirationTimerRef.current = null;
            }
            lastLandmarkTimestampRef.current = 0;
            setLandmarks([]);
          }

          if (isLoopActiveRef.current) {
            scheduleNextFrameCapture(10);
          }
        } else if (
          payload.type === 'FRAME_SKIPPED' ||
          payload.type === 'DETECT_ERROR'
        ) {
          droppedFramesCountRef.current += 1;
          if (payload.type === 'DETECT_ERROR') {
            processingErrorsCountRef.current += 1;
          }
          updateTelemetryHud(Date.now());
          if (isLoopActiveRef.current) {
            scheduleNextFrameCapture(40);
          }
        }
      } catch {
        processingErrorsCountRef.current += 1;
        updateTelemetryHud(Date.now());
        if (isLoopActiveRef.current) {
          scheduleNextFrameCapture(40);
        }
      }
    },
    [scheduleNextFrameCapture, stopCaptureLoop, updateTelemetryHud]
  );

  const handleToggleFacing = () => {
    if (isSwitchingCamera) return; // Rapid-tap re-entrancy protection
    const { canToggle, newLifecycleGen } = coordinatorRef.current.requestCameraToggle();
    if (!canToggle) return;

    setIsSwitchingCamera(true);
    setIsCameraReady(false);
    setLandmarks([]);
    setSnapshot(null);

    // Cancel pending timers to prevent CameraX re-binding collisions
    if (captureTimerRef.current) {
      clearTimeout(captureTimerRef.current);
      captureTimerRef.current = null;
    }
    if (watchdogTimerRef.current) {
      clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
    if (preCaptureWatchdogTimerRef.current) {
      clearTimeout(preCaptureWatchdogTimerRef.current);
      preCaptureWatchdogTimerRef.current = null;
    }
    overlayTimerGenRef.current += 1;
    if (overlayExpirationTimerRef.current) {
      clearTimeout(overlayExpirationTimerRef.current);
      overlayExpirationTimerRef.current = null;
    }
    webViewRef.current?.injectJavaScript(
      'window.resetFrameProcessing && window.resetFrameProcessing(); true;'
    );

    setCameraKey(newLifecycleGen);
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
    if (
      !isAssessmentActive &&
      !isCameraReady &&
      cameraRef.current &&
      !cameraMountError &&
      !isSwitchingCamera &&
      cameraRecoveryState !== 'camera_unavailable'
    ) {
      handleCameraReady();
    }
    setIsAssessmentActive((prev) => !prev);
  };

  const handleResetSession = () => {
    stopCaptureLoop();
    setIsAssessmentActive(false);
    setElapsedSessionSeconds(0);
    setLandmarks([]);
    setSnapshot(null);
    droppedFramesCountRef.current = 0;
    processingErrorsCountRef.current = 0;
    lastLandmarkTimestampRef.current = 0;
    capturedFrameTimestampsRef.current = [];
    processedFrameTimestampsRef.current = [];
    latencyAccumulatorRef.current = [];
    inferDurationAccumulatorRef.current = [];
    decodeDurationAccumulatorRef.current = [];
    captureDurationAccumulatorRef.current = [];
    setTelemetry((prev) => ({
      ...prev,
      effectiveFps: 0,
      cameraFps: 0,
      averageLatencyMs: 0,
      landmarkAgeMs: 0,
      averageInferMs: 0,
      maxInferMs: 0,
      averageDecodeMs: 0,
      averageCaptureMs: 0,
      droppedFrames: 0,
      processingErrors: 0,
    }));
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

    const summary = analyzerRef.current.buildSessionSummary(activity.rubric);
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
      {
        ...summary.metrics,
        facialVerificationStatus,
        facialMatchConfidence,
        facialVerifiedAt: facialVerifiedAt || new Date().toISOString(),
      }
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
    if (cameraRecoveryState === 'camera_unavailable') {
      return {
        label: 'Camera Stalled (Tap Restart)',
        color: COLORS.error,
        bg: 'rgba(220, 38, 38, 0.25)',
      };
    }
    if (isSwitchingCamera || cameraRecoveryState === 'recovering') {
      return {
        label: 'Rebinding Camera...',
        color: COLORS.warning,
        bg: 'rgba(217, 119, 6, 0.25)',
      };
    }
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
    if (!snapshot || (!snapshot.isBodyVisible && landmarks.length < 29)) {
      return {
        label: 'No Body in Frame',
        color: COLORS.warning,
        bg: 'rgba(217, 119, 6, 0.25)',
      };
    }
    return {
      label: `33 Landmarks (${snapshot.visibilityScore}%) • ${modelDelegate}`,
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
          ) : cameraRecoveryState === 'camera_unavailable' ? (
            <View style={styles.centerStateBox}>
              <Feather name="alert-triangle" size={42} color={COLORS.error} />
              <Text style={styles.stateTitle}>Camera Stalled</Text>
              <Text style={styles.stateSubtitle}>
                The camera hardware stopped responding after repeated capture timeouts. Tap below to restart the camera session.
              </Text>
              <Button
                title="Restart Camera"
                variant="primary"
                onPress={handleRestartCamera}
                style={{ marginTop: SPACING.md }}
              />
            </View>
          ) : (
            <>
              <CameraView
                key={`camera-view-${cameraKey}`}
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing={facing}
                pictureSize="640x480"
                animateShutter={false}
                onCameraReady={handleCameraReady}
                onMountError={(err) =>
                  setCameraMountError(
                    err.message || 'Unable to access camera hardware on this device.'
                  )
                }
              />

              {/* Real-Time MediaPipe Skeleton & Landmark Overlay with Dynamic CENTER_CROP Aspect-Fill Alignment */}
              {(() => {
                if (
                  landmarks.length < 29 ||
                  !isAssessmentActive ||
                  isSwitchingCamera ||
                  cameraRecoveryState !== 'ready'
                ) {
                  return null;
                }

                // Dynamic aspect-fill transformation using real captured image dimensions
                const transform = calculateCenterCropTransform(
                  capturedImageSizeRef.current,
                  viewfinderSize
                );
                const isFront = facing === 'front';
                const minRenderVis = Math.min(
                  0.2,
                  EXERCISE_THRESHOLDS.MIN_LANDMARK_VISIBILITY
                );

                return (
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
                        (start.visibility ?? 0) < minRenderVis ||
                        (end.visibility ?? 0) < minRenderVis
                      ) {
                        return null;
                      }
                      const p1 = mapLandmarkToViewfinder(start, transform, isFront);
                      const p2 = mapLandmarkToViewfinder(end, transform, isFront);

                      return (
                        <Line
                          key={`bone-${startIdx}-${endIdx}`}
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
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
                      if ((lm.visibility ?? 0) < minRenderVis) {
                        return null;
                      }
                      const pt = mapLandmarkToViewfinder(lm, transform, isFront);
                      return (
                        <Circle
                          key={`joint-${idx}`}
                          cx={pt.x}
                          cy={pt.y}
                          r={5.5}
                          fill="#FFFFFF"
                          stroke={
                            snapshot?.isPostureValid
                              ? COLORS.primary
                              : COLORS.warning
                          }
                          strokeWidth={2.5}
                        />
                      );
                    })}
                  </Svg>
                );
              })()}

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

              {/* Development Performance Telemetry Debug HUD (Hidden in production) */}
              {__DEV__ && (
                <View style={styles.debugHud} pointerEvents="none">
                  <Text style={styles.debugHudText}>
                    {`FPS: ${telemetry.effectiveFps.toFixed(1)} (Cam: ${telemetry.cameraFps.toFixed(1)}) | Lat: ${Math.round(
                      telemetry.averageLatencyMs
                    )}ms (Age: ${Math.round(telemetry.landmarkAgeMs)}ms) | Infer: ${Math.round(
                      telemetry.averageInferMs
                    )}ms [Max: ${Math.round(telemetry.maxInferMs)}ms] (${telemetry.delegate}) | Drops: ${
                      telemetry.droppedFrames
                    } | Errs: ${telemetry.processingErrors} | Mem: ${
                      telemetry.memoryUsageMB !== undefined
                        ? `${telemetry.memoryUsageMB}MB`
                        : 'N/A (Hermes)'
                    }`}
                  </Text>
                </View>
              )}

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
  debugHud: {
    position: 'absolute',
    top: 56,
    left: 14,
    right: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderRadius: RADIUS.sm,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.45)',
    alignItems: 'center',
  },
  debugHudText: {
    color: '#4ADE80',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
