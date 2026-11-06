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

