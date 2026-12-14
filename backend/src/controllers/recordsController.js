import { z } from 'zod';
import { modules, recordPrefixes } from '../../../shared/modules.js';
import { Record, User, Notification, nextCode } from '../models/index.js';
import { fail, validId, audit } from '../utils/helpers.js';
import { canManage, scope } from '../middleware/authorization.js';
import { parse, recordSchema } from '../utils/validation.js';
import { saveFile, sendFile } from '../utils/files.js';
import { exportRows } from '../utils/reports.js';
async function find(req) {
  const row = await Record.findOne({
    _id: validId(req.params.id),
    module: req.module,
    archived: false,
    ...scope(req.user, req.module)
  });
  if (!row) throw fail(404, 'Record not found or not assigned to you.');
  return row;
}
function clean(body) {
  return Object.fromEntries(Object.entries(body).filter(([, v]) => v !== '' && v !== null && v !== undefined));
}
async function validateLinks(req, data) {
  for (const field of modules[req.module].fields.filter(f => f.type === 'relation')) {
    const value = data[field.key];
    if (!value) continue;
    if (field.relation === 'employees') {
      if (!(await User.exists({
        _id: value,
        status: {
          $nin: ['archived', 'terminated']
        }
      }))) throw fail(400, 'Selected employee is unavailable.');
    } else {
      if (!(await Record.exists({
        _id: value,
        module: field.relation,
        archived: false,
        ...scope(req.user, field.relation)
      }))) throw fail(400, `Selected ${field.label.toLowerCase()} is unavailable.`);
    }
  }
}
function decorate(row) {
  const r = row.toObject ? row.toObject() : row;
  if (r.module === 'invoices') {
    r.paid = (r.payments || []).reduce((sum, p) => sum + p.amount, 0);
    r.balance = Math.max(0, (r.data.amount || 0) - r.paid);
    r.paymentStatus = r.balance === 0 && r.paid > 0 ? 'paid' : r.paid > 0 ? 'partial' : 'unpaid';
  }
  if (r.module === 'salaries') r.net = Math.max(0, (r.data.basic || 0) + (r.data.allowances || 0) - (r.data.deductions || 0));
  if (r.module === 'performance') r.score = Math.round(((r.data.quality || 0) + (r.data.delivery || 0) + (r.data.teamwork || 0)) / 3);
  return r;
}
function query(req) {
  const filter = {
    module: req.module,
    archived: false,
    ...scope(req.user, req.module)
  };
  if (req.query.status) filter['data.status'] = String(req.query.status);
  if (req.query.month) filter['data.month'] = String(req.query.month);
  if (req.query.search) filter.title = {
    $regex: String(req.query.search).slice(0, 120).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    $options: 'i'
  };
  if (req.query.from || req.query.to) {
    const dateKey = req.module === 'work-reports' ? 'data.reportDate' : req.module === 'social-posts' ? 'data.scheduledDate' : req.module === 'social-metrics' ? 'data.entryDate' : 'createdAt';
    filter[dateKey] = {};
    if (req.query.from) {
      const value = parse(z.iso.date(), req.query.from);
      filter[dateKey].$gte = dateKey === 'createdAt' ? new Date(value) : value;
    }
    if (req.query.to) {
      const value = parse(z.iso.date(), req.query.to);
      if (dateKey === 'createdAt') filter[dateKey].$lt = new Date(new Date(value).getTime() + 86400000);else filter[dateKey].$lte = value;
    }
  }
  return filter;
}
export const exportRecords = async (req, res) => {
  const rows = await Record.find(query(req)).sort({
    createdAt: -1
  }).limit(10000).populate('assignedTo', 'name employeeCode');
  const fields = modules[req.module].fields;
  const data = rows.map(row => {
    const r = decorate(row);
    return {
      Code: r.code,
      ...Object.fromEntries(fields.map(f => [f.label, f.key === 'assignedTo' ? row.assignedTo?.name || '' : r.data[f.key] ?? ''])),
      ...(r.module === 'invoices' ? {
        Paid: r.paid,
        Balance: r.balance
      } : {}),
      ...(r.module === 'salaries' ? {
        'Net salary': r.net,
        Disbursed: r.paidAt ? 'Yes' : 'No'
      } : {})
    };
  });
  await exportRows(res, req.params.format, modules[req.module].label, data);
};
export const listRecords = async (req, res) => {
  const page = Math.max(1, Math.min(100000, Number(req.query.page) || 1)),
    limit = Math.max(1, Math.min(100, Number(req.query.limit) || 25));
  const filter = query(req);
  const [rows, total] = await Promise.all([Record.find(filter).sort({
    createdAt: -1
  }).skip((page - 1) * limit).limit(limit).populate('assignedTo', 'name employeeCode').populate('createdBy', 'name employeeCode'), Record.countDocuments(filter)]);
  res.json({
    rows: rows.map(decorate),
    total,
    page,
    pages: Math.ceil(total / limit)
  });
};
export const createRecord = async (req, res) => {
  const manager = canManage(req.user, req.module);
  if (['tasks', 'projects', 'video-projects', 'performance'].includes(req.module) && !manager) throw fail(403, 'Only a manager can create assignments or reviews.');
  const data = parse(recordSchema(req.module), clean(req.body));
  await validateLinks(req, data);
  if (!manager && data.assignedTo && data.assignedTo !== String(req.user._id)) throw fail(403, 'You cannot assign work to another employee.');
  if (!manager && ['media-reports', 'social-posts'].includes(req.module) && ['approved', 'published'].includes(data.status)) throw fail(403, 'Submit your work for manager review.');
  if (req.module === 'work-reports' && !data.reportDate) data.reportDate = new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Kolkata'
  });
  const assignedTo = data.assignedTo || (!manager ? req.user._id : undefined);
  const row = await Record.create({
    module: req.module,
    code: await nextCode(req.module, recordPrefixes[req.module]),
    title: data.title,
    data,
    assignedTo,
    createdBy: req.user._id
  });
  if (assignedTo && String(assignedTo) !== String(req.user._id)) await Notification.create({
    user: assignedTo,
    title: `New ${modules[req.module].singular.toLowerCase()} assigned`,
    message: row.title,
    link: `/modules/${req.module}`
  });
  if (req.module === 'announcements') {
    const users = await User.find({
      status: {
        $nin: ['archived', 'terminated']
      }
    }).select('_id');
    await Notification.insertMany(users.map(u => ({
      user: u._id,
      title: row.title,
      message: data.description || 'A new company announcement.',
      link: '/modules/announcements'
    })));
  }
  await audit(req, 'Created record', req.module, row._id);
  res.status(201).json(decorate(row));
};
export const getRecord = async (req, res) => {
  const row = await find(req);
  await row.populate([{
    path: 'assignedTo',
    select: 'name employeeCode'
  }, {
    path: 'createdBy',
    select: 'name employeeCode'
  }]);
  res.json(decorate(row));
};
export const updateRecord = async (req, res) => {
  const row = await find(req),
    manager = canManage(req.user, req.module);
  if (req.module === 'invoices' && row.payments.length || req.module === 'salaries' && row.paidAt) throw fail(409, 'Paid financial records cannot be edited. Add an adjustment record instead.');
  let data = parse(recordSchema(req.module).partial(), clean(req.body));
  if (!manager) {
    const limited = ['tasks', 'video-projects'].includes(req.module) ? ['status', 'progress', 'deliveryUrl'] : modules[req.module].fields.map(f => f.key).filter(k => !['assignedTo', 'client', 'project', 'account', 'page'].includes(k));
    if (Object.keys(data).some(k => !limited.includes(k))) throw fail(403, 'Only a manager can change assignments or project details.');
    if (['media-reports', 'social-posts'].includes(req.module) && ['approved', 'published'].includes(data.status)) throw fail(403, 'Only a manager can approve or publish work.');
  }
  await validateLinks(req, data);
  if (['completed', 'delivered'].includes(data.status)) data.progress = 100;
  row.data = {
    ...row.data,
    ...data
  };
  if (data.title) row.title = data.title;
  if (data.assignedTo) row.assignedTo = data.assignedTo;
  await row.save();
  await audit(req, 'Updated record', req.module, row._id);
  res.json(decorate(row));
};
export const archiveRecord = async (req, res) => {
  if (!canManage(req.user, req.module)) throw fail(403, 'Only a manager can archive records.');
  const row = await find(req);
  if (row.payments.length || row.paidAt) throw fail(409, 'Paid financial records must be retained.');
  row.archived = true;
  await row.save();
  await audit(req, 'Archived record', req.module, row._id);
  res.json({
    message: 'Record archived.'
  });
};
export const addComment = async (req, res) => {
  const row = await find(req);
  const data = parse(z.object({
    text: z.string().trim().min(1).max(5000)
  }), req.body);
  await Record.updateOne({
    _id: row._id
  }, {
    $push: {
      comments: {
        text: data.text,
        author: req.user._id,
        name: req.user.name,
        at: new Date()
      }
    }
  });
  await audit(req, 'Added comment', req.module, row._id);
  res.status(201).json({
    message: 'Comment added.'
  });
};
export const addMilestone = async (req, res) => {
  if (req.module !== 'projects' || !canManage(req.user, 'projects')) throw fail(403, 'Project manager access required.');
  const row = await find(req),
    data = parse(z.object({
      title: z.string().trim().min(1).max(200),
      deadline: z.iso.date().optional()
    }), clean(req.body));
  await Record.updateOne({
    _id: row._id
  }, {
    $push: {
      milestones: data
    }
  });
  await audit(req, 'Added milestone', 'projects', row._id);
  res.status(201).json({
    message: 'Milestone added.'
  });
};
export const updateMilestone = async (req, res) => {
  if (req.module !== 'projects' || !canManage(req.user, 'projects')) throw fail(403, 'Project manager access required.');
  const row = await find(req),
    data = parse(z.object({
      completed: z.boolean()
    }), req.body);
  if (!row.milestones.id(validId(req.params.milestoneId))) throw fail(404, 'Milestone not found.');
  await Record.updateOne({
    _id: row._id,
    'milestones._id': req.params.milestoneId
  }, {
    $set: {
      'milestones.$.completed': data.completed
    }
  });
  await audit(req, 'Updated milestone', 'projects', row._id);
  res.json({
    message: 'Milestone updated.'
  });
};
export const uploadAttachment = async (req, res) => {
  const row = await find(req),
    file = saveFile(req.file);
  const version = Number(await nextCode('file:' + String(row._id), ''));
  await Record.updateOne({
    _id: row._id
  }, {
    $push: {
      attachments: {
        ...file,
        version,
        uploadedBy: req.user._id,
        at: new Date()
      }
    }
  });
  await audit(req, 'Uploaded attachment', req.module, row._id);
  res.status(201).json({
    message: 'File uploaded.'
  });
};
export const downloadAttachment = async (req, res) => {
  const row = await find(req),
    file = row.attachments.id(validId(req.params.fileId));
  if (!file) throw fail(404, 'Attachment not found.');
  return sendFile(res, file.file, file.name);
};
export const recordPayment = async (req, res) => {
  if (req.module !== 'invoices' || !canManage(req.user, 'invoices')) throw fail(403, 'Finance access required.');
  const data = parse(z.object({
    amount: z.number().positive().max(1e12),
    reference: z.string().trim().min(1).max(200),
    date: z.iso.date()
  }), req.body);
  // One atomic conditional write prevents simultaneous payments exceeding the invoice.
  const row = await Record.findOneAndUpdate({
    _id: validId(req.params.id),
    module: 'invoices',
    archived: false,
    'data.status': {
      $ne: 'cancelled'
    },
    $expr: {
      $gte: [{
        $subtract: [{
          $ifNull: ['$data.amount', 0]
        }, {
          $sum: '$payments.amount'
        }]
      }, data.amount]
    }
  }, {
    $push: {
      payments: {
        ...data,
        recordedBy: req.user._id,
        at: new Date()
      }
    }
  }, {
    returnDocument: 'after'
  });
  if (!row) throw fail(409, 'Payment exceeds the outstanding balance, or the invoice is unavailable.');
  await audit(req, 'Recorded payment', 'invoices', row._id);
  res.json(decorate(row));
};
export const disburseSalary = async (req, res) => {
  if (req.module !== 'salaries' || !canManage(req.user, 'salaries')) throw fail(403, 'Payroll access required.');
  const row = await Record.findOneAndUpdate({
    _id: validId(req.params.id),
    module: 'salaries',
    archived: false,
    paidAt: null
  }, {
    $set: {
      paidAt: new Date(),
      paidBy: req.user._id
    }
  }, {
    returnDocument: 'after'
  });
  if (!row) throw fail(409, 'Salary already disbursed or unavailable.');
  await audit(req, 'Disbursed salary', 'salaries', row._id);
  res.json(decorate(row));
};
