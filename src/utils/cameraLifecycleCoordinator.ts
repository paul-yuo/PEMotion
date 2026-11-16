/**
 * PEMotion Camera Lifecycle & Capture Synchronization Coordinator
 *
 * Provides a formal state machine and concurrency coordinator for Expo Camera frame captures:
 *  1. Assigns immutable per-capture generation tokens.
 *  2. Prevents late-resolving native promises from corrupting frame sequence or injecting stale data.
 *  3. Implements bounded recovery with a circuit breaker (max consecutive timeouts).
 *  4. Synchronizes camera facing toggles, preventing capture collisions during native CameraX re-binding.
 *  5. Guarantees that stale timers or unmounts do not leave dangling mutexes or frozen overlays.
 */

export type CameraCaptureState =
  | 'idle'
  | 'capturing'
  | 'capture_timeout'
  | 'recovering'
  | 'camera_unavailable'
  | 'ready';

export interface CameraCoordinatorConfig {
  maxConsecutiveTimeouts?: number;
  preCaptureTimeoutMs?: number;
}

export class CameraLifecycleCoordinator {
  private state: CameraCaptureState = 'idle';
  private cameraLifecycleGen: number = 1;
  private captureSequence: number = 0;
  private activeCaptureId: number = 0;
  private activeCaptureGen: number = 0;
  private isNativeCapturePending: boolean = false;
  private isSwitchingCamera: boolean = false;
  private consecutiveTimeouts: number = 0;
  private readonly maxConsecutiveTimeouts: number;

  // Track invalidated capture IDs that timed out
  private timedOutCaptureIds: Set<number> = new Set();

  constructor(config?: CameraCoordinatorConfig) {
    this.maxConsecutiveTimeouts = config?.maxConsecutiveTimeouts ?? 3;
  }

  public getState(): CameraCaptureState {
    return this.state;
  }

  public getLifecycleGen(): number {
    return this.cameraLifecycleGen;
  }

  public getActiveCaptureId(): number {
    return this.activeCaptureId;
  }

  public getConsecutiveTimeouts(): number {
    return this.consecutiveTimeouts;
  }

  public isSwitching(): boolean {
    return this.isSwitchingCamera;
  }

  public isCapturePending(): boolean {
    return this.isNativeCapturePending;
  }

  /**
   * Evaluates whether a new native capture can safely begin.
   */
  public canStartCapture(): boolean {
    if (this.state === 'camera_unavailable' || this.state === 'recovering') {
      return false;
    }
    if (this.isSwitchingCamera) {
      return false;
    }
    if (this.isNativeCapturePending) {
      return false;
    }
    return true;
  }

  /**
   * Initiates a new native capture. Assigns an immutable, monotonically increasing capture ID.
   */
  public beginCapture(): { captureId: number; lifecycleGen: number } | null {
    if (!this.canStartCapture()) {
      return null;
    }
    this.captureSequence += 1;
    this.activeCaptureId = this.captureSequence;
    this.activeCaptureGen = this.cameraLifecycleGen;
    this.isNativeCapturePending = true;
    this.state = 'capturing';

    return {
      captureId: this.activeCaptureId,
      lifecycleGen: this.activeCaptureGen,
    };
  }

  /**
   * Validates whether a resolving native capture is still valid and current.
   * Returns false if the capture timed out, the camera was switched/torn down,
   * or a newer capture was already started.
   */
  public validateCaptureCompletion(captureId: number, lifecycleGen: number): boolean {
    // Rejection 1: Lifecycle generation mismatch (camera was toggled, unmounted, or remounted)
    if (lifecycleGen !== this.cameraLifecycleGen) {
      return false;
    }
    // Rejection 2: Stale capture token (not the active capture)
    if (captureId !== this.activeCaptureId) {
      return false;
    }
    // Rejection 3: Timed out capture (watchdog already invalidated this token)
    if (this.timedOutCaptureIds.has(captureId)) {
      return false;
    }
    // Rejection 4: System is not in capturing state
    if (this.state !== 'capturing') {
      return false;
    }
    return true;
  }

  /**
   * Called when a native capture resolves successfully and passes validation.
   */
  public onCaptureSuccess(captureId: number, lifecycleGen: number): boolean {
    if (!this.validateCaptureCompletion(captureId, lifecycleGen)) {
      return false;
    }
    this.isNativeCapturePending = false;
    this.consecutiveTimeouts = 0;
    this.state = 'ready';
    return true;
  }

  /**
   * Called when the pre-capture watchdog timer expires before takePictureAsync resolves.
   * Returns whether the circuit breaker tripped (requiring user recovery).
   */
  public onCaptureTimeout(
    captureId: number,
    lifecycleGen: number
  ): { shouldCircuitBreak: boolean; consecutiveTimeouts: number } {
    if (lifecycleGen !== this.cameraLifecycleGen || captureId !== this.activeCaptureId) {
      return {
        shouldCircuitBreak: this.state === 'camera_unavailable',
        consecutiveTimeouts: this.consecutiveTimeouts,
      };
    }

    this.timedOutCaptureIds.add(captureId);
    this.consecutiveTimeouts += 1;
    this.state = 'capture_timeout';

    // The native promise is still unresolved on the camera hardware.
    // We do NOT immediately restart capture on the same hardware instance.
    if (this.consecutiveTimeouts >= this.maxConsecutiveTimeouts) {
      this.state = 'camera_unavailable';
      this.isNativeCapturePending = false;
      return { shouldCircuitBreak: true, consecutiveTimeouts: this.consecutiveTimeouts };
    }

    return { shouldCircuitBreak: false, consecutiveTimeouts: this.consecutiveTimeouts };
  }

  /**
   * Called when takePictureAsync throws a native error.
   */
  public onCaptureError(captureId: number, lifecycleGen: number): void {
    if (lifecycleGen === this.cameraLifecycleGen && captureId === this.activeCaptureId) {
      this.isNativeCapturePending = false;
      this.consecutiveTimeouts += 1;
      if (this.consecutiveTimeouts >= this.maxConsecutiveTimeouts) {
        this.state = 'camera_unavailable';
      } else {
        this.state = 'ready';
      }
    }
  }

  /**
   * Requests a camera facing toggle (front <-> back).
   * Implements rapid-toggle protection and invalidates any in-flight captures.
   */
  public requestCameraToggle(): { canToggle: boolean; newLifecycleGen: number } {
    if (this.isSwitchingCamera) {
      // Rapid toggle protection: reject subsequent taps until CameraX re-binding completes
      return { canToggle: false, newLifecycleGen: this.cameraLifecycleGen };
    }

    this.isSwitchingCamera = true;
    this.state = 'recovering';
    this.cameraLifecycleGen += 1;
    this.activeCaptureId = 0;
    this.isNativeCapturePending = false;
    this.timedOutCaptureIds.clear();

    return { canToggle: true, newLifecycleGen: this.cameraLifecycleGen };
  }

  /**
   * Called when the native camera reports ready (e.g., onCameraReady callback).
   */
  public onCameraReady(lifecycleGen: number): boolean {
    if (lifecycleGen !== this.cameraLifecycleGen) {
      return false;
    }
    this.isSwitchingCamera = false;
    this.isNativeCapturePending = false;
    // Note: consecutiveTimeouts is reset ONLY on successful capture (onCaptureSuccess)
    // or manual recovery (triggerManualRecovery) to prevent infinite recovery loops.
    this.state = 'ready';
    return true;
  }

  /**
   * Automatic watchdog recovery action when a single capture times out below the circuit breaker threshold.
   * Increments cameraLifecycleGen to remount CameraView while preserving consecutiveTimeouts.
   */
  public beginAutomaticRecovery(): number {
    this.cameraLifecycleGen += 1;
    this.activeCaptureId = 0;
    this.isNativeCapturePending = false;
    this.isSwitchingCamera = false;
    this.timedOutCaptureIds.clear();
    this.state = 'recovering';
    return this.cameraLifecycleGen;
  }

  /**
   * Manual user recovery action when the circuit breaker trips.
   * Tears down old lifecycle, resets consecutiveTimeouts, and increments generation.
   */
  public triggerManualRecovery(): number {
    this.cameraLifecycleGen += 1;
    this.activeCaptureId = 0;
    this.isNativeCapturePending = false;
    this.isSwitchingCamera = false;
    this.consecutiveTimeouts = 0;
    this.timedOutCaptureIds.clear();
    this.state = 'recovering';
    return this.cameraLifecycleGen;
  }

  /**
   * Pauses capture activity without incrementing cameraLifecycleGen or invalidating a mounted CameraView.
   * Preserves 'recovering' and 'camera_unavailable' states during camera switches or watchdog recovery.
   */
  public pauseCaptureLoop(): void {
    this.activeCaptureId = 0;
    this.isNativeCapturePending = false;
    this.timedOutCaptureIds.clear();
    if (this.state === 'capturing' || this.state === 'capture_timeout') {
      this.state = 'ready';
    }
  }

  /**
   * Completely stops all coordinator activity (on modal close, unmount, or backgrounding).
   */
  public stop(): void {
    this.state = 'idle';
    this.cameraLifecycleGen += 1;
    this.activeCaptureId = 0;
    this.isNativeCapturePending = false;
    this.isSwitchingCamera = false;
    this.timedOutCaptureIds.clear();
  }
}
