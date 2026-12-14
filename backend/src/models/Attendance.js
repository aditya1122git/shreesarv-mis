import { mongoose, Schema, oid, opts } from './schema.js';
export const Attendance = mongoose.model('Attendance', new Schema({
  employee: {
    type: oid,
    ref: 'User',
    required: true
  },
  date: {
    type: String,
    required: true
  },
  checkIn: Date,
  checkOut: Date,
  status: {
    type: String,
    enum: ['present', 'late', 'half_day', 'absent', 'on_leave'],
    default: 'present'
  },
  hours: {
    type: Number,
    default: 0
  },
  lateMinutes: {
    type: Number,
    default: 0
  },
  inPhoto: String,
  outPhoto: String,
  location: {
    latitude: Number,
    longitude: Number,
    accuracy: Number
  },
  device: String
}, opts));
Attendance.schema.index({
  employee: 1,
  date: 1
}, {
  unique: true
});
