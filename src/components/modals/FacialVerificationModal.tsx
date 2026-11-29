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
import { Activity } from '../../types';
import {
  FacialVerificationEngine,
  FaceAlignment,
  VerificationResult,
  FACIAL_VERIFICATION_CONSTANTS,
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
}

type VerificationStage =
  | 'searching'
  | 'aligning'
  | 'verifying'
  | 'matched'
  | 'mismatch'
  | 'exhausted';

export const FacialVerificationModal: React.FC<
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
}) => {
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isWorkerReady, setIsWorkerReady] = useState(false);

  const [stage, setStage] = useState<VerificationStage>('searching');
  const [feedbackMessage, setFeedbackMessage] = useState<string>(
    'Position your face inside the green oval'
  );
  const [attemptsRemaining, setAttemptsRemaining] = useState<number>(3);
  const [matchConfidence, setMatchConfidence] = useState<number>(0);
  const [activeEnrolledEmbedding, setActiveEnrolledEmbedding] = useState<
    number[] | null
  >(enrolledEmbedding || null);

  // Anti-spoofing liveness tracking
  const [blinkDetected, setBlinkDetected] = useState<boolean>(false);
  const livenessFramesRef = useRef<number>(0);

  const cameraRef = useRef<CameraView | null>(null);
  const webViewRef = useRef<WebView<{}> | null>(null);
  const frameLoopRef = useRef<boolean>(false);
  const isCapturingRef = useRef<boolean>(false);
  const attemptsRemainingRef = useRef<number>(3);
  const verificationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load local embedding if not passed in props
  useEffect(() => {
    let isMounted = true;
    if (visible && userId) {
      if (enrolledEmbedding && enrolledEmbedding.length > 0) {
        setActiveEnrolledEmbedding(enrolledEmbedding);
      } else {
        FacialVerificationEngine.getLocalEnrolledEmbedding(userId).then(
          (local) => {
            if (isMounted && local) {
              setActiveEnrolledEmbedding(local);
            }
          }
        );
      }
    }
    return () => {
      isMounted = false;
    };
  }, [visible, userId, enrolledEmbedding]);

  const resetVerification = useCallback(() => {
    if (verificationTimerRef.current) {
      clearTimeout(verificationTimerRef.current);
      verificationTimerRef.current = null;
    }
    attemptsRemainingRef.current = 3;
    setStage('searching');
    setFeedbackMessage('Position your face inside the green oval');
    setAttemptsRemaining(3);
    setMatchConfidence(0);
    setBlinkDetected(false);
    livenessFramesRef.current = 0;
  }, []);

  useEffect(() => {
    if (visible) {
      resetVerification();
      frameLoopRef.current = true;
    } else {
      frameLoopRef.current = false;
      isCapturingRef.current = false;
      setIsCameraReady(false);
      setIsWorkerReady(false);
      if (verificationTimerRef.current) {
        clearTimeout(verificationTimerRef.current);
        verificationTimerRef.current = null;
      }
    }
    return () => {
      frameLoopRef.current = false;
      isCapturingRef.current = false;
      if (verificationTimerRef.current) {
        clearTimeout(verificationTimerRef.current);
        verificationTimerRef.current = null;
      }
    };
  }, [visible, resetVerification]);

  // Frame Capture Loop
  const captureFrame = useCallback(async () => {
    if (
      !frameLoopRef.current ||
      isCapturingRef.current ||
      !isCameraReady ||
      !isWorkerReady ||
      !cameraRef.current ||
      stage === 'matched' ||
      stage === 'exhausted'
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
        const js = `window.processBase64Frame && window.processBase64Frame(${frameDataUri}, ${Date.now()}, 1); true;`;
        webViewRef.current.injectJavaScript(js);
      }
    } catch {
      // transient capture failure
    } finally {
      isCapturingRef.current = false;
    }
  }, [isCameraReady, isWorkerReady, stage]);

  // Handle messages from the hidden Facial Biometric WebView worker
  const handleWorkerMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const data = JSON.parse(event.nativeEvent.data);

        if (data.type === 'MODEL_READY') {
          setIsWorkerReady(true);
        } else if (data.type === 'NO_FACE') {
          if (stage !== 'matched' && stage !== 'exhausted') {
            setStage('searching');
            setFeedbackMessage('Looking for face... Center your face in the oval.');
          }
        } else if (data.type === 'FACE_ERROR') {
          if (stage !== 'matched' && stage !== 'exhausted') {
            setFeedbackMessage(data.message || 'Please look directly at the camera.');
          }
        } else if (data.type === 'FACE_EMBEDDING') {
          const alignment: FaceAlignment = data.alignment || {
            yaw: 0,
            pitch: 0,
            roll: 0,
            isAligned: true,
          };

          // Liveness / anti-spoofing tracking
          if (data.liveness?.isBlinking) {
            setBlinkDetected(true);
          }
          livenessFramesRef.current += 1;

          if (!alignment.isAligned) {
            setStage('aligning');
            setFeedbackMessage(
              alignment.guidanceMessage || 'Align your face inside the oval'
            );
            return;
          }

          if (!activeEnrolledEmbedding || activeEnrolledEmbedding.length === 0) {
            setFeedbackMessage(
              'No enrolled baseline found. Please enroll your face first.'
            );
            return;
          }

          setStage('verifying');
          setFeedbackMessage('Verifying identity against enrolled baseline...');

          // Compute 1:1 biometric comparison
          const result: VerificationResult =
            FacialVerificationEngine.verifyEmbedding(
              activeEnrolledEmbedding,
              data.embedding
            );

          setMatchConfidence(result.confidencePercent);

          if (result.isMatch) {
            // Success! Transition to assessment
            frameLoopRef.current = false;
            setStage('matched');
            setFeedbackMessage(
              `✓ Identity verified! (${result.confidencePercent}% confidence)`
            );

            verificationTimerRef.current = setTimeout(() => {
              verificationTimerRef.current = null;
              onVerificationSuccess(result.confidencePercent);
              onClose();
            }, 900);
          } else {
            // Mismatch frame (compute outside React state updater to stay pure in React 19)
            const nextAttempts = Math.max(0, attemptsRemainingRef.current - 1);
            attemptsRemainingRef.current = nextAttempts;
            setAttemptsRemaining(nextAttempts);

            if (nextAttempts <= 0) {
              frameLoopRef.current = false;
              setStage('exhausted');
              setFeedbackMessage(
                'Facial verification was unsuccessful after 3 attempts.'
              );
            } else {
              setStage('mismatch');
              setFeedbackMessage(
                `Face mismatch (${result.confidencePercent}% match). ${nextAttempts} attempt(s) remaining.`
              );
            }
          }
        }
      } catch {
        // parse error
      }
    },
    [stage, activeEnrolledEmbedding, onVerificationSuccess, onClose]
  );

  // Periodic capture cadence (every 350ms)
  useEffect(() => {
    if (
      !visible ||
      !isCameraReady ||
      !isWorkerReady ||
      stage === 'matched' ||
      stage === 'exhausted'
    ) {
      return;
    }
    const interval = setInterval(() => {
      captureFrame();
    }, 350);
    return () => clearInterval(interval);
  }, [visible, isCameraReady, isWorkerReady, stage, captureFrame]);

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
              Pre-Assessment Identity Gate
            </Text>
            <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
              {activity?.exerciseType || 'Exercise'} • Chapter 3 Flowchart Verification
            </Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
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
              Please grant camera access to verify your student identity before
              starting your physical education exercise assessment.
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

              {/* Glowing Oval Target Frame */}
              <View style={styles.overlayContainer} pointerEvents="none">
                <View
                  style={[
                    styles.ovalTarget,
                    {
                      borderColor:
                        stage === 'matched'
                          ? colors.primary
                          : stage === 'mismatch' || stage === 'exhausted'
                          ? colors.error
                          : colors.primary,
                      shadowColor:
                        stage === 'matched' ? colors.primary : colors.border,
                    },
                  ]}
                />
              </View>

              {/* Live Status Pill */}
              <View
                style={[
                  styles.statusBanner,
                  {
                    backgroundColor:
                      stage === 'matched'
                        ? colors.primarySoft
                        : stage === 'exhausted' || stage === 'mismatch'
                        ? colors.errorLight
                        : colors.surfaceSecondary,
                    borderColor:
                      stage === 'matched'
                        ? colors.primaryBorder
                        : stage === 'exhausted' || stage === 'mismatch'
                        ? colors.errorBorder
                        : colors.border,
                  },
                ]}
              >
                <Feather
                  name={
                    stage === 'matched'
                      ? 'check-circle'
                      : stage === 'exhausted' || stage === 'mismatch'
                      ? 'alert-triangle'
                      : 'shield'
                  }
                  size={15}
                  color={
                    stage === 'matched'
                      ? colors.primary
                      : stage === 'exhausted' || stage === 'mismatch'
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
                        stage === 'matched'
                          ? colors.primary
                          : stage === 'exhausted' || stage === 'mismatch'
                          ? colors.error
                          : colors.textPrimary,
                    },
                  ]}
                  numberOfLines={2}
                >
                  {feedbackMessage}
                </Text>
              </View>
            </View>

            {/* Bottom Decision / Information Card */}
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
                    1:1 Cosine Similarity Verification (Threshold: 78%)
                  </Text>
                </View>
                {stage === 'verifying' ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : matchConfidence > 0 ? (
                  <View
                    style={[
                      styles.confidenceChip,
                      {
                        backgroundColor:
                          stage === 'matched'
                            ? colors.primarySoft
                            : colors.warningLight,
                        borderColor:
                          stage === 'matched'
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
                            stage === 'matched'
                              ? colors.primary
                              : colors.warning,
                        },
                      ]}
                    >
                      {matchConfidence}% Match
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* Liveness anti-spoofing indicator */}
              <View style={styles.livenessRow}>
                <Feather
                  name={blinkDetected ? 'eye' : 'eye-off'}
                  size={13}
                  color={blinkDetected ? colors.primary : colors.textMuted}
                  style={{ marginRight: 5 }}
                />
                <Text
                  style={[
                    styles.livenessText,
                    {
                      color: blinkDetected
                        ? colors.primary
                        : colors.textSecondary,
                    },
                  ]}
                >
                  {blinkDetected
                    ? 'Anti-Spoofing: Natural Liveness Confirmed'
                    : 'Anti-Spoofing: Ensure eyes are visible and blink naturally'}
                </Text>
              </View>

              {/* Actions on Exhausted Attempts */}
              {stage === 'exhausted' ? (
                <View style={styles.exhaustedActionContainer}>
                  <Text
                    style={[
                      styles.exhaustedNotice,
                      { color: colors.textSecondary },
                    ]}
                  >
                    If lighting conditions or camera issues prevent automatic
                    matching, you may request teacher review to proceed with your
                    exercise assessment.
                  </Text>
                  <Button
                    title="Request Teacher Review / Flag Identity"
                    variant="primary"
                    onPress={() => {
                      onBypassVerification();
                      onClose();
                    }}
                    style={{ marginBottom: SPACING.sm }}
                  />
                  <Button
                    title="Retry Verification"
                    variant="outline"
                    onPress={resetVerification}
                  />
                </View>
              ) : null}
            </View>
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
    marginTop: SPACING.md,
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
  livenessRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: SPACING.sm,
    paddingTop: SPACING.xs,
  },
  livenessText: {
    fontSize: 11,
  },
  exhaustedActionContainer: {
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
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
