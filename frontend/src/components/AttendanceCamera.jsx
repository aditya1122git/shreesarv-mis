import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Modal, Icon, ErrorBox } from './UI.jsx';
import { createAttendanceFaceDetector, evaluateAttendanceFace } from '../utils/faceDetection.js';
import { openSelfieCamera, stopCameraStream, captureSelfie, cameraErrorMessage } from '../utils/camera.js';
export default function AttendanceCamera({
  kind,
  onClose,
  onSaved
}) {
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
    [locationNote, setLocationNote] = useState('Location is optional.'),
    [face, setFace] = useState({
      ready: false,
      message: 'Preparing face detection...'
    });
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
    return evaluateAttendanceFace(detector.detectForVideo(video, lastDetection.current), video.videoWidth, video.videoHeight);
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
    const body = new FormData();
    body.append('file', file);
    if (kind === 'check-in') {
      body.append('device', navigator.userAgent.slice(0, 300));
      if (location) for (const key of ['latitude', 'longitude', 'accuracy']) body.append(key, String(location[key]));
    }
    try {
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
  return <Modal title={kind === 'check-in' ? 'Start your workday' : 'Wrap up your workday'} onClose={onClose}><p className="text-muted">Allow camera access, take a selfie and confirm your attendance. Your photo is visible to you and HR.</p>{error && <ErrorBox error={error} />}<form onSubmit={submit}><div className="camera-box live-camera-box"><video ref={videoRef} autoPlay playsInline muted hidden={!!file} onLoadedData={() => {
          setReady(true);
          setStarting(false);
        }} aria-label="Live attendance camera preview" />{preview && <img src={preview} alt="Captured attendance selfie" />}{!file && (starting || !ready && error) && <div className="camera-status" role="status"><Icon name="camera" /><strong>{starting ? 'Starting camera...' : 'Camera unavailable'}</strong><span>{starting ? 'Allow Camera when your browser asks.' : 'Check the message above and retry.'}</span></div>}</div>{!file && <div className={'face-detection-status ' + (face.ready ? 'ready' : '')} role="status"><Icon name={face.ready ? 'circle-check' : 'user'} /> {face.message}</div>}<div className="camera-controls">{file ? <button type="button" className="btn btn-white" disabled={busy} onClick={restart}><Icon name="rotate-left" /> Retake selfie</button> : <><button type="button" className="btn btn-primary" disabled={!ready || !face.ready || capturing} onClick={capture}><Icon name="camera" /> {capturing ? 'Capturing...' : 'Take selfie'}</button>{error && <button type="button" className="btn btn-white" onClick={restart}><Icon name="arrows-rotate" /> Retry camera</button>}<button type="button" className="btn btn-white" disabled={starting || capturing} onClick={() => {
            setFile(null);
            setFacingMode(value => value === 'user' ? 'environment' : 'user');
          }}><Icon name="camera-rotate" /> Switch camera</button></>}</div>{kind === 'check-in' && <div className="location-prompt"><button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={() => {
          if (!navigator.geolocation) {
            setLocationNote('Location is unavailable in this browser.');
            return;
          }
          navigator.geolocation.getCurrentPosition(position => {
            setLocation(position.coords);
            setLocationNote('Location attached.');
          }, () => setLocationNote('Location unavailable. You can still check in.'), {
            enableHighAccuracy: true,
            timeout: 10000
          });
        }}><Icon name="location-dot" /> Attach location</button><small>{locationNote}</small></div>}<div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !file || capturing}>{busy ? 'Saving...' : kind === 'check-in' ? 'Confirm check-in' : 'Confirm check-out'}</button></div></form></Modal>;
}
