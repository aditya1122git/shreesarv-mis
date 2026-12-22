export function stopCameraStream(stream) {
  stream?.getTracks().forEach(track => track.stop());
}
export async function openSelfieCamera({
  mediaDevices = globalThis.navigator?.mediaDevices,
  secureContext = globalThis.isSecureContext,
  facingMode = 'user'
} = {}) {
  if (!secureContext) throw new Error('Live camera requires HTTPS or localhost. Use your HTTPS MIS address, or localhost on this computer.');
  if (!mediaDevices?.getUserMedia) throw new Error('This browser does not support live camera access. Open the MIS in a current Chrome, Edge, Firefox or Safari browser.');
  return mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: {
        ideal: facingMode
      },
      width: {
        ideal: 1280
      },
      height: {
        ideal: 960
      }
    }
  });
}
export function cameraErrorMessage(error) {
  if (['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(error?.name)) return 'Camera access was blocked. Allow Camera in your browser site permissions, then retry.';
  if (['NotFoundError', 'DevicesNotFoundError'].includes(error?.name)) return 'No camera was found. Connect or enable your webcam, then retry.';
  if (['NotReadableError', 'TrackStartError', 'AbortError'].includes(error?.name)) return 'The camera is busy or unavailable. Close other camera apps and retry.';
  return error?.message || 'Could not start the camera. Check your device and browser permissions.';
}
export async function captureSelfie(video, {
  canvasFactory = () => document.createElement('canvas')
} = {}) {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) throw new Error('Wait for the live camera preview before taking your selfie.');
  const scale = Math.min(1, 1280 / video.videoWidth, 1280 / video.videoHeight);
  const canvas = canvasFactory();
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The browser could not capture an image. Please try another browser.');
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob || !blob.size) throw new Error('The selfie could not be captured. Please retry.');
  return blob;
}

export function currentGps({secureContext=globalThis.isSecureContext, geolocation=globalThis.navigator?.geolocation, waitMs=12000, targetAccuracy=20}={}) {
  return new Promise((resolve, reject) => {
    if (!secureContext) return reject(Error('Camera and GPS require HTTPS or localhost. Open the MIS through your HTTPS domain.'));
    if (!geolocation) return reject(Error('GPS is unavailable in this browser.'));
    const options = {enableHighAccuracy: true, maximumAge: 0, timeout: 20000};
    const message = error => Error(error.code === 1 ? 'Allow location permission to mark attendance.' : error.code === 3 ? 'GPS timed out. Retry outdoors with Location enabled.' : 'Unable to locate you. Turn on device Location and retry.');
    const watching = Boolean(geolocation.watchPosition && geolocation.clearWatch);
    let best, watchId, timer, settled = false;
    const finish = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (watchId !== undefined) geolocation.clearWatch(watchId);
      if (best && error?.code !== 1) resolve(best); else reject(error ? message(error) : Error('Unable to get a fresh location. Enable precise Location and Wi-Fi, then retry.'));
    };
    const receive = position => {
      if (settled) return;
      const {latitude, longitude, accuracy} = position.coords;
      if (![latitude,longitude,accuracy,position.timestamp].every(Number.isFinite) || Math.abs(latitude)>90 || Math.abs(longitude)>180 || accuracy<0 || Date.now()-position.timestamp>60000 || position.timestamp-Date.now()>30000) return;
      if (!best || accuracy < best.accuracy || accuracy === best.accuracy && position.timestamp > best.timestamp) best = {latitude, longitude, accuracy, timestamp: position.timestamp};
      if (best.accuracy <= targetAccuracy || !watching) finish();
    };
    timer = setTimeout(() => finish(), waitMs);
    if (watching) {
      watchId = geolocation.watchPosition(receive, error => { if (error.code === 1 || !best) finish(error); }, options);
      if (settled) geolocation.clearWatch(watchId);
    } else geolocation.getCurrentPosition(receive, error => finish(error), options);
  });
}
