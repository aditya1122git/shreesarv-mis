import { useApp } from '../context.jsx';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Modal, Icon, ErrorBox } from './UI.jsx';
import { createAttendanceFaceDetector, evaluateAttendanceFace } from '../utils/faceDetection.js';
import { currentGps, openSelfieCamera, stopCameraStream, captureSelfie, cameraErrorMessage } from '../utils/camera.js';
export default function AttendanceCamera({
  kind,
  onClose,
  onSaved
}) {
  const { user } = useApp();
  const videoRef = useRef(null),
    streamRef = useRef(null),
    generation = useRef(0),
    detectorRef = useRef(null),
    faceCheck = useRef({
      ready: false,
      at: 0
    }),
    lastDetection = useRef(0);
  const [file, setFile] = useState(null),
    [preview, setPreview] = useState(''),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [capturing, setCapturing] = useState(false),
    [ready, setReady] = useState(false),
    [starting, setStarting] = useState(true),
    [attempt, setAttempt] = useState(0),
    [facingMode, setFacingMode] = useState('user'),
    [location, setLocation] = useState(null),
    [locationNote, setLocationNote] = useState('GPS location is required.'),
    [frame, setFrame] = useState({
      width: 640,
      height: 480
    }),
    [locating, setLocating] = useState(false),
    [face, setFace] = useState({
      ready: false,
      message: 'Preparing face detection...'
    });
  async function locate() {
    setLocating(true);
    setError(null);
    try {
      const gps = await currentGps();
      const checked = await api('/attendance/location-check', {
        method: 'POST',
        body: gps
      });
      setLocation(gps);
      setLocationNote((checked.mode === 'anywhere' ? 'Location ready. Anywhere access.' : 'Within your office radius. Ready for selfie.') + ' Accuracy: ' + Math.round(gps.accuracy) + ' m.' + (gps.accuracy > 100 ? ' Approximate reading: enable precise device Location and Wi-Fi for better accuracy.' : ''));
      return gps;
    } catch (error) {
      setLocation(null);
      setLocationNote(error.message);
      throw error;
    } finally {
      setLocating(false);
    }
  }
  useEffect(() => {
    locate().catch(() => {});
  }, []);
  useEffect(() => {
    let active = true,
      ownedStream;
    generation.current += 1;
    setReady(false);
    setStarting(true);
    setError(null);
    async function start() {
      try {
        ownedStream = await openSelfieCamera({
          facingMode
        });
        if (!active) {
          stopCameraStream(ownedStream);
          return;
        }
        streamRef.current = ownedStream;
        const video = videoRef.current;
        if (!video) throw new Error('Camera preview is unavailable. Please retry.');
        video.srcObject = ownedStream;
        await video.play();
        if (active) setStarting(false);
      } catch (error) {
        if (active) {
          stopCameraStream(ownedStream);
          streamRef.current = null;
          setError(new Error(cameraErrorMessage(error)));
          setStarting(false);
        }
      }
    }
    start();
    return () => {
      active = false;
      generation.current += 1;
      stopCameraStream(ownedStream);
      if (streamRef.current === ownedStream) streamRef.current = null;
    };
  }, [attempt, facingMode]);
  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function detectCurrentFace(detector) {
    const video = videoRef.current;
    lastDetection.current = Math.max(performance.now(), lastDetection.current + 0.01);
    const detection = detector.detectForVideo(video, lastDetection.current);
    return {
      ...evaluateAttendanceFace(detection, video.videoWidth, video.videoHeight),
      box: detection.detections?.length === 1 ? detection.detections[0].boundingBox : null
    };
  }
  useEffect(() => {
    if (!ready || file) {
      faceCheck.current = {
        ready: false,
        at: 0
      };
      return;
    }
    let active = true,
      ownedDetector,
      timer,
      consecutive = 0;
    setFace({
      ready: false,
      message: 'Loading face detection...'
    });
    async function startDetection() {
      try {
        ownedDetector = await createAttendanceFaceDetector();
        if (!active) {
          ownedDetector.close();
          return;
        }
        detectorRef.current = ownedDetector;
        function check() {
          if (!active || !videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const result = detectCurrentFace(ownedDetector);
            consecutive = result.ready ? consecutive + 1 : 0;
            const stable = result.ready && consecutive >= 3;
            faceCheck.current = {
              ready: stable,
              at: performance.now()
            };
            setFace({
              ready: stable,
              box: result.box,
              message: result.ready && !stable ? 'Keep still for a moment...' : result.message
            });
          } catch {
            faceCheck.current = {
              ready: false,
              at: 0
            };
            setFace({
              ready: false,
              message: 'Face detection could not read the frame. Retry the camera.'
            });
          }
        }
        check();
        timer = setInterval(check, 180);
      } catch {
        if (active) {
          faceCheck.current = {
            ready: false,
            at: 0
          };
          setFace({
            ready: false,
            message: 'Face detection is unavailable. Retry the camera or reload this page.'
          });
        }
      }
    }
    startDetection();
    return () => {
      active = false;
      clearInterval(timer);
      if (detectorRef.current === ownedDetector) detectorRef.current = null;
      ownedDetector?.close();
    };
  }, [ready, file, attempt, facingMode]);
  async function capture() {
    const current = generation.current;
    setCapturing(true);
    setError(null);
    try {
      if (!location || locating) throw new Error('Allow GPS and wait until your location is within the permitted radius.');
      if (!detectorRef.current || !faceCheck.current.ready || performance.now() - faceCheck.current.at > 750) throw new Error('Wait until one clear face is detected before taking the selfie.');
      const checked = detectCurrentFace(detectorRef.current);
      if (!checked.ready) {
        faceCheck.current = {
          ready: false,
          at: 0
        };
        setFace(checked);
        throw new Error(checked.message);
      }
      const blob = await captureSelfie(videoRef.current);
      if (current !== generation.current) return;
      setFile(new File([blob], 'attendance-selfie.jpg', {
        type: 'image/jpeg',
        lastModified: Date.now()
      }));
      stopCameraStream(streamRef.current);
      streamRef.current = null;
      setReady(false);
    } catch (error) {
      if (current === generation.current) setError(error);
    } finally {
      if (current === generation.current) setCapturing(false);
    }
  }
  function restart() {
    setFile(null);
    setAttempt(value => value + 1);
  }
  async function submit(event) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const gps = await locate();
      const data = {
        ...gps,
        device: navigator.userAgent.slice(0, 300)
      };
      let body = data;
      if (user.role === 'Media Person') {
        body = new FormData();
        body.append('gps', JSON.stringify(data));
        body.append('selfie', file);
      }
      await api('/attendance/' + kind, {
        method: 'POST',
        body
      });
      onSaved();
      onClose();
    } catch (error) {
      setError(error);
      setBusy(false);
    }
  }
  return <Modal title={kind === 'check-in' ? 'Start your workday' : 'Wrap up your workday'} onClose={onClose} className="attendance-selfie-dialog"><p className="text-muted selfie-intro">Allow location, place your face inside the outline and take a selfie.{user.role === 'Media Person' && ' Your selfie will be saved for Super Admin review.'}</p>{error && <ErrorBox error={error} />}<form onSubmit={submit}><div className="camera-box live-camera-box"><video ref={videoRef} autoPlay playsInline muted hidden={!!file} onLoadedData={() => {
          setFrame({
            width: videoRef.current.videoWidth || 640,
            height: videoRef.current.videoHeight || 480
          });
          setReady(true);
          setStarting(false);
        }} aria-label="Live attendance camera preview" />{preview && <img src={preview} alt="Captured attendance selfie" />}{!file && ready && <svg className={'selfie-face-outline ' + (face.ready ? 'ready' : '')} viewBox={'0 0 ' + frame.width + ' ' + frame.height} preserveAspectRatio="xMidYMid slice" aria-hidden="true"><ellipse cx={frame.width / 2} cy={frame.height * .46} rx={frame.width * .19} ry={frame.height * .32} className="selfie-face-guide" />{face.box && <rect x={face.box.originX} y={face.box.originY} width={face.box.width} height={face.box.height} rx={Math.min(face.box.width, face.box.height) * .18} className="selfie-detected-face" />}</svg>}{!file && (starting || !ready && error) && <div className="camera-status" role="status"><Icon name="camera" /><strong>{starting ? 'Starting camera...' : 'Camera unavailable'}</strong><span>{starting ? 'Allow Camera when your browser asks.' : 'Check the message above and retry.'}</span></div>}</div>{!file && <div className={'face-detection-status ' + (face.ready ? 'ready' : '')} role="status"><Icon name={face.ready ? 'circle-check' : 'user'} /> {face.message}</div>}<div className="camera-controls">{file ? <button type="button" className="btn btn-white" disabled={busy} onClick={restart}><Icon name="rotate-left" /> Retake selfie</button> : <><button type="button" className="btn btn-primary" disabled={!ready || !face.ready || capturing || !location || locating || busy} onClick={capture}><Icon name="camera" /> {capturing ? 'Capturing...' : 'Take selfie'}</button>{error && <button type="button" className="btn btn-white" onClick={restart}><Icon name="arrows-rotate" /> Retry camera</button>}<button type="button" className="btn btn-white" disabled={starting || capturing} onClick={() => {
            setFile(null);
            setFacingMode(value => value === 'user' ? 'environment' : 'user');
          }}><Icon name="camera-rotate" /> Switch camera</button></>}</div><div className={'location-prompt selfie-location-status ' + (location ? 'ready' : '')}><small role="status">{locating?'Checking your location...':locationNote}</small></div><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !file || capturing || !location || locating}>{busy ? 'Saving...' : kind === 'check-in' ? 'Confirm check-in' : 'Confirm check-out'}</button></div></form></Modal>;
}
