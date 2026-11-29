import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { RADIUS, SPACING } from '../../constants/theme';
import { Button } from '../common/Button';
import {
  FacialVerificationEngine,
  FaceAlignment,
  FACIAL_VERIFICATION_CONSTANTS,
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

export const FacialEnrollmentModal: React.FC<FacialEnrollmentModalProps> = ({
  visible,
  userId,
  userName = 'Student',
  onClose,
  onEnrollmentSuccess,
}) => {
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isWorkerReady, setIsWorkerReady] = useState(false);
  const [alignment, setAlignment] = useState<FaceAlignment>({
    yaw: 0,
    pitch: 0,
    roll: 0,
    isAligned: false,
    guidanceMessage: 'Position your face inside the green oval',
  });
  const [capturedSamples, setCapturedSamples] = useState<number[][]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const cameraRef = useRef<CameraView | null>(null);
  const webViewRef = useRef<WebView<{}> | null>(null);
  const frameLoopRef = useRef<boolean>(false);
  const isCapturingRef = useRef<boolean>(false);
  const capturedSamplesRef = useRef<number[][]>([]);
  const isMountedRef = useRef<boolean>(true);
  const completionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetEnrollment = useCallback(() => {
    if (completionTimerRef.current) {
      clearTimeout(completionTimerRef.current);
      completionTimerRef.current = null;
    }
    capturedSamplesRef.current = [];
    setCapturedSamples([]);
    setIsSaving(false);
    setIsComplete(false);
    setErrorMessage(null);
    setAlignment({
      yaw: 0,
      pitch: 0,
      roll: 0,
      isAligned: false,
      guidanceMessage: 'Position your face inside the green oval',
    });
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    if (visible) {
      resetEnrollment();
      frameLoopRef.current = true;
    } else {
      frameLoopRef.current = false;
      isCapturingRef.current = false;
      setIsCameraReady(false);
      setIsWorkerReady(false);
      if (completionTimerRef.current) {
        clearTimeout(completionTimerRef.current);
        completionTimerRef.current = null;
      }
    }
    return () => {
      isMountedRef.current = false;
      frameLoopRef.current = false;
      isCapturingRef.current = false;
      if (completionTimerRef.current) {
        clearTimeout(completionTimerRef.current);
        completionTimerRef.current = null;
      }
    };
  }, [visible, resetEnrollment]);

  // Frame Capture Loop
  const captureFrame = useCallback(async () => {
    if (
      !frameLoopRef.current ||
      isCapturingRef.current ||
      !isCameraReady ||
      !isWorkerReady ||
      !cameraRef.current ||
      isSaving ||
      isComplete
    ) {
      return;
    }

    try {
      isCapturingRef.current = true;
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.35,
        base64: true,
        skipProcessing: true,
        shutterSound: false,
      });

      if (photo && photo.base64 && webViewRef.current && frameLoopRef.current) {
        const frameDataUri = JSON.stringify(`data:image/jpeg;base64,${photo.base64}`);
        const js = `window.processBase64Frame && window.processBase64Frame(${frameDataUri}, ${Date.now()}, ${capturedSamplesRef.current.length + 1}); true;`;
        webViewRef.current.injectJavaScript(js);
      }
    } catch {
      // transient capture failure
    } finally {
      isCapturingRef.current = false;
    }
  }, [isCameraReady, isWorkerReady, isSaving, isComplete]);

  // Handle messages from the hidden Facial Biometric WebView worker
  const handleWorkerMessage = useCallback(
    async (event: WebViewMessageEvent) => {
      try {
        const data = JSON.parse(event.nativeEvent.data);

        if (data.type === 'MODEL_READY') {
          setIsWorkerReady(true);
        } else if (data.type === 'NO_FACE') {
          setAlignment({
            yaw: 0,
            pitch: 0,
            roll: 0,
            isAligned: false,
            guidanceMessage: 'Looking for face... Center your face in the oval.',
          });
        } else if (data.type === 'FACE_ERROR') {
          setAlignment({
            yaw: 0,
            pitch: 0,
            roll: 0,
            isAligned: false,
            guidanceMessage: data.message || 'Please look directly at the camera.',
          });
        } else if (data.type === 'FACE_EMBEDDING') {
          const faceAlign: FaceAlignment = data.alignment || {
            yaw: 0,
            pitch: 0,
            roll: 0,
            isAligned: true,
            guidanceMessage: 'Face aligned. Hold still.',
          };
          setAlignment(faceAlign);

          if (faceAlign.isAligned && data.embedding && Array.isArray(data.embedding)) {
            const currentSamples = [...capturedSamplesRef.current, data.embedding];
            capturedSamplesRef.current = currentSamples;
            setCapturedSamples(currentSamples);

            if (
              currentSamples.length >=
              FACIAL_VERIFICATION_CONSTANTS.REQUIRED_ENROLLMENT_SAMPLES
            ) {
              // Target sample count reached: compute normalized mean embedding
              frameLoopRef.current = false;
              setIsSaving(true);

              const enrollment =
                FacialVerificationEngine.computeEnrollmentEmbedding(currentSamples);

              if (!enrollment.success || !enrollment.normalizedMeanEmbedding) {
                setErrorMessage(
                  enrollment.error ||
                    'Biometric samples were inconsistent. Please hold still and try again.'
                );
                capturedSamplesRef.current = [];
                setCapturedSamples([]);
                setIsSaving(false);
                frameLoopRef.current = true;
                return;
              }

              const meanEmbedding = enrollment.normalizedMeanEmbedding;

              // Save locally (offline-first)
              await FacialVerificationEngine.saveEnrolledEmbeddingLocally(
                userId,
                meanEmbedding
              );

              // Save to Supabase profile
              try {
                await AuthService.updateFaceBiometrics(userId, meanEmbedding);
              } catch (cloudErr) {
                console.warn(
                  'Cloud face embedding sync postponed; local biometric cached.',
                  cloudErr
                );
              }

              if (!isMountedRef.current) return;

              setIsComplete(true);
              setIsSaving(false);

              if (completionTimerRef.current) {
                clearTimeout(completionTimerRef.current);
              }
              completionTimerRef.current = setTimeout(() => {
                completionTimerRef.current = null;
                if (!isMountedRef.current) return;
                onEnrollmentSuccess(meanEmbedding);
                onClose();
              }, 1200);
            }
          }
        }
      } catch {
        // message parse error
      }
    },
    [userId, onEnrollmentSuccess, onClose]
  );

  // Periodic capture cadence (every 350ms)
  useEffect(() => {
    if (!visible || !isCameraReady || !isWorkerReady || isComplete || isSaving) {
      return;
    }
    const interval = setInterval(() => {
      captureFrame();
    }, 350);
    return () => clearInterval(interval);
  }, [visible, isCameraReady, isWorkerReady, isComplete, isSaving, captureFrame]);

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        {/* Top Header */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
              Facial Biometric Enrollment
            </Text>
            <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
              1:1 Identity Baseline • {userName}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
          >
            <Feather name="x" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Permission Gate */}
        {!permission?.granted ? (
          <View style={styles.permissionBox}>
            <Feather name="camera" size={48} color={colors.primary} />
            <Text
              style={[styles.permissionTitle, { color: colors.textPrimary }]}
            >
              Camera Permission Required
            </Text>
            <Text
              style={[
                styles.permissionText,
                { color: colors.textSecondary },
              ]}
            >
              PEMotion requires camera access to capture your facial biometric
              features for verified institutional physical education submissions.
            </Text>
            <Button
              title="Grant Camera Access"
              onPress={requestPermission}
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
                { borderColor: colors.border, backgroundColor: colors.surface },
              ]}
            >
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing="front"
                onCameraReady={() => setIsCameraReady(true)}
              />

              {/* Oval Face Guide Overlay */}
              <View style={styles.overlayContainer} pointerEvents="none">
                <View
                  style={[
                    styles.ovalTarget,
                    {
                      borderColor: alignment.isAligned
                        ? colors.primary
                        : colors.warning,
                      shadowColor: alignment.isAligned
                        ? colors.primary
                        : colors.warning,
                    },
                  ]}
                />
              </View>

              {/* Status Banner */}
              <View
                style={[
                  styles.statusBanner,
                  {
                    backgroundColor: alignment.isAligned
                      ? colors.primarySoft
                      : colors.surfaceSecondary,
                    borderColor: alignment.isAligned
                      ? colors.primaryBorder
                      : colors.border,
                  },
                ]}
              >
                <Feather
                  name={alignment.isAligned ? 'check-circle' : 'info'}
                  size={15}
                  color={alignment.isAligned ? colors.primary : colors.warning}
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    styles.statusText,
                    {
                      color: alignment.isAligned
                        ? colors.primary
                        : colors.textSecondary,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {alignment.guidanceMessage || 'Align face inside oval'}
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

            {/* Progress & Baseline Status */}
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
                    { color: colors.textSecondary },
                  ]}
                >
                  Biometric Baseline Samples
                </Text>
                <Text
                  style={[styles.progressCount, { color: colors.primary }]}
                >
                  {capturedSamples.length} /{' '}
                  {FACIAL_VERIFICATION_CONSTANTS.REQUIRED_ENROLLMENT_SAMPLES}
                </Text>
              </View>

              {/* Progress Bar Segments */}
              <View style={styles.progressBarTrack}>
                {[1, 2, 3].map((step) => {
                  const isFilled = capturedSamples.length >= step;
                  return (
                    <View
                      key={step}
                      style={[
                        styles.progressBarSegment,
                        {
                          backgroundColor: isFilled
                            ? colors.primary
                            : colors.borderLight,
                        },
                      ]}
                    />
                  );
                })}
              </View>

              <Text
                style={[
                  styles.instructionsText,
                  { color: colors.textMuted },
                ]}
              >
                {isComplete
                  ? '✓ Biometrics enrolled successfully! Redirecting...'
                  : isSaving
                  ? 'Calculating normalized feature vector...'
                  : 'Hold still while 3 consistent facial embeddings are captured.'}
              </Text>
            </View>

            {/* Reset / Retry Button */}
            <Button
              title="Reset Enrollment"
              variant="outline"
              onPress={resetEnrollment}
              style={{ marginTop: SPACING.md }}
              disabled={isSaving || isComplete}
            />
          </View>
        )}

        {/* Hidden WebView running the Facial Biometric Worker */}
        <View style={styles.hiddenWorker}>
          <WebView
            ref={webViewRef}
            source={{
              html: FACIAL_BIOMETRIC_WORKER_HTML,
              baseUrl: 'https://cdn.jsdelivr.net',
            }}
            onMessage={handleWorkerMessage}
            javaScriptEnabled
            domStorageEnabled
            originWhitelist={[
              'https://cdn.jsdelivr.net*',
              'https://storage.googleapis.com*',
              'about:blank',
            ]}
            mixedContentMode="never"
            onShouldStartLoadWithRequest={(request) =>
              request.url.startsWith('https://cdn.jsdelivr.net') ||
              request.url.startsWith('https://storage.googleapis.com') ||
              request.url === 'about:blank' ||
              request.url.startsWith('data:')
            }
          />
        </View>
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
    paddingBottom: SPACING.lg,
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
  overlayContainer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ovalTarget: {
    width: 220,
    height: 290,
    borderRadius: 110,
    borderWidth: 3,
    backgroundColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 10,
    elevation: 4,
  },
  statusBanner: {
    position: 'absolute',
    top: 16,
    left: 16,
    right: 16,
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
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    marginTop: SPACING.md,
  },
  errorText: {
    fontSize: 12,
    flex: 1,
  },
  progressCard: {
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    marginTop: SPACING.md,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  progressLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  progressCount: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressBarTrack: {
    flexDirection: 'row',
    height: 6,
    gap: 6,
    marginBottom: SPACING.sm,
  },
  progressBarSegment: {
    flex: 1,
    borderRadius: 3,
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
