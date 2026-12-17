import test from 'node:test';
import assert from 'node:assert/strict';
import {currentGps,openSelfieCamera,captureSelfie,stopCameraStream,cameraErrorMessage} from '../../frontend/src/utils/camera.js';

test('Live selfie camera requests front video only and requires HTTPS or localhost',async()=>{
 let requested;
 const stream={getTracks:()=>[]};
 const mediaDevices={async getUserMedia(constraints){requested=constraints;return stream;}};
 assert.equal(await openSelfieCamera({secureContext:true,mediaDevices}),stream);
 assert.equal(requested.audio,false);assert.equal(requested.video.facingMode.ideal,'user');
 await assert.rejects(openSelfieCamera({secureContext:false,mediaDevices}),/HTTPS or localhost/);
 await assert.rejects(openSelfieCamera({secureContext:true,mediaDevices:{}}),/does not support/);
});

test('Selfie capture reads the live frame, bounds size and generates JPEG bytes',async()=>{
 const video={readyState:2,videoWidth:1920,videoHeight:1080};
 let drawArgs,encoding;
 const blob=new Blob(['captured-frame'],{type:'image/jpeg'});
 const canvas={getContext:()=>({drawImage(...args){drawArgs=args;}}),toBlob(callback,type,quality){encoding={type,quality};callback(blob);}};
 assert.equal(await captureSelfie(video,{canvasFactory:()=>canvas}),blob);
 assert.equal(canvas.width,1280);assert.equal(canvas.height,720);
 assert.equal(drawArgs[0],video);assert.deepEqual(drawArgs.slice(1),[0,0,1280,720]);
 assert.deepEqual(encoding,{type:'image/jpeg',quality:0.9});
 await assert.rejects(captureSelfie({...video,readyState:0}),/Wait for the live camera preview/);
 await assert.rejects(captureSelfie(video,{canvasFactory:()=>({getContext:()=>null})}),/could not capture/);
 await assert.rejects(captureSelfie(video,{canvasFactory:()=>({getContext:()=>({drawImage(){}}),toBlob(callback){callback(null);}})}),/could not be captured/);
});

test('Camera tracks stop and permission/device errors are actionable',()=>{
 let stopped=0;
 stopCameraStream({getTracks:()=>[{stop(){stopped++;}},{stop(){stopped++;}}]});
 stopCameraStream(null);assert.equal(stopped,2);
 assert.match(cameraErrorMessage({name:'NotAllowedError'}),/site permissions/);
 assert.match(cameraErrorMessage({name:'NotFoundError'}),/No camera/);
 assert.match(cameraErrorMessage({name:'NotReadableError'}),/busy/);
});


test('Face detector uses local assets, CPU mode and one-face quality gating',async()=>{
 const {createAttendanceFaceDetector,evaluateAttendanceFace}=await import('../../frontend/src/utils/faceDetection.js');
 let path,options;const detector={close(){}};
 const created=await createAttendanceFaceDetector(async()=>({FilesetResolver:{async forVisionTasks(value){path=value;return 'local-wasm';}},FaceDetector:{async createFromOptions(vision,value){assert.equal(vision,'local-wasm');options=value;return detector;}}}));
 assert.equal(created,detector);assert.equal(path,'/assets/face-detection/wasm');assert.equal(options.runningMode,'VIDEO');assert.equal(options.baseOptions.delegate,'CPU');assert.ok(options.baseOptions.modelAssetPath.startsWith('/assets/face-detection/'));
 const face={categories:[{score:0.9}],boundingBox:{originX:200,originY:100,width:180,height:220}};
 assert.equal(evaluateAttendanceFace({detections:[face]},640,480).ready,true);
 assert.equal(evaluateAttendanceFace({detections:[]},640,480).ready,false);
 assert.match(evaluateAttendanceFace({detections:[face,face]},640,480).message,/one person/);
 assert.equal(evaluateAttendanceFace({detections:[{...face,categories:[{score:0.3}]}]},640,480).ready,false);
 assert.equal(evaluateAttendanceFace({detections:[{...face,boundingBox:{...face.boundingBox,width:30}}]},640,480).ready,false);
 assert.equal(evaluateAttendanceFace({detections:[{...face,boundingBox:{...face.boundingBox,originX:-5}}]},640,480).ready,false);
});

test('Face model and WASM runtime are bundled as local deployment assets',async()=>{
 const fs=await import('node:fs');
 const base=new URL('../../frontend/public/assets/face-detection/',import.meta.url);
 assert.equal(fs.readFileSync(new URL('blaze_face_short_range.tflite',base)).subarray(4,8).toString(),'TFL3');
 assert.deepEqual([...fs.readFileSync(new URL('wasm/vision_wasm_internal.wasm',base)).subarray(0,4)],[0,97,115,109]);
});


test('GPS prompts for fresh high-accuracy location and explains blocked or unavailable access',async()=>{
 let requested;
 const coordinates={latitude:25.6,longitude:85.1,accuracy:8};
 const timestamp=Date.now();
 const geolocation={getCurrentPosition(success,error,options){requested=options;success({coords:coordinates,timestamp});}};
 assert.deepEqual(await currentGps({secureContext:true,geolocation}),{...coordinates,timestamp});
 assert.equal(requested.enableHighAccuracy,true);assert.equal(requested.maximumAge,0);
 await assert.rejects(currentGps({secureContext:false,geolocation}),/HTTPS or localhost/);
 await assert.rejects(currentGps({secureContext:true,geolocation:null}),/unavailable/);
 for(const [code,message] of [[1,/Allow location permission/],[2,/Turn on device Location/],[3,/timed out/]]){
  await assert.rejects(currentGps({secureContext:true,geolocation:{getCurrentPosition(success,error){error({code});}}}),message);
 }
});
