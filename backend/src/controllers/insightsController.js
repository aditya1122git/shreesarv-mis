import mongoose from 'mongoose';
import { z } from 'zod';
import { Record, User } from '../models/index.js';
import { config } from '../config/index.js';
import { isAdmin, canRead, canManage, scope } from '../middleware/authorization.js';
import { parse } from '../utils/validation.js';
import { fail, today } from '../utils/helpers.js';
export const getFinanceOverview = async (req, res) => {
  if (!canManage(req.user, 'invoices')) throw fail(403, 'Finance management access required.');
  const month = req.query.month ? parse(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), req.query.month) : today().slice(0, 7);
  const keys = ['invoices', 'expenses', 'salaries'].filter(key => canRead(req.user, key));
  const rows = (await Promise.all(keys.map(module => Record.find({
    archived: false,
    module,
    ...scope(req.user, module)
  }).select('module code title data payments paidAt').lean()))).flat();
  const ledger = [],
    categories = {};
  let revenue = 0,
    expenses = 0,
    outstanding = 0;
  for (const row of rows) {
    if (row.module === 'invoices' && row.data.status !== 'cancelled') {
      const paid = row.payments.reduce((sum, p) => sum + p.amount, 0);
      outstanding += Math.max(0, (row.data.amount || 0) - paid);
      for (const payment of row.payments) if (payment.date.slice(0, 7) === month) {
        revenue += payment.amount;
        ledger.push({
          invoiceId: row._id,
          code: row.code,
          title: row.title,
          date: payment.date,
          amount: payment.amount,
          method: payment.method || 'other',
          reference: payment.reference
        });
      }
    }
    if (row.module === 'expenses' && row.data.expenseDate?.slice(0, 7) === month) {
      expenses += row.data.amount || 0;
      const category = row.data.category || 'other';
      categories[category] = (categories[category] || 0) + (row.data.amount || 0);
    }
    if (row.module === 'salaries' && row.paidAt?.toISOString().slice(0, 7) === month) {
      const amount = Math.max(0, (row.data.basic || 0) + (row.data.allowances || 0) - (row.data.deductions || 0));
      expenses += amount;
      categories.payroll = (categories.payroll || 0) + amount;
    }
  }
  res.json({
    month,
    revenue,
    expenses,
    profit: revenue - expenses,
    outstanding,
    categories,
    ledger: ledger.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 2000),
    ledgerTotal: ledger.length
  });
};
export const getSystemOverview = async (req, res) => {
  if (!isAdmin(req.user)) throw fail(403, 'Super Admin access required.');
  res.json({
    service: 'Shreesarv Office MIS',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    environment: config.production ? 'production' : 'development',
    uptime: Math.floor(process.uptime()),
    node: process.version,
    modules: await Record.distinct('module'),
    employees: await User.countDocuments(),
    time: new Date().toISOString()
  });
};
export const getStudioRoster = async (req, res) => {
  const module = parse(z.enum(['video-projects', 'media-reports', 'social-accounts']), req.params.module);
  if (!canManage(req.user, module)) throw fail(403, 'Studio management access required.');
  const roles = module === 'video-projects' ? ['Video Editor'] : module === 'media-reports' ? ['Media Person'] : ['Social Media Handler', 'Media Person'];
  const people = await User.find({
    role: {
      $in: roles
    },
    status: {
      $nin: ['archived', 'terminated']
    }
  }).select('name employeeCode role department designation photo').lean();
  const counts = await Record.aggregate([{
    $match: {
      module,
      archived: false,
      ...scope(req.user, module)
    }
  }, {
    $group: {
      _id: {
        employee: '$assignedTo',
        status: '$data.status'
      },
      count: {
        $sum: 1
      }
    }
  }]);
  res.json(people.map(person => {
    const entries = counts.filter(row => String(row._id.employee) === String(person._id));
    return {
      ...person,
      total: entries.reduce((sum, row) => sum + row.count, 0),
      complete: entries.filter(row => ['completed', 'approved', 'published', 'delivered'].includes(row._id.status)).reduce((sum, row) => sum + row.count, 0),
      statuses: entries.map(row => ({
        status: row._id.status,
        count: row.count
      }))
    };
  }));
};
