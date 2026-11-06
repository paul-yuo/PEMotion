/**
 * PEMotion — Coordinate Transformation Unit Tests
 *
 * Verifies:
 *  1. Aspect-matching source and destination (3:4 -> 3:4) produces zero offsets and exact scale.
 *  2. Narrower source (9:16 source into 3:4 viewfinder) crops top and bottom symmetrically.
 *  3. Wider source (4:3 source into 9:16 viewfinder) crops left and right symmetrically.
 *  4. Center landmark (0.5, 0.5) always maps to the exact center of the viewfinder.
 *  5. Front camera mirrors X coordinate (1 - x); Rear camera preserves X coordinate (x).
 *  6. Boundary landmarks (0, 0) and (1, 1) scale cleanly without NaN or infinite values.
 */

import {
  calculateCenterCropTransform,
  mapLandmarkToViewfinder,
} from '../coordinateTransform.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} (expected ${String(expected)}, got ${String(actual)})`);
  }
}

function assertClose(actual: number, expected: number, epsilon: number, message: string): void {
  if (Math.abs(actual - expected) > epsilon) {
    throw new Error(`${message} (expected ~${expected}, got ${actual}, diff ${Math.abs(actual - expected)})`);
  }
}

console.log('Running PEMotion Coordinate Transformation Verification Tests...');

// 1. Aspect-matching source and destination
{
  const source = { width: 480, height: 640 }; // 3:4 (0.75)
  const destination = { width: 360, height: 480 }; // 3:4 (0.75)

  const transform = calculateCenterCropTransform(source, destination);
  assertEqual(transform.scaleX, 360, 'Matching aspect must scale X to destination width');
  assertEqual(transform.scaleY, 480, 'Matching aspect must scale Y to destination height');
  assertEqual(transform.offsetX, 0, 'Matching aspect must have 0 X offset');
  assertEqual(transform.offsetY, 0, 'Matching aspect must have 0 Y offset');

  // Test center point
  const centerFront = mapLandmarkToViewfinder({ x: 0.5, y: 0.5 }, transform, true);
  assertEqual(centerFront.x, 180, 'Front center X must be 180');
  assertEqual(centerFront.y, 240, 'Front center Y must be 240');

  const centerRear = mapLandmarkToViewfinder({ x: 0.5, y: 0.5 }, transform, false);
  assertEqual(centerRear.x, 180, 'Rear center X must be 180');
  assertEqual(centerRear.y, 240, 'Rear center Y must be 240');
  console.log('✓ Test 1 passed: Aspect-matching source and destination transforms correctly');
}

// 2. Narrower source (9:16 portrait source into 3:4 viewfinder)
{
  const source = { width: 720, height: 1280 }; // 9:16 (0.5625)
  const destination = { width: 360, height: 480 }; // 3:4 (0.75)

  const transform = calculateCenterCropTransform(source, destination);
  // Viewport is wider than source (0.75 > 0.5625): fits width, crops top & bottom
  assertEqual(transform.scaleX, 360, 'Width-fitted scaleX must equal destination width');
  assertClose(transform.scaleY, 640, 0.01, 'scaleY must equal destination width / sourceAspect');
  assertEqual(transform.offsetX, 0, 'offsetX must be 0 for width-fit');
  assertClose(transform.offsetY, -80, 0.01, 'offsetY must symmetrically center crop (-80px)');

  // Center point must still map to exact viewport center
  const center = mapLandmarkToViewfinder({ x: 0.5, y: 0.5 }, transform, true);
  assertClose(center.x, 180, 0.01, 'Center X must remain 180');
  assertClose(center.y, 240, 0.01, 'Center Y must remain 240 (-80 + 0.5*640)');
  console.log('✓ Test 2 passed: 9:16 source into 3:4 viewfinder crops top/bottom symmetrically');
}

// 3. Wider source (4:3 landscape / wider source into tall 9:16 viewfinder)
{
  const source = { width: 480, height: 640 }; // 3:4 (0.75)
  const destination = { width: 360, height: 800 }; // 9:20 (0.45)

  const transform = calculateCenterCropTransform(source, destination);
  // Viewport is taller than source (0.45 < 0.75): fits height, crops left & right
  assertEqual(transform.scaleY, 800, 'Height-fitted scaleY must equal destination height');
  assertClose(transform.scaleX, 600, 0.01, 'scaleX must equal destination height * sourceAspect');
  assertEqual(transform.offsetY, 0, 'offsetY must be 0 for height-fit');
  assertClose(transform.offsetX, -120, 0.01, 'offsetX must symmetrically center crop (-120px)');

  // Center point
  const center = mapLandmarkToViewfinder({ x: 0.5, y: 0.5 }, transform, false);
  assertClose(center.x, 180, 0.01, 'Center X must remain 180 (-120 + 0.5*600)');
  assertClose(center.y, 400, 0.01, 'Center Y must remain 400');
  console.log('✓ Test 3 passed: 3:4 source into tall viewfinder crops left/right symmetrically');
}

// 4. Mirroring behavior: Front camera vs Rear camera
{
  const transform = {
    scaleX: 300,
    scaleY: 400,
    offsetX: 10,
    offsetY: 20,
    sourceAspect: 0.75,
    viewAspect: 0.75,
  };

  const leftEdgePoint = { x: 0.1, y: 0.3 };

  // Front camera mirrors X: normX = 1 - 0.1 = 0.9 -> x = 10 + 0.9 * 300 = 280
  const frontMapped = mapLandmarkToViewfinder(leftEdgePoint, transform, true);
  assertEqual(frontMapped.x, 280, 'Front camera must mirror left edge point to right side');
  assertEqual(frontMapped.y, 140, 'Y coordinate must remain unmirrored (20 + 0.3 * 400)');

  // Rear camera preserves X: normX = 0.1 -> x = 10 + 0.1 * 300 = 40
  const rearMapped = mapLandmarkToViewfinder(leftEdgePoint, transform, false);
  assertEqual(rearMapped.x, 40, 'Rear camera must preserve left edge point on left side');
  assertEqual(rearMapped.y, 140, 'Y coordinate must remain unmirrored');
  console.log('✓ Test 4 passed: Front camera mirrors X correctly; Rear camera preserves X');
}

// 5. Boundary landmarks safety
{
  const transform = calculateCenterCropTransform({ width: 1080, height: 1920 }, { width: 360, height: 640 });
  const p0 = mapLandmarkToViewfinder({ x: 0, y: 0 }, transform, false);
  const p1 = mapLandmarkToViewfinder({ x: 1, y: 1 }, transform, false);

  assertClose(p0.x, 0, 0.01, 'Point (0,0) X must be within bounds');
  assertClose(p0.y, 0, 0.01, 'Point (0,0) Y must be within bounds');
  assertClose(p1.x, 360, 0.01, 'Point (1,1) X must equal width');
  assertClose(p1.y, 640, 0.01, 'Point (1,1) Y must equal height');
  console.log('✓ Test 5 passed: Boundary landmarks scale without distortion');
}

console.log('ALL COORDINATE TRANSFORMATION TESTS PASSED!\n');

