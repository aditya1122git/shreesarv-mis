import test from 'node:test';
import assert from 'node:assert/strict';
import { api, tabSession, beginTabSession, privateUrl, download } from '../../frontend/src/api.js';

test('Client preserves tab selectors across refresh and scopes API, uploads, photos and downloads', async () => {
  const storageA=new Map(),storageB=new Map(); let storage=storageA;
  const originalStorage=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)}});
  const originalFetch=globalThis.fetch, originalDocument=globalThis.document;
  const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;
  const calls=[];
  globalThis.fetch=async (url,options)=>{calls.push({url,options});return new Response(JSON.stringify({ok:true}),{headers:{'Content-Type':'application/json'}});};
  globalThis.document={createElement:()=>({click(){}})};
  URL.createObjectURL=()=> 'blob:test'; URL.revokeObjectURL=()=>{};
  try {
    const a=tabSession(); assert.match(a,/^[a-f0-9]{32}$/); assert.equal(tabSession(),a);
    const refreshed=await import('../../frontend/src/api.js?refresh=tab-test');
    assert.equal(refreshed.tabSession(),a);
    await api('/auth/me'); assert.equal(calls.at(-1).options.headers['X-MIS-Tab'],a);
    await api('/auth/profile',{method:'PATCH',body:{name:'Example'}});
    assert.equal(calls.at(-1).options.headers['X-MIS-Tab'],a);
    assert.equal(calls.at(-1).options.headers['Content-Type'],'application/json');
    const body=new FormData();body.append('gps','{}');
    await api('/attendance/check-in',{method:'POST',body});
    assert.equal(calls.at(-1).options.body,body);assert.equal(calls.at(-1).options.headers['Content-Type'],undefined);
    assert.equal(privateUrl('/employees/example/photo?v=1'),'/api/employees/example/photo?v=1&__misTab='+a);
    assert.equal(privateUrl('/attendance/example/selfie/check-in'),'/api/attendance/example/selfie/check-in?__misTab='+a);
    storage=storageB; const b=tabSession(); assert.notEqual(a,b);
    await download('/attendance/report/pdf','attendance.pdf');assert.equal(calls.at(-1).options.headers['X-MIS-Tab'],b);
    storage=storageA; await api('/auth/me');assert.equal(calls.at(-1).options.headers['X-MIS-Tab'],a);
    const fresh=beginTabSession();assert.notEqual(fresh,a);assert.equal(tabSession(),fresh);
    storage=storageB;assert.equal(tabSession(),b);
  } finally {
    if(originalStorage) Object.defineProperty(globalThis,'sessionStorage',originalStorage); else delete globalThis.sessionStorage;
    globalThis.fetch=originalFetch;globalThis.document=originalDocument;
    URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;
  }
});
