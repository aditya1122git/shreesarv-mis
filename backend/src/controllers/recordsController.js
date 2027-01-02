import mongoose from 'mongoose';
import { prepareVideoLog } from '../utils/videoLogs.js';
import { preparePerformanceReview } from '../utils/performance.js';
import { z } from 'zod';
import { today } from '../utils/helpers.js';
import { assignedMetricAccounts, prepareSocialMetric, resolveMetricAccountNames } from '../utils/socialMetrics.js';
import { modules, recordPrefixes, videoEditorFields, socialPlatforms, socialStoryPlatforms, socialCommentLinkFields, socialCommentLinkGroups, socialHttpLinks } from '../../../shared/modules.js';
import { Record, User, Audit, Notification, nextCode } from '../models/index.js';
import { fail, validId, audit } from '../utils/helpers.js';
import { isAdmin, isMonitor, canRead, canManage, scope } from '../middleware/authorization.js';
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
  for (const field of modules[req.module].fields.filter(f => ['relation', 'multirelation'].includes(f.type))) {
    const values = field.type === 'multirelation' ? data[field.key] || [] : [data[field.key]];
    for (const value of values) {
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
  if (['social-posts', 'social-metrics'].includes(req.module)) {
    if (data.page && data.platform !== 'Facebook') throw fail(400, 'Facebook Page metrics and posts must use the Facebook platform.');
    if (data.account) {
      const account = await Record.findOne({
        _id: data.account,
        module: 'social-accounts',
        archived: false,
        ...scope(req.user, 'social-accounts')
      });
      if (!account || account.data.platform !== data.platform) throw fail(400, 'Selected social account does not match this platform.');
      if (data.assignedTo && account.assignedTo && String(account.assignedTo) !== String(data.assignedTo)) throw fail(400, 'Choose an account assigned to the selected employee.');
    }
  }
}
function decorate(row, user) {
  const r = row.toObject ? row.toObject() : row;
  if (r.module === 'invoices') {
    r.paid = (r.payments || []).reduce((sum, p) => sum + p.amount, 0);
    r.balance = Math.max(0, (r.data.amount || 0) - r.paid);
    r.paymentStatus = r.balance === 0 && r.paid > 0 ? 'paid' : r.paid > 0 ? 'partial' : 'unpaid';
  }
  if (r.module === 'salaries') r.net = Math.max(0, (r.data.basic || 0) + (r.data.allowances || 0) - (r.data.deductions || 0));
  if (r.module === 'performance') {
    const scores = ['quality', 'delivery', 'teamwork', 'taskScore', 'attendanceScore', 'projectScore', 'videoScore', 'socialScore'].filter(key => typeof r.data[key] === 'number');
    r.score = scores.length ? Math.round(scores.reduce((sum, key) => sum + r.data[key], 0) / scores.length) : 0;
  }
  if (user && isMonitor(user) && r.module === 'projects') {
    r.data = {
      ...r.data
    };
    delete r.data.budget;
  }
  return r;
}
function query(req) {
  const filter = {
    module: req.module,
    archived: false,
    ...scope(req.user, req.module)
  };
  for (const field of ['category', 'mediaType']) if (req.query[field]) filter['data.' + field] = String(req.query[field]).slice(0, 100);
  if (req.query.recordId) filter._id = Record.schema.path('_id').cast(validId(String(req.query.recordId)));
  if (req.query.platform) filter['data.platform'] = parse(z.enum(modules[req.module].fields.find(field => field.key === 'platform')?.options || socialPlatforms), req.query.platform);
  if (req.query.employee && req.module === 'work-reports') filter.$and = [{
    $or: [{
      assignedTo: validId(String(req.query.employee))
    }, {
      assignedTo: {
        $exists: false
      },
      createdBy: validId(String(req.query.employee))
    }]
  }];else if (req.query.employee) filter.assignedTo = User.schema.path('_id').cast(validId(String(req.query.employee)));
  if (req.query.account) filter['data.account'] = validId(String(req.query.account));
  if (req.query.coveragePlatform) filter['data.socialChannels.' + parse(z.enum(['Facebook', 'Instagram', 'X']), req.query.coveragePlatform)] = {
    $exists: true
  };
  if (req.query.pageId) filter['data.page'] = validId(String(req.query.pageId));
  if (req.query.priority) filter['data.priority'] = parse(z.enum(['low', 'medium', 'high', 'urgent', 'critical']), req.query.priority);
  if (req.query.status) filter['data.status'] = String(req.query.status);
  if (req.query.month) filter['data.month'] = String(req.query.month);
  if (req.query.search) {
    const pattern = {
      $regex: String(req.query.search).slice(0, 120).replace(/[\\^$.*+?()[\]{}|]/g, char => '\\' + char),
      $options: 'i'
    };
    filter.$and = [...(filter.$and || []), {
      $or: [{
        title: pattern
      }, {
        'data.username': pattern
      }, {
        'data.reporterName': pattern
      }, {
        'data.description': pattern
      }]
    }];
  }
  if (req.query.from || req.query.to) {
    const dateKey = req.module === 'media-reports' ? 'data.reportDate' : req.module === 'video-logs' ? 'data.entryDate' : req.module === 'work-reports' ? 'data.reportDate' : req.module === 'social-posts' ? 'data.scheduledDate' : req.module === 'social-metrics' ? 'data.entryDate' : 'createdAt';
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
async function exportSocialPerformance(req, res, filter, options) {
  const stats = await Record.aggregate([{$match: filter}, {$group: {
    _id: '$data.platform',
    Posts: {$sum: '$data.posts'},
    'Positive comments': {$sum: '$data.positiveComments'},
    'Negative comments': {$sum: '$data.negativeComments'},
    'Shares / Reposts': {$sum: {$cond: [{$eq: ['$data.platform', 'X']}, {$ifNull: ['$data.reposts', '$data.shares']}, '$data.shares']}},
    Likes: {$sum: '$data.likes'},
    Stories: {$sum: '$data.stories'},
    entries: {$sum: 1}
  }}]);
  const metrics = ['Posts', 'Positive comments', 'Negative comments', 'Shares / Reposts', 'Likes', 'Stories'];
  const platforms = req.query.platform ? [req.query.platform] : socialPlatforms;
  const rows = platforms.map(platform => {
    const row = stats.find(item => item._id === platform);
    return {
      Platform: platform,
      ...Object.fromEntries(metrics.map(key => [key, row?.[key] ?? null])),
      Stories: socialStoryPlatforms.includes(platform) ? row?.Stories ?? null : null
    };
  });
  const totals = Object.fromEntries(metrics.map(key => [key, rows.reduce((sum, row) => sum + (row[key] ?? 0), 0)]));
  const entries = await Record.find({
    ...filter,
    $and: [...(filter.$and || []), {$or: [
      {'data.postLinks.0': {$exists: true}},
      ...socialCommentLinkFields.map(([field]) => ({['data.' + field + '.0']: {$exists: true}})),
      {'data.commentLinks.0': {$exists: true}},
      {'data.commentUrl': {$type: 'string', $ne: ''}}
    ]}]
  }).select(['data.platform', 'data.postLinks', 'data.commentLinks', 'data.commentUrl',
    ...socialCommentLinkFields.map(([field]) => 'data.' + field)].join(' ')).sort({'data.entryDate': 1, _id: 1}).lean();
  const linkSections = Object.fromEntries(socialPlatforms.map(platform => [platform, [
    {label: 'Post Links', links: []},
    ...socialCommentLinkGroups({})
  ]]));
  for (const {data} of entries) {
    if (!Object.hasOwn(linkSections, data.platform)) continue;
    const sections = linkSections[data.platform];
    const groups = [{links: socialHttpLinks(data.postLinks)}, ...socialCommentLinkGroups(data)];
    groups.forEach(({links}, index) => {
      for (const link of links) sections[index].links.push(link);
    });
  }
  const {from, to} = req.query;
  const formatDate = date => date.split('-').reverse().join('-');
  const singleDay = from && from === to;
  const period = singleDay ? formatDate(from) :
    from || to ? (from ? formatDate(from) : 'Start') + ' - ' + (to ? formatDate(to) : 'Today') : options.period;
  await exportRows(res, 'pdf', 'Social Media Performance Report', rows, {
    ...options,
    period,
    periodLabel: singleDay ? 'Date' : 'Report Period',
    recordCount: stats.reduce((sum, row) => sum + row.entries, 0),
    socialSummary: totals,
    socialLinkSections: Object.fromEntries(Object.entries(linkSections).map(([platform, sections]) =>
      [platform, sections.filter(({links}, index) => index < sections.length - 1 || links.length)]))
  });
}

export const exportRecords = async (req, res) => {
  const filter = query(req);
  const {from, to, month, platform, status} = req.query;
  const options = {
    period: month || (from && from === to ? from : from || to ? (from || 'Start') + ' to ' + (to || 'Today') : undefined),
    preparedBy: req.user.name,
    filters: [platform && 'Platform: ' + platform, status && 'Status: ' + status].filter(Boolean)
  };
  if (req.module === 'social-metrics' && req.params.format === 'pdf') return exportSocialPerformance(req, res, filter, options);
  const rows = await Record.find(filter).sort({
    createdAt: -1
  }).limit(10000).populate('assignedTo', 'name employeeCode');
  const fields = modules[req.module].fields.filter(field => !isMonitor(req.user) || field.key !== 'budget');
  const exportFields = req.module === 'social-metrics' ? fields.filter(field => field.type !== 'url-list' && field.key !== 'commentUrl') : fields;
  const lookups = {};
  if (req.params.format === 'pdf') {
    const relations = [...new Set(fields.filter(field => ['relation', 'multirelation'].includes(field.type)).map(field => field.relation))];
    for (const relation of relations) {
      const linked = fields.filter(field => field.relation === relation);
      const ids = [...new Set(rows.flatMap(row => linked.flatMap(field => Array.isArray(row.data[field.key]) ? row.data[field.key] : [row.data[field.key]])).filter(value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value)))];
      const items = relation === 'employees' ? await User.find({
        _id: {
          $in: ids
        }
      }).select('name employeeCode').lean() : canRead(req.user, relation) ? await Record.find({
        _id: {
          $in: ids
        },
        module: relation,
        archived: false,
        ...scope(req.user, relation)
      }).select('title').lean() : [];
      lookups[relation] = new Map(items.map(item => [String(item._id), item.name ? item.employeeCode + ' - ' + item.name : item.title]));
    }
  }
  const fieldValue = (field, row) => {
    if (field.key === 'assignedTo') return row.assignedTo ? (req.params.format === 'pdf' ? row.assignedTo.employeeCode + ' - ' : '') + row.assignedTo.name : '';
    const value = row.data[field.key];
    if (req.params.format === 'pdf' && ['relation', 'multirelation'].includes(field.type)) {
      if (!value || Array.isArray(value) && !value.length) return '';
      return (Array.isArray(value) ? value : [value]).map(id => lookups[field.relation]?.get(String(id)) || 'Linked record unavailable').join(', ');
    }
    return Array.isArray(value) ? value.join(', ') : field.type === 'checkbox' ? value ? 'Yes' : 'No' : field.type === 'socialchannels' ? JSON.stringify(value || {}) : value ?? '';
  };
  const records = await resolveMetricAccountNames(rows.map(row => decorate(row, req.user)), req.user);
  const data = records.map(r => {
    return {
      Code: r.code,
      ...Object.fromEntries(exportFields.map(field => [field.label, fieldValue(field, r)])),
      ...(r.module === 'performance' && req.params.format === 'pdf' ? {
        'Overall score': r.score
      } : {}),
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
  await exportRows(res, req.params.format, modules[req.module].label, data, options);
};
export const listRecords = async (req, res) => {
  const page = Math.max(1, Math.min(100000, Number(req.query.page) || 1)),
    limit = Math.max(1, Math.min(100, Number(req.query.limit) || 25));
  const filter = query(req);
  const [rows, total] = await Promise.all([Record.find(filter).sort({
    createdAt: -1
  }).skip((page - 1) * limit).limit(limit).populate('assignedTo', 'name employeeCode role').populate('createdBy', 'name employeeCode'), Record.countDocuments(filter)]);
  res.json({
    rows: await resolveMetricAccountNames(rows.map(row => decorate(row, req.user)), req.user),
    total,
    page,
    pages: Math.ceil(total / limit)
  });
};
export const createRecord = async (req, res) => {
  const manager = canManage(req.user, req.module);
  if (['tasks', 'projects', 'video-projects', 'performance'].includes(req.module) && !manager && !(req.module === 'video-projects' && req.user.role === 'Video Editor')) throw fail(403, 'Only a manager can create assignments or reviews.');
  const input = req.module === 'social-metrics' ? await prepareSocialMetric(req, clean(req.body)) : req.module === 'video-logs' ? await prepareVideoLog(req, clean(req.body)) : req.body;
  let data = parse(recordSchema(req.module), clean(input));
  if (req.module === 'social-accounts') {
    if (data.assignedTo && !isAdmin(req.user) && String(data.assignedTo) !== String(req.user._id)) throw fail(403, 'Only Super Admin can add an account for another employee.');
    data.assignedTo ||= ['Media Person', 'Social Media Handler'].includes(req.user.role) ? String(req.user._id) : undefined;
    if (data.assignedTo && !(await User.exists({
      _id: data.assignedTo,
      role: {
        $in: ['Media Person', 'Social Media Handler']
      },
      status: {
        $nin: ['archived', 'terminated']
      }
    }))) throw fail(400, 'Select a Media Person or Social Media Handler.');
  }
  if (req.module === 'performance') data = await preparePerformanceReview(req, data);
  if (!manager && (data.team?.length || data.escalatedTo || data.editorialNotes)) throw fail(403, 'Only managers can assign teams, escalate tickets or add editorial decisions.');
  if (req.module === 'invoices' && (data.subtotal || data.tax)) data.amount = (data.subtotal || 0) + (data.tax || 0);
  if (req.module !== 'social-metrics') await validateLinks(req, data);
  if (!manager && req.module === 'video-projects' && (['approved', 'delivered'].includes(data.status) || data.deliveryStatus === 'delivered' || data.qualityRating !== undefined || data.reviewComments)) throw fail(403, 'Only a manager can rate, approve or deliver a video project.');
  if (!manager && data.assignedTo && data.assignedTo !== String(req.user._id)) throw fail(403, 'You cannot assign work to another employee.');
  if (!manager && ['media-reports', 'social-posts'].includes(req.module) && ['approved', 'published'].includes(data.status)) throw fail(403, 'Submit your work for manager review.');
  if (req.module === 'video-logs' && !data.entryDate) data.entryDate = today();
  if (req.module === 'tickets' && data.escalatedTo) data.status = 'escalated';
  if (req.module === 'work-reports') {
    data.reportDate ||= today();
    if (data.videosEdited !== undefined) data.videosCompleted = data.videosEdited;
  }
  const assignedTo = data.assignedTo || (!manager ? req.user._id : undefined);
  const row = await Record.create({
    module: req.module,
    code: await nextCode(req.module, recordPrefixes[req.module]),
    title: data.title,
    data,
    assignedTo,
    createdBy: req.user._id
  });
  const recipients = [...new Set([assignedTo, ...(data.team || []), data.escalatedTo].filter(Boolean).map(String))].filter(id => id !== String(req.user._id));
  if (recipients.length) await Notification.insertMany(recipients.map(user => ({
    user,
    title: `New ${modules[req.module].singular.toLowerCase()} assigned`,
    message: row.title,
    link: `/modules/${req.module}`
  })));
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
  res.status(201).json(decorate(row, req.user));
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
  const linkedModules = req.module === 'facebook-pages' ? ['social-posts', 'social-metrics'] : req.module === 'clients' ? ['projects', 'contracts', 'communications', 'invoices'] : req.module === 'projects' ? ['tasks', 'video-projects'] : req.module === 'video-projects' ? ['video-logs'] : [];
  const foreignKey = req.module === 'facebook-pages' ? 'page' : req.module === 'clients' ? 'client' : req.module === 'video-projects' ? 'videoProject' : 'project';
  const related = await Promise.all(linkedModules.filter(key => canRead(req.user, key)).map(async key => ({
    module: key,
    rows: await resolveMetricAccountNames(await Record.find({
      module: key,
      archived: false,
      ['data.' + foreignKey]: String(row._id),
      ...scope(req.user, key)
    }).select('title code module data assignedTo').sort({
      createdAt: -1
    }).limit(100).lean(), req.user)
  })));
  const links = {};
  for (const field of modules[req.module].fields.filter(field => ['relation', 'multirelation'].includes(field.type))) {
    const value = row.data[field.key];
    if (!value) continue;
    if (field.relation === 'employees') links[field.key] = await User.find({
      _id: {
        $in: Array.isArray(value) ? value : [value]
      }
    }).select('name employeeCode').lean();else if (canRead(req.user, field.relation)) links[field.key] = await Record.find({
      _id: value,
      module: field.relation,
      archived: false,
      ...scope(req.user, field.relation)
    }).select('title code').lean();
  }
  const history = await Audit.find({
    recordId: String(row._id),
    module: req.module
  }).select('name action createdAt').sort({
    createdAt: -1
  }).limit(100).lean();
  const [record] = await resolveMetricAccountNames([decorate(row, req.user)], req.user);
  res.json({
    ...record,
    related,
    links,
    history
  });
};
export const updateRecord = async (req, res) => {
  const row = await find(req),
    manager = canManage(req.user, req.module);
  if (req.module === 'social-accounts' && Object.hasOwn(req.body, 'assignedTo')) throw fail(400, 'Social account ownership is set when adding the account.');
  if (req.module === 'invoices' && row.payments.length || req.module === 'salaries' && row.paidAt) throw fail(409, 'Paid financial records cannot be edited. Add an adjustment record instead.');
  const previousRecipients = new Set([row.assignedTo, ...(row.data.team || []), row.data.escalatedTo].filter(Boolean).map(String));
  const input = clean(req.body);
  if (['social-accounts', 'social-metrics'].includes(req.module) && req.body.description === '') input.description = '';
  let data = parse(recordSchema(req.module).partial(), input);
  if (req.module === 'performance') data = await preparePerformanceReview(req, data, row);
  if (req.module === 'video-logs') {
    const prepared = await prepareVideoLog(req, data, row);
    if (!manager) delete prepared.assignedTo;
    data = prepared;
  }
  if (!manager) {
    const limited = req.module === 'social-metrics' ? modules[req.module].fields.map(field => field.key).filter(key => key !== 'assignedTo') : ['tasks', 'video-projects'].includes(req.module) ? req.module === 'video-projects' ? [...videoEditorFields, ...(String(row.createdBy) === String(req.user._id) ? ['title', 'description', 'clientName', 'assignedDate'] : [])] : ['status', 'progress'] : modules[req.module].fields.map(f => f.key).filter(k => !['assignedTo', 'client', 'project', 'account', 'page', 'team', 'escalatedTo', 'editorialNotes'].includes(k));
    if (Object.keys(data).some(k => !limited.includes(k))) throw fail(403, 'Only a manager can change assignments or project details.');
    if (req.module === 'video-projects' && (['approved', 'delivered'].includes(data.status) || data.deliveryStatus === 'delivered')) throw fail(403, 'Only a manager can approve or deliver a video.');
    if (['media-reports', 'social-posts'].includes(req.module) && ['approved', 'published'].includes(data.status)) throw fail(403, 'Only a manager can approve or publish work.');
  }
  if (req.module === 'work-reports' && data.videosEdited !== undefined) data.videosCompleted = data.videosEdited;
  if (req.module === 'social-metrics') {
    const {description} = data;
    data = clean(await prepareSocialMetric(req, data, row));
    if (description !== undefined) data.description = description;
  } else await validateLinks(req, {
    ...row.data,
    ...data
  });
  if (req.module === 'invoices' && ('subtotal' in data || 'tax' in data) && (data.subtotal || data.tax || row.data.subtotal || row.data.tax)) data.amount = (data.subtotal ?? row.data.subtotal ?? 0) + (data.tax ?? row.data.tax ?? 0);
  if (req.module === 'tickets' && data.escalatedTo) data.status = 'escalated';
  if (['completed', 'delivered'].includes(data.status)) data.progress = 100;
  row.data = {
    ...row.data,
    ...data
  };
  if (req.module === 'social-metrics') {
    if (data.account && !data.page) delete row.data.page;
    if (data.page && !data.account) delete row.data.account;
    if (data.account || data.page) {
      for (const key of ['username', 'url']) if (!data[key]) delete row.data[key];
      if (!socialStoryPlatforms.includes(data.platform)) delete row.data.stories;
    }
  }
  if (data.title) row.title = data.title;
  if (data.assignedTo) row.assignedTo = data.assignedTo;
  await row.save();
  const newRecipients = [...new Set([row.assignedTo, ...(row.data.team || []), row.data.escalatedTo].filter(Boolean).map(String))].filter(user => user !== String(req.user._id) && !previousRecipients.has(user));
  if (newRecipients.length) await Notification.insertMany(newRecipients.map(user => ({
    user,
    title: 'Updated assignment',
    message: row.title,
    link: '/modules/' + req.module
  })));
  await audit(req, 'Updated record', req.module, row._id);
  const [record] = await resolveMetricAccountNames([decorate(row, req.user)], req.user);
  res.json(record);
};
export const archiveRecord = async (req, res) => {
  if (!canManage(req.user, req.module) && req.module !== 'video-logs') throw fail(403, 'Only a manager can archive records.');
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
  const row = await find(req);
  const category = parse(z.enum(['attachment', 'raw', 'edited', 'final']), req.body.category || 'attachment');
  if (category !== 'attachment' && req.module !== 'video-projects') throw fail(400, 'Video file categories apply only to video projects.');
  const file = saveFile(req.file);
  const version = Number(await nextCode('file:' + String(row._id), ''));
  await Record.updateOne({
    _id: row._id
  }, {
    $push: {
      attachments: {
        ...file,
        category,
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
    method: z.enum(['bank_transfer', 'cash', 'upi', 'card', 'cheque', 'other']).optional(),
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
  res.json(decorate(row, req.user));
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
  res.json(decorate(row, req.user));
};
export const getRecordSummary = async (req, res) => {
  const filter = query(req);
  const total = await Record.countDocuments(filter);
  const statuses = await Record.aggregate([{
    $match: filter
  }, {
    $group: {
      _id: {
        $ifNull: ['$data.status', 'unclassified']
      },
      count: {
        $sum: 1
      }
    }
  }]);
  const platforms = await Record.aggregate([{
    $match: filter
  }, {
    $group: {
      _id: {
        $ifNull: ['$data.platform', 'All']
      },
      count: {
        $sum: 1
      },
      posts: {
        $sum: {
          $ifNull: ['$data.posts', 0]
        }
      },
      reach: {
        $sum: {
          $ifNull: ['$data.reach', 0]
        }
      },
      likes: {
        $sum: {
          $ifNull: ['$data.likes', 0]
        }
      },
      ...Object.fromEntries(['positiveComments','negativeComments','subscribersLost','watchTimeHours'].map(key => [key, {$sum: {$ifNull: ['$data.' + key, 0]}}])),
      comments: {
        $sum: {
          $ifNull: ['$data.comments', 0]
        }
      },
      shares: {
        $sum: {
          $ifNull: ['$data.shares', 0]
        }
      },
      views: {
        $sum: {
          $ifNull: ['$data.views', 0]
        }
      },
      engagements: {
        $sum: {
          $ifNull: ['$data.engagements', 0]
        }
      },
      quotes: {
        $sum: {
          $ifNull: ['$data.quotes', 0]
        }
      },
      reposts: {
        $sum: {
          $ifNull: ['$data.reposts', 0]
        }
      },
      videosDelivered: {
        $sum: {
          $ifNull: ['$data.videosDelivered', 0]
        }
      },
      followersGained: {
        $sum: {
          $ifNull: ['$data.followersGained', 0]
        }
      },
      progress: {
        $avg: '$data.progress'
      }
    }
  }]);
  const numeric = platforms.reduce((totals, row) => {
    for (const key of ['posts', 'followersGained', 'reach', 'likes', 'comments', 'positiveComments','negativeComments','subscribersLost','watchTimeHours','shares', 'views', 'quotes', 'reposts', 'videosDelivered', 'engagements']) totals[key] = (totals[key] || 0) + (row[key] || 0);
    return totals;
  }, {});
  const snapshots = req.module === 'social-metrics' ? await Record.aggregate([{
    $match: filter
  }, {
    $sort: {
      'data.entryDate': -1,
      createdAt: -1
    }
  }, {
    $group: {
      _id: {
        platform: '$data.platform',
        account: {
          $ifNull: ['$data.account', {
            $ifNull: ['$data.page', {
              $ifNull: ['$data.url', '$title']
            }]
          }]
        }
      },
      followers: {
        $first: {
          $ifNull: ['$data.followers', 0]
        }
      }
    }
  }, {
    $group: {
      _id: '$_id.platform',
      followers: {
        $sum: '$followers'
      }
    }
  }]) : await Record.aggregate([{
    $match: filter
  }, {
    $group: {
      _id: '$data.platform',
      followers: {
        $sum: {
          $ifNull: ['$data.followers', 0]
        }
      }
    }
  }]);
  for (const row of platforms) row.followers = snapshots.find(snapshot => (snapshot._id || 'All') === row._id)?.followers || 0;
  const daily = req.module === 'social-metrics' ? await Record.aggregate([{
    $match: filter
  }, {
    $group: {
      _id: {
        date: '$data.entryDate',
        platform: '$data.platform'
      },
      reach: {
        $sum: {
          $ifNull: ['$data.reach', 0]
        }
      },
      views: {
        $sum: {
          $ifNull: ['$data.views', 0]
        }
      }
    }
  }, {
    $sort: {
      '_id.date': -1
    }
  }, ...(!req.query.from || !req.query.to ? [{$limit: 270}] : [])]) : [];
  const coverage = req.module === 'media-reports' ? await Record.aggregate([{
    $match: filter
  }, {
    $project: {
      channels: {
        $objectToArray: {
          $ifNull: ['$data.socialChannels', {}]
        }
      }
    }
  }, {
    $unwind: '$channels'
  }, {
    $group: {
      _id: '$channels.k',
      likes: {
        $sum: {
          $ifNull: ['$channels.v.likes', 0]
        }
      },
      comments: {
        $sum: {
          $ifNull: ['$channels.v.comments', 0]
        }
      },
      shares: {
        $sum: {
          $ifNull: ['$channels.v.shares', 0]
        }
      },
      reach: {
        $sum: {
          $ifNull: ['$channels.v.reach', 0]
        }
      },
      quotes: {
        $sum: {
          $ifNull: ['$channels.v.quotes', 0]
        }
      }
    }
  }]) : [];
  res.json({
    coverage,
    total,
    statuses,
    platforms,
    daily,
    totals: {
      ...numeric,
      followers: snapshots.reduce((sum, row) => sum + row.followers, 0)
    }
  });
};
export const addVideoRevision = async (req, res) => {
  if (req.module !== 'video-projects') throw fail(400, 'Revisions apply only to video projects.');
  const row = await find(req),
    manager = canManage(req.user, req.module);
  const data = parse(z.object({
    notes: z.string().trim().min(3).max(5000),
    status: z.enum(['submitted', 'revision_required', 'approved', 'delivered'])
  }).strict(), req.body);
  if (!manager && data.status !== 'submitted') throw fail(403, 'Only a manager can decide revisions or approve delivery.');
  const changes = {};
  if (data.status === 'revision_required') changes['data.status'] = 'revision_required';
  if (data.status === 'approved') changes['data.status'] = 'approved';
  if (data.status === 'delivered') {
    changes['data.status'] = 'delivered';
    changes['data.deliveryStatus'] = 'delivered';
    changes['data.progress'] = 100;
  }
  if (data.status === 'submitted') changes['data.deliveryStatus'] = 'ready_for_review';
  await Record.updateOne({
    _id: row._id
  }, {
    $push: {
      revisions: {
        ...data,
        author: req.user._id,
        name: req.user.name,
        at: new Date()
      }
    },
    $set: changes
  });
  await audit(req, 'Logged video revision: ' + data.status, req.module, row._id);
  res.status(201).json({
    message: 'Revision recorded.'
  });
};
export const getMetricAccountOptions = async (req, res) => {
  if (req.module !== 'social-metrics') throw fail(404, 'Account choices are available for daily social data.');
  res.json(await assignedMetricAccounts(req));
};
export const createBulkRecords = async (req, res) => {
  if (!['social-metrics', 'video-logs'].includes(req.module)) throw fail(400, 'Bulk daily entry is unavailable for this module.');
  const body = parse(z.object({
    entryDate: z.iso.date(),
    entries: z.array(z.record(z.string(), z.unknown())).min(1).max(50)
  }).strict(), req.body);
  const rows = [],
    identities = new Set();
  for (const input of body.entries) {
    let data = clean({
      ...input,
      entryDate: body.entryDate
    });
    data = req.module === 'social-metrics' ? await prepareSocialMetric(req, data) : await prepareVideoLog(req, data);
    data = parse(recordSchema(req.module), clean(data));
    if (req.module === 'video-logs') await validateLinks(req, data);
    const identity = req.module === 'social-metrics' ? data.account || data.page : data.videoProject;
    if (identity && identities.has(identity)) throw fail(400, 'The same account or project can appear only once in a batch.');
    if (identity) identities.add(identity);
    rows.push({
      module: req.module,
      title: data.title,
      code: await nextCode(req.module, recordPrefixes[req.module]),
      data,
      assignedTo: data.assignedTo || req.user._id,
      createdBy: req.user._id
    });
  }
  let saved;
  await mongoose.connection.transaction(async session => {
    saved = await Record.insertMany(rows, {
      session
    });
    await Audit.create([{
      actor: req.user._id,
      name: req.user.name,
      action: 'Added bulk daily records',
      module: req.module,
      recordId: String(saved[0]._id)
    }], {
      session
    });
  });
  res.status(201).json({
    created: saved.length,
    rows: saved.map(row => decorate(row, req.user))
  });
};
