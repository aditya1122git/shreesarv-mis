import { mongoose, Schema, oid, opts } from './schema.js';
export const Leave = mongoose.model('Leave', new Schema({
  employee: {
    type: oid,
    ref: 'User',
    required: true
  },
  type: {
    type: String,
    enum: ['annual', 'sick', 'casual', 'unpaid'],
    required: true
  },
  startDate: String,
  endDate: String,
  days: Number,
  reason: String,
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending'
  },
  reviewer: {
    type: oid,
    ref: 'User'
  },
  reviewNotes: String
}, opts));
