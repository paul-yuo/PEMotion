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
  inverseRotateLandmark,
  inverseRotateLandmarks,
  mapLandscapeExifLandmarksToPortraitViewfinder,
  mapLandmarkToViewfinder,
} from '../coordinateTransform.ts';
import { ExercisePoseAnalyzer } from '../poseAssessmentEngine.ts';
import type { PoseLandmark } from '../../types/index.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} (expected ${String(expected)}, got ${String(actual)})`);
  }
}

function assertOk(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function assertClose(actual: number, expected: number, epsilon: number, message: string): void {
  if (Math.abs(actual - expected) > epsilon) {
    throw new Error(`${message} (expected ~${expected}, got ${actual}, diff ${Math.abs(actual - expected)})`);
  }
}

function createPoseLandmarks(): PoseLandmark[] {
  return Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.95,
  }));
}

function buildHorizontalPlankAnalysisPose(): PoseLandmark[] {
  const lm = createPoseLandmarks();
  // Gravity-upright horizontal plank near bottom (Y=0.70): Shoulder(0.25) - Hip(0.52) - Ankle(0.80)
  lm[11] = { x: 0.25, y: 0.7, z: 0, visibility: 0.95 };
  lm[12] = { x: 0.25, y: 0.7, z: 0, visibility: 0.95 };
  lm[13] = { x: 0.25, y: 0.85, z: 0, visibility: 0.95 };
  lm[14] = { x: 0.25, y: 0.85, z: 0, visibility: 0.95 };
  lm[15] = { x: 0.35, y: 0.85, z: 0, visibility: 0.95 };
  lm[16] = { x: 0.35, y: 0.85, z: 0, visibility: 0.95 };
  lm[23] = { x: 0.52, y: 0.7, z: 0, visibility: 0.95 };
  lm[24] = { x: 0.52, y: 0.7, z: 0, visibility: 0.95 };
  lm[25] = { x: 0.66, y: 0.7, z: 0, visibility: 0.95 };
  lm[26] = { x: 0.66, y: 0.7, z: 0, visibility: 0.95 };
  lm[27] = { x: 0.8, y: 0.7, z: 0, visibility: 0.95 };
  lm[28] = { x: 0.8, y: 0.7, z: 0, visibility: 0.95 };
  return lm;
}

function buildHorizontalPushUpAnalysisPose(elbowAngleDeg: number): PoseLandmark[] {
  const lm = createPoseLandmarks();
  // Gravity-upright horizontal push-up near bottom (Y=0.65)
  lm[11] = { x: 0.3, y: 0.65, z: 0, visibility: 0.95 };
  lm[12] = { x: 0.3, y: 0.65, z: 0, visibility: 0.95 };
  lm[23] = { x: 0.52, y: 0.65, z: 0, visibility: 0.95 };
  lm[24] = { x: 0.52, y: 0.65, z: 0, visibility: 0.95 };
  lm[25] = { x: 0.7, y: 0.65, z: 0, visibility: 0.95 };
  lm[26] = { x: 0.7, y: 0.65, z: 0, visibility: 0.95 };
  lm[27] = { x: 0.85, y: 0.65, z: 0, visibility: 0.95 };
  lm[28] = { x: 0.85, y: 0.65, z: 0, visibility: 0.95 };

  // Elbow at (0.3, 0.77); shoulder-elbow vector points straight up (-90 deg)
  lm[13] = { x: 0.3, y: 0.77, z: 0, visibility: 0.95 };
  lm[14] = { x: 0.3, y: 0.77, z: 0, visibility: 0.95 };
  const rad = ((-90 + elbowAngleDeg) * Math.PI) / 180;
  const wx = 0.3 + 0.12 * Math.cos(rad);
  const wy = 0.77 + 0.12 * Math.sin(rad);
  lm[15] = { x: wx, y: wy, z: 0, visibility: 0.95 };
  lm[16] = { x: wx, y: wy, z: 0, visibility: 0.95 };
  return lm;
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

// 6. 0° Portrait alignment: renderLandmarks === analysisLandmarks
{
  const analysisLandmarks = buildHorizontalPlankAnalysisPose();
  const renderLandmarks = inverseRotateLandmarks(analysisLandmarks, 0);

  assertEqual(renderLandmarks.length, analysisLandmarks.length, '0° rotation must preserve landmark count');
  for (let i = 0; i < analysisLandmarks.length; i++) {
    assertClose(renderLandmarks[i].x, analysisLandmarks[i].x, 0.0001, `0° portrait X must be identical at index ${i}`);
    assertClose(renderLandmarks[i].y, analysisLandmarks[i].y, 0.0001, `0° portrait Y must be identical at index ${i}`);
  }
  console.log('✓ Test 6 passed: 0° portrait alignment preserves identical renderLandmarks and analysisLandmarks');
}

// 7. -90° Landscape-left phone hold on portrait-locked viewfinder (floor on left edge of portrait screen)
{
  const analysisLandmarks = buildHorizontalPlankAnalysisPose();
  // Verify analysisLandmarks remain horizontal (dx > dy) for gravity-upright Plank biomechanics
  const analysisDx = Math.abs(analysisLandmarks[11].x - analysisLandmarks[27].x);
  const analysisDy = Math.abs(analysisLandmarks[11].y - analysisLandmarks[27].y);
  assertOk(analysisDx > analysisDy * 2, 'Plank analysisLandmarks must stay horizontal (dx >> dy)');

  // Verify ExercisePoseAnalyzer('Plank') passes isHorizontalPosture and enters 'holding' using analysisLandmarks
  const plankAnalyzer = new ExercisePoseAnalyzer('Plank', 30);
  plankAnalyzer.processFrame(analysisLandmarks, 1000);
  const snap = plankAnalyzer.processFrame(analysisLandmarks, 1500);
  assertEqual(snap.isPostureValid, true, 'Plank must validate horizontal posture in gravity-upright analysisLandmarks');
  assertEqual(snap.phase, 'holding', 'Plank must enter holding phase when fed gravity-upright analysisLandmarks');

  // Verify inverseRotateLandmark(-90) maps horizontal plank back to vertical left-floor portrait coordinates:
  // (u, v) = (1 - y_c, x_c) -> Shoulder(0.30, 0.25), Hip(0.30, 0.52), Ankle(0.30, 0.80)
  const renderLandmarks = inverseRotateLandmarks(analysisLandmarks, -90);
  assertClose(renderLandmarks[11].x, 0.3, 0.001, '-90° shoulder X must align near left floor edge (1 - 0.70 = 0.30)');
  assertClose(renderLandmarks[11].y, 0.25, 0.001, '-90° shoulder Y must map to portrait vertical axis (0.25)');
  assertClose(renderLandmarks[27].x, 0.3, 0.001, '-90° ankle X must align near left floor edge (0.30)');
  assertClose(renderLandmarks[27].y, 0.8, 0.001, '-90° ankle Y must map to portrait vertical axis (0.80)');
  assertClose(renderLandmarks[13].x, 0.15, 0.001, '-90° elbow (closer to floor) must map closer to left edge (0.15)');

  const renderDx = Math.abs(renderLandmarks[11].x - renderLandmarks[27].x);
  const renderDy = Math.abs(renderLandmarks[11].y - renderLandmarks[27].y);
  assertOk(renderDy > renderDx * 2, '-90° renderLandmarks must render vertically along portrait viewfinder');
  console.log('✓ Test 7 passed: -90° landscape-left hold aligns vertical portrait skeleton while Plank passes horizontal biomechanics');
}

// 8. +90° Landscape-right phone hold on portrait-locked viewfinder (floor on right edge of portrait screen)
{
  const pushUpTop = buildHorizontalPushUpAnalysisPose(168);
  const pushUpBottom = buildHorizontalPushUpAnalysisPose(82);

  // Verify ExercisePoseAnalyzer('Push-up') passes isHorizontalPosture and counts rep using gravity-upright analysisLandmarks
  const pushUpAnalyzer = new ExercisePoseAnalyzer('Push-up', 10);
  const s1 = pushUpAnalyzer.processFrame(pushUpTop, 1000);
  assertEqual(s1.isPostureValid, true, 'Push-up top must pass isHorizontalPosture in analysisLandmarks');
  pushUpAnalyzer.processFrame(pushUpBottom, 1300);
  const sBottom = pushUpAnalyzer.processFrame(pushUpBottom, 1600);
  assertEqual(sBottom.phase, 'bottom', 'Push-up must reach bottom phase in gravity-upright analysisLandmarks');
  pushUpAnalyzer.processFrame(pushUpTop, 2000);
  const sDone = pushUpAnalyzer.processFrame(pushUpTop, 2300);
  assertEqual(sDone.repCount, 1, 'Push-up must count 1 valid repetition using gravity-upright analysisLandmarks');

  // Verify inverseRotateLandmark(+90) maps horizontal push-up back to vertical right-floor portrait coordinates:
  // (u, v) = (y_c, 1 - x_c) -> Shoulder(0.65, 0.70), Ankle(0.65, 0.15), Elbow(0.77, 0.70)
  const renderShoulder = inverseRotateLandmark(pushUpTop[11], 90);
  const renderAnkle = inverseRotateLandmark(pushUpTop[27], 90);
  const renderElbow = inverseRotateLandmark(pushUpTop[13], 90);

  assertClose(renderShoulder.x, 0.65, 0.001, '+90° shoulder X must align near right floor edge (0.65)');
  assertClose(renderShoulder.y, 0.7, 0.001, '+90° shoulder Y must map to portrait vertical axis (1 - 0.30 = 0.70)');
  assertClose(renderAnkle.x, 0.65, 0.001, '+90° ankle X must align near right floor edge (0.65)');
  assertClose(renderAnkle.y, 0.15, 0.001, '+90° ankle Y must map to portrait vertical axis (1 - 0.85 = 0.15)');
  assertClose(renderElbow.x, 0.77, 0.001, '+90° elbow (closer to floor) must map closer to right edge (0.77)');
  console.log('✓ Test 8 passed: +90° landscape-right hold aligns vertical right-floor skeleton while Push-up passes horizontal biomechanics');
}

// 9. Android EXIF-rotated landscape JPEG (640x480) on portrait-locked CameraView (360x640)
{
  const horizontalPlank = buildHorizontalPlankAnalysisPose();
  const portraitViewfinder = { width: 360, height: 640 };

  // Default Android landscape-left EXIF compensation (-90°: x_p = 1 - v, y_p = u)
  const leftMapping = mapLandscapeExifLandmarksToPortraitViewfinder(
    horizontalPlank,
    640,
    480,
    portraitViewfinder,
    'back'
  );
  assertEqual(leftMapping.effectiveWidth, 480, 'Landscape JPEG mapped to portrait must use portrait width (480)');
  assertEqual(leftMapping.effectiveHeight, 640, 'Landscape JPEG mapped to portrait must use portrait height (640)');
  assertEqual(leftMapping.appliedExifCompensationDeg, -90, 'Default Android landscape EXIF compensation must be -90°');
  assertClose(leftMapping.renderLandmarks[11].x, 0.3, 0.001, 'EXIF landscape-left shoulder X must un-rotate to 0.30');
  assertClose(leftMapping.renderLandmarks[11].y, 0.25, 0.001, 'EXIF landscape-left shoulder Y must un-rotate to 0.25');

  // Explicit landscape-right tilt (+90°: x_p = v, y_p = 1 - u)
  const rightMapping = mapLandscapeExifLandmarksToPortraitViewfinder(
    horizontalPlank,
    640,
    480,
    portraitViewfinder,
    'back',
    90
  );
  assertEqual(rightMapping.appliedExifCompensationDeg, 90, 'Explicit +90° tilt must apply +90° compensation');
  assertClose(rightMapping.renderLandmarks[11].x, 0.7, 0.001, 'EXIF landscape-right shoulder X must un-rotate to 0.70');
  assertClose(rightMapping.renderLandmarks[11].y, 0.75, 0.001, 'EXIF landscape-right shoulder Y must un-rotate to 0.75');

  // Portrait JPEG (480x640) on portrait viewfinder must NOT be rotated
  const portraitMapping = mapLandscapeExifLandmarksToPortraitViewfinder(
    horizontalPlank,
    480,
    640,
    portraitViewfinder,
    'front'
  );
  assertEqual(portraitMapping.appliedExifCompensationDeg, 0, 'Portrait JPEG must have 0° EXIF compensation');
  assertEqual(portraitMapping.effectiveWidth, 480, 'Portrait JPEG width unchanged');
  assertEqual(portraitMapping.effectiveHeight, 640, 'Portrait JPEG height unchanged');
  console.log('✓ Test 9 passed: Android landscape EXIF-to-portrait compensation un-rotates skeleton and restores portrait aspect');
}

console.log('ALL COORDINATE TRANSFORMATION TESTS PASSED!\n');


