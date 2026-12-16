import { z } from 'zod';
import { User, Record, Attendance } from '../models/index.js';
import { isAdmin, isHR, isMonitor, canRead, scope } from '../middleware/authorization.js';
import { fail, validId, today } from '../utils/helpers.js';
import { parse } from '../utils/validation.js';
import { exportRows } from '../utils/reports.js';
function interval(req) {
  const end = req.query.to ? parse(z.iso.date(), req.query.to) : today();
  let start = req.query.from ? parse(z.iso.date(), req.query.from) : end.slice(0, 7) + '-01';
  if (req.query.period === 'daily') start = end;
  if (req.query.period === 'weekly') {
    const date = new Date(end + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() - 6);
    start = date.toISOString().slice(0, 10);
  }
  if (start > end) throw fail(400, 'Start date must precede end date.');
  return {
    start,
    end
  };
}
const management = user => isHR(user) || isMonitor(user) || user.role === 'Senior Manager';
async function workRows(req) {
  const {
      start,
      end
    } = interval(req),
    all = management(req.user);
  const employees = await User.find({
    ...(!all ? {
      _id: req.user._id
    } : {}),
    status: {
      $nin: ['archived', 'terminated']
    }
  }).select('name employeeCode department designation role').sort({
    employeeCode: 1
  }).limit(2000).lean();
  const visible = ['tasks', 'projects', 'video-projects', 'social-accounts', 'social-posts', 'work-reports', 'performance'].filter(key => canRead(req.user, key));
  const records = await Record.find({
    module: {
      $in: visible
    },
    archived: false,
    ...(!all ? {
      $or: [{
        assignedTo: req.user._id
      }, {
        createdBy: req.user._id
      }, {
        'data.team': String(req.user._id)
      }]
    } : {})
  }).select('module assignedTo createdBy data updatedAt').lean();
  // Administration intentionally receives work monitoring only, without attendance or compensation.
  const attendance = isMonitor(req.user) ? [] : await Attendance.find({
    employee: {
      $in: employees.map(employee => employee._id)
    },
    date: {
      $gte: start,
      $lte: end
    }
  }).select('employee status hours').lean();
  const rows = employees.map(employee => {
    const own = records.filter(record => String(record.assignedTo || record.createdBy) === String(employee._id) || record.data.team?.includes(String(employee._id)));
    const count = module => own.filter(record => record.module === module);
    const tasks = count('tasks'),
      video = count('video-projects'),
      reports = count('work-reports').filter(record => record.data.reportDate >= start && record.data.reportDate <= end);
    const review = count('performance').filter(record => record.data.month === end.slice(0, 7)).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    const days = attendance.filter(row => String(row.employee) === String(employee._id));
    return {
      ...employee,
      tasks: tasks.length,
      completed: tasks.filter(task => task.data.status === 'completed').length,
      pending: tasks.filter(task => task.data.status !== 'completed').length,
      projects: count('projects').length,
      videos: video.length,
      videosCompleted: video.filter(record => ['completed', 'delivered', 'approved'].includes(record.data.status)).length,
      socialAccounts: count('social-accounts').length,
      posts: count('social-posts').filter(record => {
        const date = record.data.scheduledDate || record.updatedAt.toISOString().slice(0, 10);
        return date >= start && date <= end;
      }).length,
      reports: reports.length,
      tasksReported: reports.reduce((sum, record) => sum + (record.data.tasksCompleted || 0), 0),
      attendanceDays: isMonitor(req.user) ? null : days.filter(row => ['present', 'late', 'half_day'].includes(row.status)).length,
      hours: isMonitor(req.user) ? null : Math.round(days.reduce((sum, row) => sum + row.hours, 0) * 100) / 100,
      quality: review?.data.quality ?? null
    };
  });
  return {
    from: start,
    to: end,
    rows
  };
}
export const getWorkMonitoring = async (req, res) => res.json(await workRows(req));
export const exportWorkMonitoring = async (req, res) => {
  const data = await workRows(req);
  await exportRows(res, req.params.format, 'Work monitoring ' + data.from + ' to ' + data.to, data.rows.map(row => ({
    'Employee ID': row.employeeCode,
    Name: row.name,
    Role: row.role,
    Department: row.department,
    Tasks: row.tasks,
    Completed: row.completed,
    Pending: row.pending,
    Projects: row.projects,
    'Daily reports': row.reports,
    'Videos completed': row.videosCompleted,
    'Social posts': row.posts,
    ...(row.attendanceDays !== null ? {
      'Days present': row.attendanceDays,
      'Work hours': row.hours
    } : {}),
    'Quality review': row.quality ?? ''
  })));
};
export const getEmployeeWork = async (req, res) => {
  const id = validId(req.params.id);
  if (!management(req.user) && id !== String(req.user._id)) throw fail(403, 'Work monitoring access required.');
  if (!(await User.exists({
    _id: id
  }))) throw fail(404, 'Employee not found.');
  const modules = ['tasks', 'projects', 'work-reports', 'video-projects', 'media-reports', 'social-posts'].filter(module => canRead(req.user, module));
  const groups = await Promise.all(modules.map(async module => ({
    module,
    rows: await Record.find({
      module,
      archived: false,
      $and: [scope(req.user, module), {
        $or: [{
          assignedTo: id
        }, {
          createdBy: id
        }, {
          'data.team': id
        }]
      }]
    }).select('title code module data.status data.progress data.deadline data.reportDate data.description data.tasksCompleted data.postsCreated data.postsPublished data.videosCompleted').sort({
      updatedAt: -1
    }).limit(100).lean()
  })));
  res.json(groups);
};

// A local office-data helper: no external AI provider or company-data transmission.
export const askOfficeAssistant = async (req, res) => {
  const {
    message
  } = parse(z.object({
    message: z.string().trim().min(2).max(1000)
  }).strict(), req.body);
  const text = message.toLowerCase();
  if (/attendance|check.?in|present|hajri/.test(text)) {
    if (isMonitor(req.user)) throw fail(403, 'Administration has work-monitoring access only.');
    const records = await Attendance.find({
      date: today(),
      ...(!isHR(req.user) ? {
        employee: req.user._id
      } : {})
    }).select('status hours').lean();
    const present = records.filter(record => ['present', 'late', 'half_day'].includes(record.status)).length;
    return res.json({
      answer: 'Today (' + today() + '): ' + present + ' check-in / attendance record(s), ' + records.filter(record => record.status === 'late').length + ' late arrival(s).',
      links: [{
        label: 'Attendance',
        url: '/attendance'
      }]
    });
  }
  let keys = /task/.test(text) ? ['tasks'] : /project/.test(text) ? ['projects', 'video-projects'] : /performance|review/.test(text) ? ['performance'] : /social|facebook|instagram|twitter|reach/.test(text) ? ['social-accounts', 'social-posts', 'social-metrics'] : ['tasks', 'projects', 'work-reports'];
  keys = keys.filter(key => canRead(req.user, key));
  if (!keys.length) throw fail(403, 'Your role does not have access to that office data.');
  const summaries = [];
  for (const key of keys) {
    const filter = {
      module: key,
      archived: false,
      ...scope(req.user, key)
    };
    const total = await Record.countDocuments(filter);
    const complete = await Record.countDocuments({
      ...filter,
      'data.status': {
        $in: ['completed', 'delivered', 'published', 'approved']
      }
    });
    const latest = await Record.find(filter).select('title data.deadline data.status').sort({
      updatedAt: -1
    }).limit(3).lean();
    summaries.push(key.replaceAll('-', ' ') + ': ' + total + ' record(s), ' + complete + ' completed / approved.' + (latest.length ? ' Recent: ' + latest.map(record => record.title + (record.data.deadline ? ' (due ' + record.data.deadline + ')' : '')).join('; ') + '.' : ''));
  }
  res.json({
    answer: summaries.join('\n\n'),
    links: keys.map(key => ({
      label: key.replaceAll('-', ' '),
      url: '/modules/' + key
    }))
  });
};
