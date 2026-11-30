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
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, CameraType, useCameraPermissions } from 'expo-camera';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import Svg, { Line, Circle } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../constants/theme';
import {
  Activity,
  PoseLandmark,
  ExerciseSessionMetrics,
  isTimedHoldExercise,
} from '../../types';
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
  ) => void | Promise<boolean | void>;
}

type ModelStatus = 'loading' | 'ready' | 'error';
type CaptureMode = 'live_webview' | 'native_capture';

interface PendingNativeFrame {
  base64: string;
  ts: number;
  width?: number;
  height?: number;
}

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
  const [captureMode, setCaptureMode] = useState<CaptureMode>('live_webview');
  const [isWebViewReady, setIsWebViewReady] = useState(false);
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
  const [isSubmittingAssessment, setIsSubmittingAssessment] = useState(false);
  const [elapsedSessionSeconds, setElapsedSessionSeconds] = useState(0);

  const [landmarks, setLandmarks] = useState<PoseLandmark[]>([]);
  const [snapshot, setSnapshot] = useState<ExerciseAnalysisSnapshot | null>(null);
  const [viewfinderSize, setViewfinderSize] = useState({ width: 320, height: 420 });
  const [capturedImageSize, setCapturedImageSize] = useState({ width: 3, height: 4 });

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
  const webViewRef = useRef<WebView<object> | null>(null);
  const analyzerRef = useRef<ExercisePoseAnalyzer | null>(null);
  const viewfinderSizeRef = useRef({ width: 320, height: 420 });

  // Mode & active-session mirrors for async callbacks
  const captureModeRef = useRef<CaptureMode>('live_webview');
  const isAssessmentActiveRef = useRef(false);
  const facingRef = useRef<CameraType>('front');
  const liveCameraFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveCameraStartedRef = useRef(false);

  // Single-loop synchronization guards & dedicated frame watchdog (native_capture fallback)
  const coordinatorRef = useRef<CameraLifecycleCoordinator>(
    new CameraLifecycleCoordinator({ maxConsecutiveTimeouts: 3 })
  );
  const capturedImageSizeRef = useRef<{ width: number; height: number }>({ width: 3, height: 4 });
  const overlayTimerGenRef = useRef<number>(0);

  const isLoopActiveRef = useRef(false);
  // Independent pipelining flags so takePictureAsync overlaps WebView inference in fallback mode
  const isTakingPictureRef = useRef(false);
  const isInferenceBusyRef = useRef(false);
  const pendingFrameRef = useRef<PendingNativeFrame | null>(null);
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
  const lastTelemetryUpdateRef = useRef(0);

  useEffect(() => {
    captureModeRef.current = captureMode;
  }, [captureMode]);

  useEffect(() => {
    isAssessmentActiveRef.current = isAssessmentActive;
  }, [isAssessmentActive]);

  useEffect(() => {
    facingRef.current = facing;
  }, [facing]);

  const targetCount = activity
    ? activity.targetValue ??
      parseTargetValue(activity.exerciseType, activity.targetDescription)
    : 15;
  const isTimedHold = activity ? isTimedHoldExercise(activity.exerciseType) : false;

  const clearLiveCameraFallbackTimer = useCallback(() => {
    if (liveCameraFallbackTimerRef.current) {
      clearTimeout(liveCameraFallbackTimerRef.current);
      liveCameraFallbackTimerRef.current = null;
    }
  }, []);

  const activateNativeFallback = useCallback(
    (_reason?: string) => {
      clearLiveCameraFallbackTimer();
      liveCameraStartedRef.current = false;
      if (captureModeRef.current === 'native_capture') {
        return;
      }
      captureModeRef.current = 'native_capture';
      webViewRef.current?.injectJavaScript(
        'window.stopLiveCamera && window.stopLiveCamera(); true;'
      );
      const nextGen = coordinatorRef.current.triggerManualRecovery();
      setCaptureMode('native_capture');
      setCameraKey(nextGen);
      setIsCameraReady(false);
      setIsSwitchingCamera(false);
      setCameraMountError(null);
      setCameraRecoveryState('ready');
    },
    [clearLiveCameraFallbackTimer]
  );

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
    isInferenceBusyRef.current = false;
    isTakingPictureRef.current = false;
    pendingFrameRef.current = null;
    if (fullStop) {
      coordinatorRef.current.stop();
      clearLiveCameraFallbackTimer();
      liveCameraStartedRef.current = false;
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
      fullStop
        ? 'window.setLiveTrackingActive && window.setLiveTrackingActive(false); window.stopLiveCamera && window.stopLiveCamera(); window.resetFrameProcessing && window.resetFrameProcessing(); true;'
        : 'window.setLiveTrackingActive && window.setLiveTrackingActive(false); window.resetFrameProcessing && window.resetFrameProcessing(); true;'
    );
  }, [clearLiveCameraFallbackTimer]);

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
        captureModeRef.current = 'live_webview';
        liveCameraStartedRef.current = false;
        setCaptureMode('live_webview');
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
      setIsWebViewReady(false);
      setIsAssessmentActive(false);
      setIsCameraReady(false);
      setLandmarks([]);
    }
  }, [visible, activity, stopCaptureLoop]);

  // Ensure cleanup on component unmount
  useEffect(() => {
    return () => {
      isMountedInModalRef.current = false;
      clearLiveCameraFallbackTimer();
      stopCaptureLoop(true);
    };
  }, [clearLiveCameraFallbackTimer, stopCaptureLoop]);

  // Primary Mode (live_webview): Start WebView getUserMedia stream once permission is granted
  // and WebView script is ready; automatically fall back to native_capture if video does not
  // report ready within 5000ms.
  useEffect(() => {
    if (
      !visible ||
      !permission?.granted ||
      !isWebViewReady ||
      captureMode !== 'live_webview' ||
      liveCameraStartedRef.current
    ) {
      return;
    }

    liveCameraStartedRef.current = true;
    const requestedFacing = facingRef.current === 'front' ? 'user' : 'environment';
    clearLiveCameraFallbackTimer();
    liveCameraFallbackTimerRef.current = setTimeout(() => {
      if (isMountedInModalRef.current && captureModeRef.current === 'live_webview') {
        activateNativeFallback('Live WebView camera startup timed out after 5000ms.');
      }
    }, 5000);

    webViewRef.current?.injectJavaScript(
      `window.startLiveCamera && window.startLiveCamera(${JSON.stringify(requestedFacing)}); true;`
    );
  }, [
    visible,
    permission?.granted,
    isWebViewReady,
    captureMode,
    clearLiveCameraFallbackTimer,
    activateNativeFallback,
  ]);

  // Primary Mode (live_webview): Sync pause/resume state into WebView RAF inference loop
  useEffect(() => {
    if (captureMode !== 'live_webview' || !isWebViewReady || !webViewRef.current) {
      return;
    }
    const shouldTrack =
      visible &&
      isAssessmentActive &&
      isCameraReady &&
      modelStatus === 'ready' &&
      Boolean(permission?.granted) &&
      !isSwitchingCamera;
    webViewRef.current.injectJavaScript(
      `window.setLiveTrackingActive && window.setLiveTrackingActive(${shouldTrack ? 'true' : 'false'}); true;`
    );
  }, [
    captureMode,
    isWebViewReady,
    visible,
    isAssessmentActive,
    isCameraReady,
    modelStatus,
    permission?.granted,
    isSwitchingCamera,
  ]);

  // Sync live skeleton color to WebView canvas whenever posture validity or phase changes
  useEffect(() => {
    if (!isWebViewReady || !webViewRef.current) return;
    const isValidForm =
      isAssessmentActive &&
      Boolean(snapshot?.isPostureValid) &&
      snapshot?.phase !== 'paused' &&
      snapshot?.phase !== 'out_of_frame';
    const hexColor = isValidForm ? COLORS.primaryLight : COLORS.warning;
    webViewRef.current.injectJavaScript(
      `window.setSkeletonColor && window.setSkeletonColor(${JSON.stringify(hexColor)}); true;`
    );
  }, [isWebViewReady, isAssessmentActive, snapshot?.isPostureValid, snapshot?.phase]);

  const handleCameraReady = useCallback(() => {
    coordinatorRef.current.onCameraReady(coordinatorRef.current.getLifecycleGen());
    setIsCameraReady(true);
    setIsSwitchingCamera(false);
    setCameraMountError(null);
    setCameraRecoveryState('ready');
  }, []);

  // Fallback readiness guard (native_capture ONLY): if CameraView is mounted with granted
  // permission and onCameraReady fired before listener attachment or was coalesced by Android CameraX
  useEffect(() => {
    if (
      captureMode !== 'native_capture' ||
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
    captureMode,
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

  const updateCapturedImageDimensions = useCallback((width: number, height: number) => {
    if (
      capturedImageSizeRef.current.width !== width ||
      capturedImageSizeRef.current.height !== height
    ) {
      capturedImageSizeRef.current = { width, height };
      setCapturedImageSize({ width, height });
    }
  }, []);

  const dispatchFrameToWebView = useCallback(
    (frame: PendingNativeFrame) => {
      const dispatch = (targetFrame: PendingNativeFrame) => {
        if (
          !isLoopActiveRef.current ||
          !isMountedInModalRef.current ||
          !webViewRef.current ||
          captureModeRef.current !== 'native_capture'
        ) {
          return;
        }

        isInferenceBusyRef.current = true;
        const frameId = ++frameSequenceRef.current;

        // Dedicated WebView inference watchdog (3500ms):
        // Never advances lastProcessedFrameIdRef prematurely so late-finishing valid frames are still accepted
        if (watchdogTimerRef.current) {
          clearTimeout(watchdogTimerRef.current);
        }
        watchdogTimerRef.current = setTimeout(() => {
          isInferenceBusyRef.current = false;
          droppedFramesCountRef.current += 1;
          updateTelemetryHud(Date.now());
          webViewRef.current?.injectJavaScript(
            'window.resetFrameProcessing && window.resetFrameProcessing(); true;'
          );
          if (pendingFrameRef.current && isLoopActiveRef.current) {
            const queued = pendingFrameRef.current;
            pendingFrameRef.current = null;
            dispatch(queued);
          }
        }, 3500);

        const isPortraitViewfinder =
          viewfinderSizeRef.current.height >= viewfinderSizeRef.current.width;
        const webFacing = facingRef.current === 'front' ? 'user' : 'environment';

        webViewRef.current.injectJavaScript(
          `window.processBase64Frame && window.processBase64Frame(${JSON.stringify(
            targetFrame.base64
          )}, ${targetFrame.ts}, ${frameId}, ${
            isPortraitViewfinder ? 'true' : 'false'
          }, ${JSON.stringify(webFacing)}); true;`
        );
      };
      dispatch(frame);
    },
    [updateTelemetryHud]
  );

  const scheduleNextFrameCapture = useCallback(
    (delayMs: number = 0) => {
      const schedule = (waitMs: number) => {
        if (
          captureModeRef.current !== 'native_capture' ||
          !isLoopActiveRef.current ||
          !isMountedInModalRef.current
        ) {
          return;
        }
        if (captureTimerRef.current) {
          clearTimeout(captureTimerRef.current);
          captureTimerRef.current = null;
        }

        const executeCapture = async () => {
          if (
            captureModeRef.current !== 'native_capture' ||
            !isLoopActiveRef.current ||
            !isMountedInModalRef.current
          ) {
            return;
          }
          // Keep isTakingPictureRef independent from isInferenceBusyRef for pipelining
          if (
            isTakingPictureRef.current ||
            !cameraRef.current ||
            !coordinatorRef.current.canStartCapture()
          ) {
            schedule(40);
            return;
          }

          const ticket = coordinatorRef.current.beginCapture();
          if (!ticket) {
            schedule(40);
            return;
          }
          const { captureId, lifecycleGen } = ticket;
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
            droppedFramesCountRef.current += 1;
            processingErrorsCountRef.current += 1;
            updateTelemetryHud(Date.now());

            const timeoutResult = coordinatorRef.current.onCaptureTimeout(
              captureId,
              lifecycleGen
            );
            if (timeoutResult.shouldCircuitBreak) {
              stopCaptureLoop(false);
              setCameraRecoveryState('camera_unavailable');
            } else {
              const nextKey = coordinatorRef.current.beginAutomaticRecovery();
              setCameraKey(nextKey);
              setIsCameraReady(false);
              setCameraRecoveryState('recovering');
            }
          }, 3500);
          preCaptureWatchdogTimerRef.current = localPreCaptureTimer;

          try {
            // Use skipProcessing: false with 640x480 pictureSize and 0.22 JPEG quality:
            // Native code rotates the bitmap upright using EXIF orientation and compresses to ~10KB.
            // Any portrait/landscape mismatch against portrait-locked CameraView is compensated
            // atomically alongside landmarks in mediapipePoseHtml.ts before POSE_RESULT updates
            // capturedImageSize.
            const photo = await cameraRef.current.takePictureAsync({
              quality: 0.22,
              base64: true,
              skipProcessing: false,
              shutterSound: false,
            });

            clearTimeout(localPreCaptureTimer);
            if (preCaptureWatchdogTimerRef.current === localPreCaptureTimer) {
              preCaptureWatchdogTimerRef.current = null;
            }

            const isValid = coordinatorRef.current.onCaptureSuccess(captureId, lifecycleGen);
            if (!isValid || !photo?.base64) {
              if (captureId === coordinatorRef.current.getActiveCaptureId()) {
                isTakingPictureRef.current = false;
              }
              droppedFramesCountRef.current += 1;
              updateTelemetryHud(Date.now());
              if (isLoopActiveRef.current && isMountedInModalRef.current) {
                schedule(40);
              }
              return;
            }

            const capDuration = Date.now() - tCapStart;
            lastCaptureDurationRef.current = capDuration;
            capturedFrameTimestampsRef.current.push(Date.now());
            isTakingPictureRef.current = false;

            if (
              photo.base64 &&
              isLoopActiveRef.current &&
              isMountedInModalRef.current &&
              captureModeRef.current === 'native_capture'
            ) {
              const nextFrame: PendingNativeFrame = {
                base64: photo.base64,
                ts: Date.now(),
                width: photo.width,
                height: photo.height,
              };

              if (!isInferenceBusyRef.current) {
                // Dispatch immediately AND pipeline next takePictureAsync without waiting for inference
                dispatchFrameToWebView(nextFrame);
              } else {
                // Keep only the freshest captured frame while inference finishes (zero queue lag)
                if (pendingFrameRef.current) {
                  droppedFramesCountRef.current += 1;
                }
                pendingFrameRef.current = nextFrame;
              }

              // Pipeline next capture immediately
              schedule(10);
            }
          } catch {
            clearTimeout(localPreCaptureTimer);
            if (preCaptureWatchdogTimerRef.current === localPreCaptureTimer) {
              preCaptureWatchdogTimerRef.current = null;
            }
            if (
              captureId === coordinatorRef.current.getActiveCaptureId() &&
              lifecycleGen === coordinatorRef.current.getLifecycleGen()
            ) {
              coordinatorRef.current.pauseCaptureLoop();
              isTakingPictureRef.current = false;
            }
            droppedFramesCountRef.current += 1;
            processingErrorsCountRef.current += 1;
            updateTelemetryHud(Date.now());

            if (isLoopActiveRef.current && isMountedInModalRef.current) {
              schedule(100);
            }
          }
        };

        if (waitMs <= 0) {
          executeCapture();
        } else {
          captureTimerRef.current = setTimeout(executeCapture, waitMs);
        }
      };

      schedule(delayMs);
    },
    [dispatchFrameToWebView, stopCaptureLoop, updateTelemetryHud]
  );

  // Manage fallback native_capture frame capture loop lifecycle (NEVER runs in live_webview mode)
  useEffect(() => {
    if (
      captureMode === 'native_capture' &&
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
    } else if (captureMode === 'native_capture') {
      stopCaptureLoop(false);
    }
  }, [
    captureMode,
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
      try {
        const payload = JSON.parse(event.nativeEvent.data);

        if (payload.type === 'WEBVIEW_READY') {
          setIsWebViewReady(true);
          return;
        }

        if (payload.type === 'LIVE_CAMERA_READY') {
          clearLiveCameraFallbackTimer();
          setIsCameraReady(true);
          setIsSwitchingCamera(false);
          setCameraMountError(null);
          setCameraRecoveryState('ready');
          if (
            typeof payload.videoWidth === 'number' &&
            typeof payload.videoHeight === 'number' &&
            payload.videoWidth > 0 &&
            payload.videoHeight > 0
          ) {
            updateCapturedImageDimensions(payload.videoWidth, payload.videoHeight);
          }
          return;
        }

        if (payload.type === 'LIVE_CAMERA_UNAVAILABLE') {
          activateNativeFallback(payload.reason);
          return;
        }

        if (payload.type === 'MODEL_READY') {
          setIsWebViewReady(true);
          setModelStatus('ready');
          setModelErrorMessage(null);
          if (payload.delegate) {
            setModelDelegate(payload.delegate);
          }
          return;
        }

        if (payload.type === 'MODEL_ERROR') {
          setModelStatus('error');
          setModelErrorMessage(
            payload.error || 'Unable to load MediaPipe Pose Landmarker model.'
          );
          processingErrorsCountRef.current += 1;
          updateTelemetryHud(Date.now());
          stopCaptureLoop(false);
          return;
        }

        if (payload.type === 'POSE_RESULT') {
          const isNativeFallbackResult =
            payload.source === 'native_capture' ||
            captureModeRef.current === 'native_capture';

          if (isNativeFallbackResult) {
            if (watchdogTimerRef.current) {
              clearTimeout(watchdogTimerRef.current);
              watchdogTimerRef.current = null;
            }
            isInferenceBusyRef.current = false;
          }

          const incomingFrameId = Number(payload.frameId || 0);
          const captureTs = Number(payload.timestampMs || 0);
          const now = Date.now();
          const latencyMs = captureTs > 0 ? Math.max(0, now - captureTs) : 0;

          // Reject stale out-of-order frames in native_capture mode
          if (
            isNativeFallbackResult &&
            incomingFrameId > 0 &&
            incomingFrameId < lastProcessedFrameIdRef.current
          ) {
            droppedFramesCountRef.current += 1;
            updateTelemetryHud(now, lastProcessedFrameIdRef.current, latencyMs, payload.delegate);
          } else {
            if (incomingFrameId > 0) {
              lastProcessedFrameIdRef.current = incomingFrameId;
            }

            // Update decoded image dimensions from WebView (already aligned with renderLandmarks)
            const fw = Number(payload.frameWidth || 0);
            const fh = Number(payload.frameHeight || 0);
            if (fw > 0 && fh > 0) {
              updateCapturedImageDimensions(fw, fh);
            }

            // Performance telemetry recording
            const inferMs = Number(payload.inferDurationMs || 0);
            const decodeMs = Number(payload.decodeDurationMs || 0);
            const capMs = isNativeFallbackResult ? lastCaptureDurationRef.current : 0;

            processedFrameTimestampsRef.current.push(now);
            latencyAccumulatorRef.current.push(latencyMs);
            inferDurationAccumulatorRef.current.push(inferMs);
            decodeDurationAccumulatorRef.current.push(decodeMs);
            captureDurationAccumulatorRef.current.push(capMs);

            if (latencyAccumulatorRef.current.length > 20) {
              latencyAccumulatorRef.current.shift();
              inferDurationAccumulatorRef.current.shift();
              decodeDurationAccumulatorRef.current.shift();
              captureDurationAccumulatorRef.current.shift();
            }

            updateTelemetryHud(now, incomingFrameId, latencyMs, payload.delegate);

            // Dual coordinate spaces:
            // - renderDetected: unrotated display/viewfinder space (matches <video> or CameraView pixel-for-pixel)
            // - analysisDetected: gravity-upright space (Y=0 up, Y=1 physical floor) for biomechanics
            const renderDetected: PoseLandmark[] = Array.isArray(payload.landmarks)
              ? payload.landmarks
              : [];
            const analysisDetected: PoseLandmark[] =
              Array.isArray(payload.analysisLandmarks) &&
              payload.analysisLandmarks.length >= 29
                ? payload.analysisLandmarks
                : renderDetected;
            const worldDetected: PoseLandmark[] | undefined =
              Array.isArray(payload.worldLandmarks) && payload.worldLandmarks.length >= 29
                ? payload.worldLandmarks
                : undefined;

            if (analyzerRef.current && isAssessmentActiveRef.current) {
              const analysis = analyzerRef.current.processFrame(
                analysisDetected,
                captureTs || now,
                worldDetected
              );
              setSnapshot(analysis);
            }

            if (renderDetected.length >= 29) {
              lastLandmarkTimestampRef.current = captureTs || now;
              setLandmarks(renderDetected);

              if (isNativeFallbackResult) {
                const timerGen = ++overlayTimerGenRef.current;
                if (overlayExpirationTimerRef.current) {
                  clearTimeout(overlayExpirationTimerRef.current);
                }
                overlayExpirationTimerRef.current = setTimeout(() => {
                  if (timerGen !== overlayTimerGenRef.current) return;
                  if (isInferenceBusyRef.current || isTakingPictureRef.current) return;
                  setLandmarks([]);
                }, 5000);
              }
            } else {
              overlayTimerGenRef.current += 1;
              if (overlayExpirationTimerRef.current) {
                clearTimeout(overlayExpirationTimerRef.current);
                overlayExpirationTimerRef.current = null;
              }
              lastLandmarkTimestampRef.current = 0;
              setLandmarks([]);
            }
          }

          // In native_capture mode, immediately dispatch any queued newest frame
          if (isNativeFallbackResult && isLoopActiveRef.current) {
            if (pendingFrameRef.current && !isInferenceBusyRef.current) {
              const queued = pendingFrameRef.current;
              pendingFrameRef.current = null;
              dispatchFrameToWebView(queued);
            }
            if (!isTakingPictureRef.current) {
              scheduleNextFrameCapture(10);
            }
          }
        } else if (
          payload.type === 'FRAME_SKIPPED' ||
          payload.type === 'DETECT_ERROR'
        ) {
          if (watchdogTimerRef.current) {
            clearTimeout(watchdogTimerRef.current);
            watchdogTimerRef.current = null;
          }
          isInferenceBusyRef.current = false;
          droppedFramesCountRef.current += 1;
          if (payload.type === 'DETECT_ERROR') {
            processingErrorsCountRef.current += 1;
          }
          updateTelemetryHud(Date.now());
          if (captureModeRef.current === 'native_capture' && isLoopActiveRef.current) {
            if (pendingFrameRef.current) {
              const queued = pendingFrameRef.current;
              pendingFrameRef.current = null;
              dispatchFrameToWebView(queued);
            } else if (!isTakingPictureRef.current) {
              scheduleNextFrameCapture(40);
            }
          }
        }
      } catch {
        isInferenceBusyRef.current = false;
        processingErrorsCountRef.current += 1;
        updateTelemetryHud(Date.now());
        if (
          captureModeRef.current === 'native_capture' &&
          isLoopActiveRef.current &&
          !isTakingPictureRef.current
        ) {
          scheduleNextFrameCapture(40);
        }
      }
    },
    [
      activateNativeFallback,
      clearLiveCameraFallbackTimer,
      dispatchFrameToWebView,
      scheduleNextFrameCapture,
      stopCaptureLoop,
      updateCapturedImageDimensions,
      updateTelemetryHud,
    ]
  );

  const handleToggleFacing = () => {
    if (isSwitchingCamera) return; // Rapid-tap re-entrancy protection
    const nextFacing: CameraType = facing === 'front' ? 'back' : 'front';

    if (captureMode === 'live_webview') {
      setIsSwitchingCamera(true);
      setIsCameraReady(false);
      setLandmarks([]);
      setSnapshot(null);
      setFacing(nextFacing);

      clearLiveCameraFallbackTimer();
      liveCameraFallbackTimerRef.current = setTimeout(() => {
        if (isMountedInModalRef.current && captureModeRef.current === 'live_webview') {
          activateNativeFallback('Live WebView camera switch timed out after 5000ms.');
        }
      }, 5000);

      const webFacing = nextFacing === 'front' ? 'user' : 'environment';
      webViewRef.current?.injectJavaScript(
        `window.setFacingMode && window.setFacingMode(${JSON.stringify(webFacing)}); true;`
      );
      return;
    }

    const { canToggle, newLifecycleGen } = coordinatorRef.current.requestCameraToggle();
    if (!canToggle) return;

    setIsSwitchingCamera(true);
    setIsCameraReady(false);
    setLandmarks([]);
    setSnapshot(null);
    pendingFrameRef.current = null;
    isInferenceBusyRef.current = false;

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
    setFacing(nextFacing);
  };

  const handleRetryModelInit = () => {
    setModelStatus('loading');
    setModelErrorMessage(null);
    setIsWebViewReady(false);
    liveCameraStartedRef.current = false;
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
      captureMode === 'native_capture' &&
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
    stopCaptureLoop(false);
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

  const performCloseModal = () => {
    stopCaptureLoop(true);
    setIsAssessmentActive(false);
    setModelErrorMessage(null);
    setIsSubmittingAssessment(false);
    if (webViewRef.current) {
      webViewRef.current.injectJavaScript(
        'window.cleanupPoseLandmarker && window.cleanupPoseLandmarker(); true;'
      );
    }
    onClose();
  };

  const handleCloseModal = () => {
    if (isSubmittingAssessment) return;
    const recordedProgress = isTimedHold
      ? snapshot?.holdSeconds ?? 0
      : snapshot?.repCount ?? 0;

    if (recordedProgress > 0) {
      Alert.alert(
        'Discard Progress?',
        'You have recorded exercise progress that has not been submitted yet. Are you sure you want to exit and discard it?',
        [
          { text: 'Keep Recording', style: 'cancel' },
          {
            text: 'Discard & Exit',
            style: 'destructive',
            onPress: performCloseModal,
          },
        ]
      );
      return;
    }

    performCloseModal();
  };

  const handleFinishAssessment = async () => {
    if (isSubmittingAssessment) return;
    stopCaptureLoop();
    setIsAssessmentActive(false);

    if (!activity || !analyzerRef.current) {
      onClose();
      return;
    }

    const summary = analyzerRef.current.buildSessionSummary(activity.rubric);
    const achieved = isTimedHold
      ? summary.metrics.validHoldSeconds
      : summary.metrics.completedReps;

    if (isTimedHold ? achieved < 1.0 : achieved <= 0) {
      Alert.alert(
        'No Valid Exercise Movement Recorded',
        isTimedHold
          ? `Hold the ${activity.exerciseType.toLowerCase()} with valid form for at least 1 full second before submitting.`
          : `MediaPipe Pose Landmarker recorded 0 completed ${activity.exerciseType} repetitions. Perform at least 1 valid repetition in view of the camera before submitting.`
      );
      return;
    }

    setIsSubmittingAssessment(true);
    try {
      const result = await onCompleteAssessment(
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
      if (result === false) {
        return;
      }
      performCloseModal();
    } catch (err) {
      Alert.alert(
        'Submission Error',
        err instanceof Error
          ? err.message
          : 'Could not submit your assessment. Please retry.'
      );
    } finally {
      setIsSubmittingAssessment(false);
    }
  };

  const handleViewfinderLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      viewfinderSizeRef.current = { width, height };
      setViewfinderSize({ width, height });
    }
  };

  if (!activity) return null;

  const currentCount = isTimedHold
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
  const canRenderCameraStage =
    Boolean(permission?.granted) &&
    !cameraMountError &&
    cameraRecoveryState !== 'camera_unavailable';
  const showLiveWebView = canRenderCameraStage && captureMode === 'live_webview';

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="slide"
      onRequestClose={handleCloseModal}
    >
      <SafeAreaView style={styles.container}>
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
          {/* Single persistent MediaPipe WebView: full-bleed live video + 0ms skeleton canvas in live_webview mode,
              or hidden 1x1 inference worker in automatic native_capture fallback mode (never reloads model) */}
          <View
            style={showLiveWebView ? StyleSheet.absoluteFill : styles.hiddenWorkerContainer}
            pointerEvents="none"
          >
            <WebView
              ref={webViewRef}
              style={styles.liveWebView}
              originWhitelist={['*']}
              androidLayerType="hardware"
              source={{
                html: MEDIAPIPE_POSE_WORKER_HTML,
                baseUrl: 'https://cdn.jsdelivr.net',
              }}
              mediaPlaybackRequiresUserAction={false}
              allowsInlineMediaPlayback={true}
              javaScriptEnabled={true}
              mediaCapturePermissionGrantType="grant"
              domStorageEnabled
              mixedContentMode="never"
              onLoadEnd={() => setIsWebViewReady(true)}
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
                title={
                  permission.canAskAgain === false
                    ? 'Open Device Settings'
                    : 'Grant Camera Permission'
                }
                variant="primary"
                onPress={
                  permission.canAskAgain === false
                    ? () => Linking.openSettings()
                    : requestPermission
                }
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
              {/* Mount native CameraView ONLY in automatic fallback mode to avoid Android camera hardware conflict */}
              {captureMode === 'native_capture' && (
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
              )}

              {/* Fallback SVG Skeleton Overlay (only in native_capture mode; live_webview draws directly on <canvas>) */}
              {captureMode === 'native_capture' &&
                (() => {
                  if (
                    landmarks.length < 29 ||
                    !isAssessmentActive ||
                    isSwitchingCamera ||
                    cameraRecoveryState !== 'ready'
                  ) {
                    return null;
                  }

                  const transform = calculateCenterCropTransform(
                    capturedImageSize,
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
                    {`[${captureMode === 'live_webview' ? 'LIVE' : 'FALLBACK'}] FPS: ${telemetry.effectiveFps.toFixed(1)} (Cam: ${telemetry.cameraFps.toFixed(1)}) | Lat: ${Math.round(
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
                    {isTimedHold ? 'VALID HOLD TIME' : 'VALID REPETITIONS'}
                  </Text>
                  <Text style={styles.statValue}>
                    {isTimedHold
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
              disabled={!permission?.granted || modelStatus === 'loading' || isSubmittingAssessment}
              style={{ flex: 1.3, marginRight: SPACING.sm }}
            />

            <Button
              title="Reset"
              variant="outline"
              onPress={handleResetSession}
              disabled={isSubmittingAssessment}
              style={{ flex: 0.7, marginRight: SPACING.sm }}
            />

            <Button
              title={isSubmittingAssessment ? 'Submitting...' : 'Submit'}
              variant="secondary"
              onPress={handleFinishAssessment}
              loading={isSubmittingAssessment}
              disabled={
                isSubmittingAssessment ||
                (isTimedHold ? currentCount < 1 : currentCount <= 0)
              }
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
  liveWebView: {
    flex: 1,
    backgroundColor: '#0F172A',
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
