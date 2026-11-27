/**
 * PEMotion Coordinate Transformation Utilities
 *
 * Implements dynamic aspect-fill / center-crop transformation matching native Expo Camera
 * SurfaceView/TextureView rendering on Android.
 *
 * Maps MediaPipe normalized 2D landmark coordinates [0..1] x [0..1] onto viewfinder pixel space.
 */

export interface ViewDimensions {
  width: number;
  height: number;
}

export interface TransformResult {
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
  sourceAspect: number;
  viewAspect: number;
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Computes aspect-fill / center-crop transform parameters matching native CameraView preview.
 *
 * In portrait mode, CameraView scales the camera buffer to completely fill the viewfinder container
 * without black bars (aspect-fill), symmetrically cropping whichever dimension exceeds the container.
 *
 * @param source Actual captured image dimensions (from takePictureAsync or camera buffer)
 * @param destination Viewfinder container dimensions
 * @returns Scale factors, offsets, and aspect ratios in container coordinate space
 */
export function calculateCenterCropTransform(
  source: ViewDimensions,
  destination: ViewDimensions
): TransformResult {
  const srcW = Math.max(1, source.width);
  const srcH = Math.max(1, source.height);
  const dstW = Math.max(1, destination.width);
  const dstH = Math.max(1, destination.height);

  const sourceAspect = srcW / srcH;
  const viewAspect = dstW / dstH;

  let scaleX = dstW;
  let scaleY = dstH;
  let offsetX = 0;
  let offsetY = 0;

  if (viewAspect > sourceAspect) {
    // Viewfinder is wider than source: fit width, crop top/bottom
    scaleX = dstW;
    scaleY = dstW / sourceAspect;
    offsetY = (dstH - scaleY) / 2;
  } else {
    // Viewfinder is taller than source: fit height, crop left/right
    scaleY = dstH;
    scaleX = dstH * sourceAspect;
    offsetX = (dstW - scaleX) / 2;
  }

  return {
    scaleX,
    scaleY,
    offsetX,
    offsetY,
    sourceAspect,
    viewAspect,
  };
}

/**
 * Maps a normalized landmark [0..1] to viewfinder pixel coordinates with center-crop and optional mirroring.
 *
 * @param landmark Normalized point (x: 0..1, y: 0..1)
 * @param transform Transform parameters computed by calculateCenterCropTransform
 * @param isFrontCamera True if front camera (mirrors X coordinate to match Android front camera preview)
 */
export function mapLandmarkToViewfinder(
  landmark: Point2D,
  transform: TransformResult,
  isFrontCamera: boolean
): Point2D {
  // Front camera on Android CameraView mirrors preview; mirror X coordinate
  const normX = isFrontCamera ? 1 - landmark.x : landmark.x;
  return {
    x: transform.offsetX + normX * transform.scaleX,
    y: transform.offsetY + landmark.y * transform.scaleY,
  };
}

export type RotationDeg = 0 | 90 | -90 | 180 | 270;

/**
 * Applies the exact inverse of a clockwise canvas rotation (`drawOrientedFrame`) to a normalized
 * landmark so coordinates detected on a gravity-upright oriented frame map back pixel-for-pixel
 * onto the unrotated display/viewfinder frame.
 *
 *  - `0°`:   `(x, y) -> (x, y)`
 *  - `+90°`  (CW canvas: `x_c = 1 - v, y_c = u`):   inverse `(u, v) = (y_c, 1 - x_c)`
 *  - `-90°` / `270°` (CCW canvas: `x_c = v, y_c = 1 - u`): inverse `(u, v) = (1 - y_c, x_c)`
 *  - `180°`  (canvas: `x_c = 1 - u, y_c = 1 - v`):  inverse `(u, v) = (1 - x_c, 1 - y_c)`
 */
export function inverseRotateLandmark<T extends Point2D>(
  lm: T,
  rotationDeg: number
): T {
  const normalizedRot = ((rotationDeg % 360) + 360) % 360;
  let x = lm.x;
  let y = lm.y;

  if (normalizedRot === 90) {
    x = lm.y;
    y = 1 - lm.x;
  } else if (normalizedRot === 270) {
    x = 1 - lm.y;
    y = lm.x;
  } else if (normalizedRot === 180) {
    x = 1 - lm.x;
    y = 1 - lm.y;
  }

  return {
    ...lm,
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
  };
}

/**
 * Inverse-rotates an entire landmark array from gravity-upright analysis space back into
 * unrotated viewfinder display space.
 */
export function inverseRotateLandmarks<T extends Point2D>(
  landmarks: T[],
  rotationDeg: number
): T[] {
  if (!landmarks || landmarks.length === 0) return [];
  const normalizedRot = ((rotationDeg % 360) + 360) % 360;
  if (normalizedRot === 0) {
    return landmarks.map((lm) => ({
      ...lm,
      x: Number(lm.x.toFixed(4)),
      y: Number(lm.y.toFixed(4)),
    }));
  }
  return landmarks.map((lm) => inverseRotateLandmark(lm, normalizedRot));
}

/**
 * Resolves the compensation rotation required to map an Android EXIF-rotated landscape JPEG
 * (`srcWidth > srcHeight`) back into a portrait-locked `CameraView` preview (`viewH > viewW`).
 *
 * On standard Android landscape-left holds (phone rotated 90° CCW, floor on left edge of portrait
 * screen), mapping upright landscape `(u, v)` back to portrait `(x_p, y_p)` is `(1 - v, u)` (`-90°`).
 * When explicit device tilt reports `+90°` (landscape-right, floor on right edge), maps to `(v, 1 - u)`.
 */
export function resolveLandscapeExifToPortraitRotation(
  _facing: 'front' | 'back',
  deviceTiltDeg?: number | null
): -90 | 90 {
  if (deviceTiltDeg === 90) {
    return 90;
  }
  return -90;
}

export interface LandscapeExifPortraitMapping<T extends Point2D> {
  renderLandmarks: T[];
  effectiveWidth: number;
  effectiveHeight: number;
  appliedExifCompensationDeg: number;
}

/**
 * Detects when `takePictureAsync` returned an EXIF-rotated landscape JPEG (`srcW > srcH`)
 * on a portrait-locked viewfinder (`viewfinder.height > viewfinder.width`) and un-rotates
 * the coordinates back into portrait `CameraView` sensor orientation while returning portrait
 * effective dimensions (`min(srcW, srcH) x max(srcW, srcH)`).
 */
export function mapLandscapeExifLandmarksToPortraitViewfinder<T extends Point2D>(
  landmarks: T[],
  srcWidth: number,
  srcHeight: number,
  viewfinder: ViewDimensions,
  facing: 'front' | 'back',
  deviceTiltDeg?: number | null
): LandscapeExifPortraitMapping<T> {
  const isPortraitViewfinder = viewfinder.height > viewfinder.width;
  if (isPortraitViewfinder && srcWidth > srcHeight) {
    const compensationDeg = resolveLandscapeExifToPortraitRotation(
      facing,
      deviceTiltDeg
    );
    return {
      renderLandmarks: inverseRotateLandmarks(landmarks, compensationDeg),
      effectiveWidth: Math.min(srcWidth, srcHeight),
      effectiveHeight: Math.max(srcWidth, srcHeight),
      appliedExifCompensationDeg: compensationDeg,
    };
  }

  return {
    renderLandmarks: landmarks,
    effectiveWidth: srcWidth,
    effectiveHeight: srcHeight,
    appliedExifCompensationDeg: 0,
  };
}


