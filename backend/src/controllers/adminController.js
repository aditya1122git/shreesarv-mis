import mongoose from 'mongoose';
import { z } from 'zod';
import { Role, Audit, Record, User, Attendance, Notification } from '../models/index.js';
import { fail, audit, today } from '../utils/helpers.js';
import { isAdmin, isHR, isMonitor, canRead, canManage, scope } from '../middleware/authorization.js';
import { parse } from '../utils/validation.js';
import { modules } from '../../../shared/modules.js';
export const listRoles = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'HR access required.');
  res.json(await Role.find().sort({
    name: 1
  }));
};
export const updateRolePermissions = async (req, res) => {
  if (!isAdmin(req.user)) throw fail(403, 'Only Super Admin can configure role access.');
  if (['Super Admin', 'Administration'].includes(req.params.name)) throw fail(400, 'Super Admin and Administration are protected roles.');
  const keys = Object.keys(modules),
    data = parse(z.object({
      read: z.array(z.enum(keys)),
      write: z.array(z.enum(keys)),
      manage: z.array(z.enum(keys))
    }).strict(), req.body);
  if (data.write.some(k => !data.read.includes(k)) || data.manage.some(k => !data.write.includes(k))) throw fail(400, 'Manage requires write access; write requires read access.');
  const role = await Role.findOneAndUpdate({
    name: req.params.name
  }, {
    $set: data
  }, {
    returnDocument: 'after'
  });
  if (!role) throw fail(404, 'Role not found.');
  await audit(req, 'Changed role permissions', 'roles', role._id);
  res.json(role);
};
export const listAuditLogs = async (req, res) => {
  if (!isAdmin(req.user)) throw fail(403, 'Super Admin access required.');
  res.json(await Audit.find().sort({
    createdAt: -1
  }).limit(200));
};
export const listNotifications = async (req, res) => res.json(await Notification.find({
  user: req.user._id
}).sort({
  createdAt: -1
}).limit(100));
export const getUnreadNotificationCount = async (req, res) => res.json({
  count: await Notification.countDocuments({user: req.user._id, read: false})
});
export const markNotificationsRead = async (req, res) => {
  await Notification.updateMany({
    user: req.user._id,
    read: false
  }, {
    $set: {
      read: true
    }
  });
  res.json({
    message: 'All notifications marked as read.'
  });
};
export const checkDeadlineReminders = async (req, res) => {
  if (isMonitor(req.user)) throw fail(403, 'Administration is read-only.');
  const end = new Date(today() + 'T00:00:00Z');
  end.setUTCDate(end.getUTCDate() + 3);
  const keys = ['tasks', 'projects', 'video-projects'].filter(k => canRead(req.user, k));
  let added = 0;
  for (const key of keys) {
    const rows = await Record.find({
      module: key,
      archived: false,
      ...scope(req.user, key),
      'data.deadline': {
        $gte: today(),
        $lte: end.toISOString().slice(0, 10)
      },
      'data.status': {
        $nin: ['completed', 'delivered', 'cancelled']
      }
    });
    for (const row of rows) {
      const title = `Due soon · ${row.code}`,
        message = `${row.title} · ${row.data.deadline}`;
      const result = await Notification.updateOne({
        user: req.user._id,
        title,
        message
      }, {
        $setOnInsert: {
          user: req.user._id,
          title,
          message,
          link: '/modules/' + key
        }
      }, {
        upsert: true
      });
      added += result.upsertedCount || 0;
    }
  }
  res.json({
    message: `${added} new deadline reminder${added === 1 ? '' : 's'} added.`
  });
};
export const getDashboard = async (req, res) => {
  const counts = {};
  for (const key of Object.keys(modules).filter(k => canRead(req.user, k))) counts[key] = await Record.countDocuments({
    module: key,
    archived: false,
    ...scope(req.user, key)
  });
  const taskQuery = {
    module: 'tasks',
    archived: false,
    ...scope(req.user, 'tasks')
  };
  const taskStatus = canRead(req.user, 'tasks') ? await Record.aggregate([{
    $match: taskQuery
  }, {
    $group: {
      _id: '$data.status',
      count: {
        $sum: 1
      }
    }
  }]) : [];
  const upcoming = await Record.find({
    module: {
      $in: ['tasks', 'projects', 'video-projects'].filter(k => canRead(req.user, k))
    },
    archived: false,
    'data.deadline': {
      $gte: today()
    },
    'data.status': {
      $nin: ['completed', 'delivered', 'cancelled']
    },
    ...(isAdmin(req.user) || isMonitor(req.user) || req.user.role === 'Senior Manager' ? {} : {
      $or: [{
        assignedTo: req.user._id
      }, {
        createdBy: req.user._id
      }, {
        'data.team': String(req.user._id)
      }]
    })
  }).sort({
    'data.deadline': 1
  }).limit(6).populate('assignedTo', 'name employeeCode');
  const notifications = await Notification.find({
    user: req.user._id
  }).sort({
    createdAt: -1
  }).limit(5);
  const activity = isAdmin(req.user) ? await Audit.find().sort({
    createdAt: -1
  }).limit(8) : await Audit.find({
    actor: req.user._id
  }).sort({
    createdAt: -1
  }).limit(8);
  let finance = null;
  if (canManage(req.user, 'invoices')) {
    const rows = await Record.find({
      $or: ['invoices','expenses','salaries'].filter(key=>canRead(req.user,key)).map(module=>({module,...scope(req.user,module)})),
      archived: false
    });
    let revenue = 0,
      expenses = 0,
      outstanding = 0;
    const monthly = {};
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() - i);
      monthly[d.toISOString().slice(0, 7)] = {
        month: d.toLocaleString('en-IN', {
          month: 'short',
          timeZone: 'Asia/Kolkata'
        }),
        revenue: 0,
        expenses: 0
      };
    }
    for (const r of rows) {
      if (r.module === 'invoices' && r.data.status !== 'cancelled') {
        let paid = 0;
        for (const p of r.payments) {
          paid += p.amount;
          revenue += p.amount;
          const m = p.date.slice(0, 7);
          if (monthly[m]) monthly[m].revenue += p.amount;
        }
        outstanding += Math.max(0, (r.data.amount || 0) - paid);
      } else if (r.module === 'expenses' || r.paidAt) {
        const amount = r.module === 'expenses' ? r.data.amount || 0 : Math.max(0, (r.data.basic || 0) + (r.data.allowances || 0) - (r.data.deductions || 0));
        expenses += amount;
        const m = (r.module === 'expenses' ? r.data.expenseDate : r.paidAt?.toISOString())?.slice(0, 7);
        if (monthly[m]) monthly[m].expenses += amount;
      }
    }
    finance = {
      revenue,
      expenses,
      outstanding,
      profit: revenue - expenses,
      monthly: Object.values(monthly)
    };
  }
  const attendance = isMonitor(req.user) ? [] : await Attendance.aggregate([{
    $match: {
      date: {
        $gte: today().slice(0, 7) + '-01'
      },
      ...(!isHR(req.user) ? {
        employee: req.user._id
      } : {})
    }
  }, {
    $group: {
      _id: '$date',
      present: {
        $sum: 1
      },
      late: {
        $sum: {
          $cond: [{
            $eq: ['$status', 'late']
          }, 1, 0]
        }
      }
    }
  }, {
    $sort: {
      _id: 1
    }
  }, {
    $limit: 31
  }]);
  res.json({
    counts,
    taskStatus,
    upcoming,
    notifications,
    activity,
    finance,
    attendance,
    employees: isHR(req.user) || isMonitor(req.user) || req.user.role === 'Senior Manager' ? await User.countDocuments({
      status: {
        $nin: ['archived', 'terminated']
      }
    }) : null,
    presentToday: isHR(req.user) ? await Attendance.countDocuments({
      date: today()
    }) : null,
    demo: process.env.MIS_DEMO === 'true'
  });
};
export function getHealth(req, res) {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'unavailable',
    database: connected ? 'connected' : 'disconnected',
    service: 'Shreesarv MIS'
  });
}
export const markNotificationRead = async (req, res) => {
  const row = await Notification.findOneAndUpdate({
    _id: parse(z.string().regex(/^[a-f0-9]{24}$/i), req.params.id),
    user: req.user._id
  }, {
    $set: {
      read: true
    }
  }, {
    returnDocument: 'after'
  });
  if (!row) throw fail(404, 'Notification not found.');
  res.json({
    message: 'Notification marked as read.'
  });
};
