import { Attendance } from '../models/index.js';
import { removePrivateFile } from './files.js';

const dayMs = 86_400_000;
const cutoffOffset = 3.5 * 60 * 60 * 1000; // 09:00 IST is 03:30 UTC.
const istOffset = 5.5 * 60 * 60 * 1000;
export const selfieFields = {
  'check-in': ['selfieCheckIn', 'selfieCheckInExpiresAt'],
  'check-out': ['selfieCheckOut', 'selfieCheckOutExpiresAt']
};

export function attendanceSelfieExpiry(capturedAt) {
  const istDay = Math.floor((Number(capturedAt) + istOffset) / dayMs);
  return new Date((istDay + 1) * dayMs + cutoffOffset);
}

export function hasVisibleSelfie(row, kind, now = new Date()) {
  const [field, expiry] = selfieFields[kind];
  return Boolean(row[field] && (row[expiry] == null || row[expiry] > now));
}

export async function cleanupAttendanceSelfies(now = new Date()) {
  let deleted = 0;
  let failures = 0;
  for (const [field, expiry] of Object.values(selfieFields)) {
    const filter = {[field]: {$type: 'string', $ne: ''}, [expiry]: {$type: 'date', $lte: now}};
    for await (const row of Attendance.find(filter).select('_id +' + field).lean().cursor()) {
      const file = row[field];
      if (!/^[a-f0-9-]+\.(jpg|png)$/.test(file)) continue;
      try {
        // Other instances can share Atlas while keeping uploads on different volumes.
        if (!await removePrivateFile(file)) continue;
        await Attendance.updateOne({_id: row._id, [field]: file, [expiry]: filter[expiry]}, {$unset: {[field]: '', [expiry]: ''}});
        deleted++;
      } catch (error) {
        failures++;
        console.error('[MIS] Attendance selfie cleanup failed:', error.code || error.name);
      }
    }
  }
  return {deleted, failures};
}

export function startAttendanceSelfieCleanup() {
  let timer;
  let running;
  let stopped = false;
  function schedule(started, retry = false) {
    if (stopped) return;
    const next = Math.floor((started - cutoffOffset) / dayMs + 1) * dayMs + cutoffOffset;
    timer = setTimeout(() => {running = run();}, retry ? 60000 : Math.max(0, next - Date.now()));
    timer.unref();
  }
  async function run() {
    const started = Date.now();
    let retry = false;
    try {
      const {deleted, failures} = await cleanupAttendanceSelfies();
      if (deleted) console.log('[MIS] Deleted ' + deleted + ' expired attendance selfies.');
      retry = failures > 0;
    } catch (error) {
      retry = true;
      console.error('[MIS] Attendance selfie cleanup failed:', error.code || error.name);
    }
    schedule(started, retry);
  }
  schedule(Date.now());
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}
