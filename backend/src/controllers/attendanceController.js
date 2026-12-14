import mongoose from 'mongoose';
import { z } from 'zod';
import { Attendance, Leave, User, Notification } from '../models/index.js';
import { fail, validId, audit, today } from '../utils/helpers.js';
import { isHR } from '../middleware/authorization.js';
import { parse, date } from '../utils/validation.js';
import { saveFile, sendFile } from '../utils/files.js';
import { exportRows } from '../utils/reports.js';
const personnel = req => isHR(req.user) ? {} : {
  employee: req.user._id
};
function filters(req) {
  const q = {
    ...personnel(req)
  };
  if (req.query.month) {
    const month = parse(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), req.query.month);
    q.date = {
      $gte: month + '-01',
      $lte: month + '-31'
    };
  }
  return q;
}
export const listAttendance = async (req, res) => res.json(await Attendance.find(filters(req)).populate('employee', 'name employeeCode department').sort({
  date: -1
}).limit(3000));
export const getTodayAttendance = async (req, res) => res.json(await Attendance.findOne({
  employee: req.user._id,
  date: today()
}));
export const checkIn = async (req, res) => {
  if (await Attendance.exists({
    employee: req.user._id,
    date: today()
  })) throw fail(409, 'You have already checked in today.');
  const data = parse(z.object({
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    accuracy: z.coerce.number().nonnegative().optional(),
    device: z.string().max(300).optional()
  }), req.body);
  const file = saveFile(req.file, {
    photo: true
  });
  const now = new Date(),
    parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).format(now).split(':').map(Number);
  const late = Math.max(0, parts[0] * 60 + parts[1] - (9 * 60 + 30));
  const row = await Attendance.create({
    employee: req.user._id,
    date: today(),
    checkIn: now,
    status: late > 0 ? 'late' : 'present',
    lateMinutes: late,
    inPhoto: file.file,
    location: {
      latitude: data.latitude,
      longitude: data.longitude,
      accuracy: data.accuracy
    },
    device: data.device
  });
  await audit(req, 'Checked in', 'attendance', row._id);
  res.status(201).json(row);
};
export const checkOut = async (req, res) => {
  const existing = await Attendance.findOne({
    employee: req.user._id,
    date: today(),
    checkOut: null
  });
  if (!existing) throw fail(409, 'Check in first, or you have already checked out.');
  const file = saveFile(req.file, {
      photo: true
    }),
    now = new Date();
  const row = await Attendance.findOneAndUpdate({
    _id: existing._id,
    checkOut: null
  }, {
    $set: {
      checkOut: now,
      outPhoto: file.file,
      hours: Math.round((now - existing.checkIn) / 3600000 * 100) / 100
    }
  }, {
    returnDocument: 'after'
  });
  if (!row) throw fail(409, 'You have already checked out.');
  await audit(req, 'Checked out', 'attendance', row._id);
  res.json(row);
};
export const downloadAttendancePhoto = async (req, res) => {
  const row = await Attendance.findOne({
    _id: validId(req.params.id),
    ...personnel(req)
  });
  if (!row || !['in', 'out'].includes(req.params.kind)) throw fail(404, 'Photo not found.');
  return sendFile(res, req.params.kind === 'in' ? row.inPhoto : row.outPhoto);
};
export const exportAttendanceReport = async (req, res) => {
  const rows = await Attendance.find(filters(req)).populate('employee', 'name employeeCode').sort({
    date: -1
  }).limit(10000);
  await exportRows(res, req.params.format, 'Attendance report', rows.map(r => ({
    'Employee ID': r.employee?.employeeCode,
    Name: r.employee?.name,
    Date: r.date,
    Status: r.status,
    'Check in': r.checkIn?.toISOString(),
    'Check out': r.checkOut?.toISOString(),
    Hours: r.hours,
    'Late minutes': r.lateMinutes
  })));
};
export const listLeaveRequests = async (req, res) => res.json(await Leave.find(personnel(req)).populate('employee', 'name employeeCode').sort({
  createdAt: -1
}).limit(1000));
export const requestLeave = async (req, res) => {
  const data = parse(z.object({
    type: z.enum(['annual', 'sick', 'casual', 'unpaid']),
    startDate: date,
    endDate: date,
    reason: z.string().trim().min(3).max(2000)
  }).strict(), req.body);
  const days = (new Date(data.endDate) - new Date(data.startDate)) / 86400000 + 1;
  if (days <= 0 || days > 90) throw fail(400, 'Leave must be between 1 and 90 calendar days.');
  if (data.startDate < today()) throw fail(400, 'Leave cannot start in the past.');
  if (await Leave.exists({
    employee: req.user._id,
    status: {
      $in: ['pending', 'approved']
    },
    startDate: {
      $lte: data.endDate
    },
    endDate: {
      $gte: data.startDate
    }
  })) throw fail(409, 'These dates overlap an existing leave request.');
  const row = await Leave.create({
    ...data,
    days,
    employee: req.user._id
  });
  const managers = await User.find({
    role: {
      $in: ['Super Admin', 'HR Manager']
    },
    status: 'active'
  }).select('_id');
  if (managers.length) await Notification.insertMany(managers.map(u => ({
    user: u._id,
    title: `Leave request · ${req.user.employeeCode}`,
    message: `${req.user.name}: ${data.startDate} to ${data.endDate}`,
    link: '/attendance'
  })));
  await audit(req, 'Requested leave', 'leaves', row._id);
  res.status(201).json(row);
};
export const reviewLeave = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'Only HR and Super Admin can review leave.');
  const data = parse(z.object({
    decision: z.enum(['approved', 'rejected']),
    notes: z.string().max(2000).optional().default('')
  }), req.body);
  let reviewed;
  await mongoose.connection.transaction(async session => {
    const leave = await Leave.findById(validId(req.params.id)).session(session);
    if (!leave) throw fail(404, 'Leave request not found.');
    if (String(leave.employee) === String(req.user._id)) throw fail(403, 'Ask another HR manager or administrator to review your leave.');
    if (leave.status !== 'pending') throw fail(409, 'This leave has already been reviewed.');
    if (data.decision === 'approved') {
      // Serialize approvals for the employee, including unpaid leave.
      await User.updateOne({
        _id: leave.employee
      }, {
        $inc: {
          leaveRevision: 1
        }
      }, {
        session
      });
      if (await Leave.exists({
        _id: {
          $ne: leave._id
        },
        employee: leave.employee,
        status: 'approved',
        startDate: {
          $lte: leave.endDate
        },
        endDate: {
          $gte: leave.startDate
        }
      }).session(session)) throw fail(409, 'Approved leave overlaps these dates.');
      if (leave.type !== 'unpaid') {
        const key = `leaveBalance.${leave.type}`;
        const updated = await User.updateOne({
          _id: leave.employee,
          [key]: {
            $gte: leave.days
          }
        }, {
          $inc: {
            [key]: -leave.days
          }
        }, {
          session
        });
        if (!updated.modifiedCount) throw fail(400, 'Insufficient leave balance.');
      }
    }
    leave.status = data.decision;
    leave.reviewer = req.user._id;
    leave.reviewNotes = data.notes;
    await leave.save({
      session
    });
    await Notification.create([{
      user: leave.employee,
      title: `Leave ${data.decision}`,
      message: `${leave.startDate} to ${leave.endDate}. ${data.notes}`,
      link: '/attendance'
    }], {
      session
    });
    reviewed = leave;
  });
  await audit(req, 'Reviewed leave', 'leaves', reviewed._id);
  res.json(reviewed);
};
