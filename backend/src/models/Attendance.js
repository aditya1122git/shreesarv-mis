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
  shiftStart: String,
  shiftEnd: String,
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
  overtimeMinutes: {type:Number,default:0},
  lateMinutes: {
    type: Number,
    default: 0
  },
  deleting: {
    type: Boolean,
    default: false
  },
  inPhoto: {
    type: String,
    select: false
  },
  outPhoto: {
    type: String,
    select: false
  },
  selfieCheckIn: {type: String, select: false},
  selfieCheckOut: {type: String, select: false},
  selfieCheckInExpiresAt: {type: Date, select: false},
  selfieCheckOutExpiresAt: {type: Date, select: false},
  gpsCheckIn: Schema.Types.Mixed,
  gpsCheckOut: Schema.Types.Mixed,
  location: {
    latitude: Number,
    longitude: Number,
    accuracy: Number
  },
  device: String,
  manual: {
    type: Boolean,
    default: false
  },
  notes: String,
  recordedByName: String,
  recordedByRole: String,
  correctedBy: {
    type: oid,
    ref: 'User'
  }
}, opts));
Attendance.schema.index({
  employee: 1,
  date: 1
}, {
  unique: true
});
