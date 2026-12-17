import { mongoose, Schema, oid, opts } from './schema.js';
export const Role = mongoose.model('Role', new Schema({
  name: {
    type: String,
    unique: true
  },
  workflowVersion: Number,
  read: [String],
  write: [String],
  manage: [String]
}, opts));
export const Department = mongoose.model('Department', new Schema({
  name: {
    type: String,
    required: true
  },
  key: {
    type: String,
    unique: true,
    required: true
  }
}, opts));
export const Counter = mongoose.model('Counter', new Schema({
  reservedCodes: [String],
  _id: String,
  value: {
    type: Number,
    default: 0
  }
}));
export async function nextCode(key, prefix) {
  const c = await Counter.findByIdAndUpdate(key, {
    $inc: {
      value: 1
    }
  }, {
    upsert: true,
    returnDocument: 'after'
  });
  const code = prefix + String(c.value).padStart(key === 'employee' ? 3 : 4, '0');
  if (key === 'employee' && ((await Counter.exists({
    _id: 'employee',
    reservedCodes: code
  })) || (await mongoose.model('User').exists({
    $or: [{
      employeeCode: code
    }, {
      employeeCodeHistory: code
    }]
  })))) return nextCode(key, prefix);
  return code;
}
export const Captcha = mongoose.model('Captcha', new Schema({
  _id: String,
  answerHash: {
    type: String,
    required: true,
    select: false
  },
  expiresAt: {
    type: Date,
    required: true,
    expires: 0
  }
}, opts));
export const Notification = mongoose.model('Notification', new Schema({
  user: {
    type: oid,
    ref: 'User',
    required: true,
    index: true
  },
  title: String,
  message: String,
  link: String,
  read: {
    type: Boolean,
    default: false
  }
}, opts));
export const Audit = mongoose.model('Audit', new Schema({
  actor: {
    type: oid,
    ref: 'User'
  },
  name: String,
  action: String,
  module: String,
  recordId: String,
  ip: String
}, opts));
