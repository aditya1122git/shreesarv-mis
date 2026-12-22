import { z } from 'zod';
import { mongoose, Schema } from '../models/schema.js';
import { User } from '../models/User.js';
import { Attendance } from '../models/Attendance.js';
import { fail } from './helpers.js';
import { parse } from './validation.js';
export const OfficeLocation = mongoose.model('OfficeLocation', new Schema({
  _id: {
    type: String,
    default: 'office'
  },
  latitude: {
    type: Number,
    min: -90,
    max: 90,
    required: true
  },
  longitude: {
    type: Number,
    min: -180,
    max: 180,
    required: true
  },
  updatedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
}));
export const gpsSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().nonnegative().max(100000),
  timestamp: z.number().int().positive(),
  device: z.string().max(300).optional()
}).strict();
export function haversine(a, b) {
  const radians = v => v * Math.PI / 180;
  const dLat = radians(b.latitude - a.latitude),
    dLon = radians(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - Math.min(1, h)));
}
export async function validateAttendanceGps(req) {
  const data = parse(gpsSchema, req.body);
  if (Math.abs(Date.now() - data.timestamp) > 120000) throw fail(400, 'GPS reading expired. Refresh your location.');
  const user = await User.findById(req.user._id);
  const office = await OfficeLocation.findById('office').lean();
  const mode = user.attendanceMode || 'office';
  const radius = user.attendanceRadius ?? 20;
  if (mode !== 'anywhere' && !office) throw fail(409, 'Office location is not configured. Ask Super Admin to set it in Attendance & Leave.');
  const distance = office ? haversine(office, data) : null;
  if (mode !== 'anywhere' && distance > radius) throw fail(403, 'You are ' + Math.round(distance) + ' m from the office. Your permitted radius is ' + radius + ' m.');
  return {
    ...data,
    mode,
    radius,
    distance: distance === null ? null : Math.round(distance * 100) / 100,
    office: office ? {
      latitude: office.latitude,
      longitude: office.longitude
    } : undefined
  };
}

export async function removeOfficeNames() {
  const office = await OfficeLocation.collection.updateMany({name: {$exists: true}}, {$unset: {name: ''}});
  const attendance = await Attendance.collection.updateMany({$or: [{'gpsCheckIn.office.name': {$exists: true}}, {'gpsCheckOut.office.name': {$exists: true}}]}, {$unset: {'gpsCheckIn.office.name': '', 'gpsCheckOut.office.name': ''}});
  return {office: office.modifiedCount, attendance: attendance.modifiedCount};
}
