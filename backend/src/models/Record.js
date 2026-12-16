import { mongoose, Schema, oid, opts } from './schema.js';
export const Record = mongoose.model('Record', new Schema({
  module: {
    type: String,
    required: true,
    index: true
  },
  code: {
    type: String,
    unique: true,
    required: true
  },
  title: {
    type: String,
    required: true
  },
  data: {
    type: Schema.Types.Mixed,
    default: {}
  },
  assignedTo: {
    type: oid,
    ref: 'User',
    index: true
  },
  createdBy: {
    type: oid,
    ref: 'User',
    required: true,
    index: true
  },
  comments: [{
    text: String,
    author: {
      type: oid,
      ref: 'User'
    },
    name: String,
    at: {
      type: Date,
      default: Date.now
    }
  }],
  milestones: [{
    title: String,
    deadline: String,
    completed: {
      type: Boolean,
      default: false
    }
  }],
  revisions: [{
    notes: String,
    status: {
      type: String,
      enum: ['submitted', 'revision_required', 'approved', 'delivered']
    },
    author: {
      type: oid,
      ref: 'User'
    },
    name: String,
    at: {
      type: Date,
      default: Date.now
    }
  }],
  attachments: [{
    name: String,
    file: String,
    mime: String,
    size: Number,
    version: Number,
    category: {
      type: String,
      enum: ['attachment', 'raw', 'edited', 'final'],
      default: 'attachment'
    },
    uploadedBy: {
      type: oid,
      ref: 'User'
    },
    at: {
      type: Date,
      default: Date.now
    }
  }],
  payments: [{
    amount: Number,
    reference: String,
    method: String,
    date: String,
    recordedBy: {
      type: oid,
      ref: 'User'
    },
    at: {
      type: Date,
      default: Date.now
    }
  }],
  paidAt: Date,
  paidBy: {
    type: oid,
    ref: 'User'
  },
  archived: {
    type: Boolean,
    default: false
  }
}, opts));
Record.schema.index({
  module: 1,
  assignedTo: 1,
  createdAt: -1
});
Record.schema.index({
  module: 1,
  'data.assignedTo': 1,
  'data.month': 1
}, {
  unique: true,
  partialFilterExpression: {
    module: 'salaries',
    archived: false
  }
});
