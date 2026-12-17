import { mongoose, Schema, opts } from './schema.js';
export const User = mongoose.model('User', new Schema({
  employeeCode: {
    type: String,
    unique: true,
    required: true
  },
  name: {
    type: String,
    required: true
  },
  email: {
    type: String,
    unique: true,
    required: true,
    lowercase: true
  },
  password: {
    type: String,
    required: true,
    select: false
  },
  role: {
    type: String,
    required: true
  },
  employeeCodeHistory: {
    type: [String],
    default: []
  },
  attendanceMode: {
    type: String,
    enum: ['office', 'anywhere'],
    default: 'office'
  },
  attendanceRadius: {
    type: Number,
    min: 0.01,
    max: 100000,
    default: 20
  },
  shiftStart: {type:String,default:'10:00'},
  shiftEnd: {type:String,default:'18:00'},
  department: String,
  designation: String,
  phone: String,
  address: String,
  joiningDate: String,
  salary: {
    type: Number,
    default: 0,
    min: 0
  },
  status: {
    type: String,
    enum: ['active', 'on_leave', 'probation', 'archived', 'terminated'],
    default: 'active'
  },
  photo: String,
  leaveBalance: {
    annual: {
      type: Number,
      default: 18
    },
    sick: {
      type: Number,
      default: 12
    },
    casual: {
      type: Number,
      default: 6
    }
  },
  leaveRevision: {
    type: Number,
    default: 0
  },
  tokenVersion: {
    type: Number,
    default: 0
  }
}, opts));
