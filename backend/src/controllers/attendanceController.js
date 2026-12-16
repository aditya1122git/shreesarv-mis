import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Attendance, Leave, User, Notification, Audit } from '../models/index.js';
import { fail, validId, audit, today } from '../utils/helpers.js';
import { isAdmin, isHR } from '../middleware/authorization.js';
import { parse, date } from '../utils/validation.js';
import { saveFile, sendPrivateImage, removePrivateFile } from '../utils/files.js';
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
  const existing = await Attendance.findOne({
    employee: req.user._id,
    date: today()
  });
  if (existing?.deleting) throw fail(409, 'This attendance record is being deleted. Try again after deletion finishes.');
  if (existing?.checkIn) throw fail(409, 'You have already checked in today.');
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
  const entry = {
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
  };
  const row = existing ? await Attendance.findOneAndUpdate({
    _id: existing._id,
    deleting: {
      $ne: true
    },
    checkIn: null
  }, {
    $set: entry
  }, {
    returnDocument: 'after'
  }) : await Attendance.create(entry);
  if (!row) {
    await removePrivateFile(file.file);
    throw fail(409, 'Check-in could not be saved. The attendance record changed.');
  }
  await audit(req, 'Checked in', 'attendance', row._id);
  res.status(201).json(row);
};
export const checkOut = async (req, res) => {
  const existing = await Attendance.findOne({
    employee: req.user._id,
    date: today(),
    checkIn: {
      $ne: null
    },
    deleting: {
      $ne: true
    },
    checkOut: null
  });
  if (!existing) throw fail(409, 'Check in first, or you have already checked out.');
  const file = saveFile(req.file, {
      photo: true
    }),
    now = new Date();
  const row = await Attendance.findOneAndUpdate({
    _id: existing._id,
    deleting: {
      $ne: true
    },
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
  if (!row) {
    await removePrivateFile(file.file);
    throw fail(409, 'Checkout could not be saved. The attendance record changed.');
  }
  await audit(req, 'Checked out', 'attendance', row._id);
  res.json(row);
};
export const downloadAttendancePhoto = async (req, res) => {
  const row = await Attendance.findOne({
    _id: validId(req.params.id),
    ...personnel(req)
  });
  if (!row || !['in', 'out'].includes(req.params.kind)) throw fail(404, 'Photo not found.');
  if (row.deleting) throw fail(410, 'This attendance photo is being deleted.');
  return sendPrivateImage(res, req.params.kind === 'in' ? row.inPhoto : row.outPhoto, {
    download: req.query.download === '1'
  });
};
export const exportAttendanceReport = async (req, res) => {
  const rows = await Attendance.find(filters(req)).populate('employee', 'name employeeCode').sort({
    date: -1
  }).limit(10000);
  if (req.query.summary === '1') {
    const summary = Object.values(rows.reduce((employees, row) => {
      const id = String(row.employee?._id);
      if (!row.employee) return employees;
      const item = employees[id] ||= {
        Name: row.employee.name,
        'Employee ID': row.employee.employeeCode,
        Present: 0,
        Late: 0,
        'Half day': 0,
        Absent: 0,
        'On leave': 0,
        Hours: 0
      };
      const column = {
        present: 'Present',
        late: 'Late',
        half_day: 'Half day',
        absent: 'Absent',
        on_leave: 'On leave'
      }[row.status];
      if (column) item[column] += 1;
      item.Hours = Math.round((item.Hours + (row.hours || 0)) * 100) / 100;
      return employees;
    }, {}));
    return exportRows(res, req.params.format, 'Monthly attendance summary', summary);
  }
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
export const saveManualAttendance = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'Only HR and Super Admin can enter manual attendance.');
  const data = parse(z.object({
    employee: z.string().regex(/^[a-f0-9]{24}$/i),
    date,
    status: z.enum(['present', 'late', 'half_day', 'absent', 'on_leave']),
    hours: z.coerce.number().min(0).max(24),
    lateMinutes: z.coerce.number().int().min(0).max(1440),
    notes: z.string().trim().min(3).max(2000)
  }).strict(), req.body);
  if (data.date > today()) throw fail(400, 'Manual attendance cannot be entered for a future date.');
  if (['absent', 'on_leave'].includes(data.status) && data.hours !== 0) throw fail(400, 'Absent or leave records must have zero work hours.');
  if (!(await User.exists({
    _id: data.employee,
    status: {
      $nin: ['archived', 'terminated']
    }
  }))) throw fail(400, 'Choose an active employee.');
  const row = await Attendance.findOneAndUpdate({
    employee: data.employee,
    deleting: {
      $ne: true
    },
    date: data.date
  }, {
    $set: {
      ...data,
      manual: true,
      correctedBy: req.user._id
    }
  }, {
    upsert: true,
    returnDocument: 'after',
    runValidators: true
  });
  await audit(req, 'Recorded manual attendance: ' + data.notes, 'attendance', row._id);
  res.json(row);
};
export const deleteAttendance = async (req, res) => {
  if (!isAdmin(req.user)) throw fail(403, 'Only Super Admin can delete attendance records.');
  const data = parse(z.object({
    password: z.string().min(1).max(128)
  }).strict(), req.body);
  const administrator = await User.findById(req.user._id).select('+password');
  if (!administrator || !(await bcrypt.compare(data.password, administrator.password))) throw fail(403, 'Incorrect login password. Attendance was not deleted.');
  const id = validId(req.params.id);
  let record;
  // Lock the record against new photos before filesystem cleanup. Retrying is safe.
  await mongoose.connection.transaction(async session => {
    record = await Attendance.findOneAndUpdate({
      _id: id
    }, {
      $set: {
        deleting: true
      }
    }, {
      returnDocument: 'after',
      session
    });
    if (!record) throw fail(404, 'Attendance record not found.');
    await Audit.create([{
      actor: req.user._id,
      name: req.user.name,
      action: 'Requested attendance deletion',
      module: 'attendance',
      recordId: id,
      ip: req.ip
    }], {
      session
    });
  });
  try {
    await Promise.all([...new Set([record.inPhoto, record.outPhoto].filter(Boolean))].map(removePrivateFile));
  } catch {
    throw fail(503, 'Selfie cleanup could not finish. Retry this deletion to complete it.');
  }
  await mongoose.connection.transaction(async session => {
    const deleted = await Attendance.deleteOne({
      _id: id,
      deleting: true
    }, {
      session
    });
    if (!deleted.deletedCount) throw fail(404, 'Attendance record was already deleted.');
    await Audit.create([{
      actor: req.user._id,
      name: req.user.name,
      action: 'Deleted attendance and saved selfies',
      module: 'attendance',
      recordId: id,
      ip: req.ip
    }], {
      session
    });
  });
  res.json({
    message: 'Attendance record and its saved selfies were deleted.'
  });
};
