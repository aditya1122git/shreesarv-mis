export async function createAttendanceFaceDetector(load = () => import('@mediapipe/tasks-vision')) {
  const {
    FilesetResolver,
    FaceDetector
  } = await load();
  const vision = await FilesetResolver.forVisionTasks('/assets/face-detection/wasm');
  return FaceDetector.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: '/assets/face-detection/blaze_face_short_range.tflite',
      delegate: 'CPU'
    },
    runningMode: 'VIDEO',
    minDetectionConfidence: 0.7
  });
}
export function evaluateAttendanceFace(result, width, height) {
  const faces = result?.detections || [];
  if (!faces.length) return {
    ready: false,
    message: 'No face detected. Face the camera in good lighting.'
  };
  if (faces.length !== 1) return {
    ready: false,
    message: 'Only one person should be visible in the camera.'
  };
  const face = faces[0],
    box = face.boundingBox;
  if (!box || !width || !height) return {
    ready: false,
    message: 'Keep your full face visible in the camera.'
  };
  if ((face.categories?.[0]?.score ?? 0) < 0.7) return {
    ready: false,
    message: 'Face is not clear. Improve the lighting and face the camera.'
  };
  if (box.width / width < 0.12 || box.height / height < 0.14) return {
    ready: false,
    message: 'Move closer so your face is clearly visible.'
  };
  if (box.originX < 0 || box.originY < 0 || box.originX + box.width > width || box.originY + box.height > height) return {
    ready: false,
    message: 'Keep your full face inside the camera frame.'
  };
  const center = (box.originX + box.width / 2) / width;
  if (center < 0.15 || center > 0.85) return {
    ready: false,
    message: 'Move your face toward the center of the frame.'
  };
  if (box.width / width > 0.9 || box.height / height > 0.95) return {
    ready: false,
    message: 'Move slightly back from the camera.'
  };
  return {
    ready: true,
    message: 'One clear face detected. You can take your selfie.'
  };
}
