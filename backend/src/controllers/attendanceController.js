import { attendanceSelfieExpiry, hasVisibleSelfie, selfieFields } from '../utils/attendanceSelfies.js';
import { summarizeAttendance } from '../utils/attendanceSummary.js';
import { attendanceHours, attendanceLateMinutes, attendanceOvertimeMinutes, attendanceDuration, shortNoteLimit } from '../../../shared/modules.js';
import { OfficeLocation, validateAttendanceGps } from '../utils/geofence.js';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Attendance, Leave, User, Notification, Audit } from '../models/index.js';
import { fail, validId, audit, today } from '../utils/helpers.js';
import { isAdmin, isHR } from '../middleware/authorization.js';
import { parse, date } from '../utils/validation.js';
import { removePrivateFile, saveFile, sendPrivateImage } from '../utils/files.js';
import { exportRows } from '../utils/reports.js';
const attendanceView = (row, viewer) => {
  if (!row) return null;
  const data = row.toObject();
  const selfies = isAdmin(viewer || {}) ? {'check-in': hasVisibleSelfie(data, 'check-in'), 'check-out': hasVisibleSelfie(data, 'check-out')} : undefined;
  for (const key of [...Object.values(selfieFields).flat(), 'inPhoto', 'outPhoto']) delete data[key];
  return {...data, selfies, hours: attendanceHours(row), overtimeMinutes: attendanceOvertimeMinutes(row), inProgress: Boolean(row.checkIn && !row.checkOut && !row.manual)};
};
async function persistAttendanceSelfie(req, save) {
  if (!req.file) throw fail(400, 'Take an attendance selfie before confirming.');
  const {file} = saveFile(req.file, {photo: true});
  try {
    const row = await save(file);
    if (!row) throw fail(409, 'Attendance changed before it could be saved. Please retry.');
    return row;
  } catch (error) {
    if (file) await removePrivateFile(file);
    throw error;
  }
}
const personnel = req => isHR(req.user) ? {} : {
  employee: req.user._id
};
function filters(req) {
  const q = {
    ...personnel(req)
  };
  if (req.query.date) {
    q.date = parse(date, req.query.date);
  } else if (req.query.month) {
    const month = parse(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), req.query.month);
    q.date = {
      $gte: month + '-01',
      $lte: month + '-31'
    };
  }
  if (!q.date) q.date = today();
  return q;
}
export const listAttendance = async (req, res) => res.json((await Attendance.find(filters(req)).select(isAdmin(req.user) ? '+selfieCheckIn +selfieCheckOut +selfieCheckInExpiresAt +selfieCheckOutExpiresAt' : '').populate('employee', 'name employeeCode department').populate('correctedBy', 'name role employeeCode').sort({
  date: -1
}).limit(3000)).map(row => attendanceView(row, req.user)));
export const getTodayAttendance = async (req, res) => res.json(attendanceView(await Attendance.findOne({
  employee: req.user._id,
  $or: [{
    date: today()
  }, {
    checkIn: {
      $ne: null
    },
    checkOut: null,
    deleting: {
      $ne: true
    }
  }]
}).sort({
  checkIn: -1
})));
export const checkIn = async (req, res) => {
  if (await Attendance.exists({
    employee: req.user._id,
    date: {
      $ne: today()
    },
    checkIn: {
      $ne: null
    },
    checkOut: null,
    deleting: {
      $ne: true
    }
  })) throw fail(409, 'Complete your previous check-out before starting a new workday.');
  const existing = await Attendance.findOne({
    employee: req.user._id,
    date: today()
  });
  if (existing?.deleting) throw fail(409, 'This attendance record is being deleted. Try again after deletion finishes.');
  if (existing?.checkIn) throw fail(409, 'You have already checked in today.');
  const data = await validateAttendanceGps(req);
  const now = new Date();
  const shiftStart = req.user.shiftStart || '10:00',
    shiftEnd = req.user.shiftEnd || '18:00';
  const late = attendanceLateMinutes(now, shiftStart, shiftEnd);
  const entry = {
    employee: req.user._id,
    date: today(),
    checkIn: now,
    shiftStart,
    shiftEnd,
    status: late > 0 ? 'late' : 'present',
    lateMinutes: late,
    gpsCheckIn: data,
    location: {
      latitude: data.latitude,
      longitude: data.longitude,
      accuracy: data.accuracy
    },
    device: data.device
  };
  const row = await persistAttendanceSelfie(req, async file => {
    entry.selfieCheckIn = file;
    entry.selfieCheckInExpiresAt = attendanceSelfieExpiry(now);
    return existing ? Attendance.findOneAndUpdate({
    _id: existing._id,
    deleting: {
      $ne: true
    },
    checkIn: null
  }, {
    $set: entry
  }, {
    returnDocument: 'after'
  }) : Attendance.create(entry);
  });
  if (!row) {
    throw fail(409, 'Check-in could not be saved. The attendance record changed.');
  }
  await audit(req, 'Checked in', 'attendance', row._id);
  res.status(201).json(attendanceView(row, req.user));
};
export const checkOut = async (req, res) => {
  const existing = await Attendance.findOne({
    employee: req.user._id,
    checkIn: {
      $ne: null
    },
    deleting: {
      $ne: true
    },
    checkOut: null
  }).sort({
    checkIn: -1
  });
  if (!existing) throw fail(409, 'Check in first, or you have already checked out.');
  const gps = await validateAttendanceGps(req);
  const now = new Date();
  const row = await persistAttendanceSelfie(req, file => Attendance.findOneAndUpdate({
    _id: existing._id,
    deleting: {
      $ne: true
    },
    checkOut: null
  }, {
    $set: {
      selfieCheckOut: file,
      selfieCheckOutExpiresAt: attendanceSelfieExpiry(now),
      checkOut: now,
      gpsCheckOut: gps,
      overtimeMinutes: attendanceOvertimeMinutes({
        ...existing.toObject(),
        checkOut: now
      }),
      hours: Math.round((now - existing.checkIn) / 3600000 * 100) / 100
    }
  }, {
    returnDocument: 'after'
  }));
  if (!row) {
    throw fail(409, 'Checkout could not be saved. The attendance record changed.');
  }
  await audit(req, 'Checked out', 'attendance', row._id);
  res.json(attendanceView(row, req.user));
};
export const exportAttendanceReport = async (req, res) => {
  const rows = await Attendance.find(filters(req)).populate('employee', 'name employeeCode').populate('correctedBy', 'name role employeeCode').sort({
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
        Hours: 0,
        'Overtime (minutes)': 0
      };
      const column = {
        present: 'Present',
        late: 'Late',
        half_day: 'Half day',
        absent: 'Absent',
        on_leave: 'On leave'
      }[row.status];
      if (column) item[column] += 1;
      item['Overtime (minutes)'] += attendanceOvertimeMinutes(row);
      item.Hours = Math.round((item.Hours + attendanceHours(row)) * 100) / 100;
      return employees;
    }, {}));
    return exportRows(res, req.params.format, 'Monthly attendance summary', summary, {
      period: req.query.date || req.query.month || today(),
      preparedBy: req.user.name
    });
  }
  await exportRows(res, req.params.format, 'Daily attendance report', rows.map(r => ({
    'Employee ID': r.employee?.employeeCode,
    Name: r.employee?.name,
    Date: r.date,
    Status: r.status,
    'Check in': r.checkIn?.toISOString(),
    'Check out': r.checkOut?.toISOString(),
    Hours: attendanceHours(r),
    'Manual entry by': r.manual ? r.recordedByName || r.correctedBy?.name || '' : '',
    'Entry role': r.manual ? r.recordedByRole || r.correctedBy?.role || '' : '',
    'Late minutes': r.lateMinutes,
    'Late duration': attendanceDuration(r.lateMinutes),
    'Overtime': attendanceDuration(attendanceOvertimeMinutes(r))
  })), {
    period: req.query.date || req.query.month || today(),
    preparedBy: req.user.name
  });
};
export const listLeaveRequests = async (req, res) => {
  const scope = personnel(req);
  const rows = Leave.find(scope).populate('employee', 'name employeeCode').sort({createdAt: -1}).limit(1000);
  if (req.query.includePendingCount !== '1') return res.json(await rows);
  const [leaves, pendingCount] = await Promise.all([rows, Leave.countDocuments({...scope, status: 'pending'})]);
  res.json({leaves, pendingCount});
};
export const requestLeave = async (req, res) => {
  const data = parse(z.object({
    type: z.enum(['annual', 'sick', 'casual', 'unpaid']),
    startDate: date,
    endDate: date,
    reason: z.string().trim().min(3).max(shortNoteLimit)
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
    notes: z.string().max(shortNoteLimit).optional().default('')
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
export const deleteLeaveRequest = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'Only HR and Super Admin can delete leave requests.');
  const id = validId(req.params.id);
  await mongoose.connection.transaction(async session => {
    const leave = await Leave.findOneAndDelete({_id: id}, {session});
    if (!leave) throw fail(404, 'Leave request not found.');

    if (leave.status === 'approved') {
      const credit = leave.type === 'unpaid' ? {} : {['leaveBalance.' + leave.type]: leave.days};
      await User.updateOne({_id: leave.employee}, {$inc: {leaveRevision: 1, ...credit}}, {session});
    }

    await Audit.create([{
      actor: req.user._id,
      name: req.user.name,
      action: 'Deleted leave request',
      module: 'leaves',
      recordId: id,
      ip: req.ip
    }], {session});
  });
  res.json({message: 'Leave request deleted.'});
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
      correctedBy: req.user._id,
      recordedByName: req.user.name,
      recordedByRole: req.user.role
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
    }).select('+inPhoto +outPhoto +selfieCheckIn +selfieCheckOut');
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
    await Promise.all([...new Set([record.get('inPhoto'), record.get('outPhoto'), record.get('selfieCheckIn'), record.get('selfieCheckOut')].filter(Boolean))].map(removePrivateFile));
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
      action: 'Deleted attendance record',
      module: 'attendance',
      recordId: id,
      ip: req.ip
    }], {
      session
    });
  });
  res.json({
    message: 'Attendance record deleted.'
  });
};
export async function getLocationPolicy(req, res) {
  const office = await OfficeLocation.findById('office').lean();
  const users = isAdmin(req.user) ? await User.find({
    status: {
      $nin: ['archived', 'terminated']
    }
  }).select('name employeeCode role attendanceMode attendanceRadius shiftStart shiftEnd').sort({
    employeeCode: 1
  }) : undefined;
  res.json({
    office,
    mode: req.user.attendanceMode || 'office',
    radius: req.user.attendanceRadius ?? 20,
    users
  });
}
export async function saveOfficeLocation(req, res) {
  if (!isAdmin(req.user)) throw fail(403, 'Only Super Admin can set office location.');
  const body = parse(z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180)
  }).strict(), req.body);
  const office = await OfficeLocation.findByIdAndUpdate('office', {
    $set: {
      ...body,
      updatedBy: req.user._id
    }
  }, {
    upsert: true,
    returnDocument: 'after',
    runValidators: true
  });
  await audit(req, 'Updated office GPS location', 'attendance', office._id);
  res.json(office);
}
export async function saveUserRadius(req, res) {
  if (!isAdmin(req.user)) throw fail(403, 'Only Super Admin can change attendance radius.');
  const body = parse(z.object({
    mode: z.enum(['office', 'anywhere']),
    radius: z.number().positive().max(100000),
    shiftStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    shiftEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional()
  }).strict(), req.body);
  const user = await User.findByIdAndUpdate(validId(req.params.id), {
    $set: {
      attendanceMode: body.mode,
      attendanceRadius: body.radius,
      ...(body.shiftStart !== undefined ? {
        shiftStart: body.shiftStart
      } : {}),
      ...(body.shiftEnd !== undefined ? {
        shiftEnd: body.shiftEnd
      } : {})
    }
  }, {
    returnDocument: 'after',
    runValidators: true
  });
  if (!user) throw fail(404, 'Employee not found.');
  await audit(req, 'Updated attendance location permission', 'attendance', user._id);
  res.json({
    message: 'Attendance location access saved.'
  });
}
export const checkAttendanceLocation = async (req, res) => res.json(await validateAttendanceGps(req));

export async function attendanceStats(req, res) {
  if (req.query.date && req.query.month) throw fail(400, 'Choose a date or a month, not both.');
  const selectedDate = req.query.date ? parse(date, req.query.date) : isAdmin(req.user) && !req.query.month ? today() : null;
  const month = parse(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), req.query.month || today().slice(0, 7));
  const scope = personnel(req);
  if (req.query.employee) {
    validId(req.query.employee);
    if (!isHR(req.user) && req.query.employee !== String(req.user._id)) throw fail(403, 'You can view only your own attendance.');
    scope.employee = new mongoose.Types.ObjectId(req.query.employee);
  }
  const from = selectedDate || month + '-01';
  const to = selectedDate || month + '-31';
  const users = await User.find({...(isHR(req.user) ? {} : {_id: req.user._id}), status: {$nin: ['archived', 'terminated']}}).select('name employeeCode joiningDate createdAt').sort({employeeCode: 1}).lean();
  const eligible = scope.employee ? users.filter(person => String(person._id) === String(scope.employee)) : users;
  const ids = eligible.map(person => person._id);
  const [records, leaves] = await Promise.all([
    Attendance.find({employee: {$in: ids}, date: {$gte: from, $lte: to}}).select('employee date status').lean(),
    Leave.find({employee: {$in: ids}, status: 'approved', startDate: {$lte: to}, endDate: {$gte: from}}).select('employee startDate endDate').lean()
  ]);
  const summary = summarizeAttendance({employees: eligible, records, leaves, from, to, asOf: today(), includeLeaveInAbsent: isAdmin(req.user)});
  res.json({month: selectedDate ? undefined : month, date: selectedDate || undefined, ...summary, employees: users.map(({_id, name, employeeCode}) => ({_id, name, employeeCode}))});
}

async function findAttendanceSelfie(req) {
  if (!isAdmin(req.user)) throw fail(403, 'Only Super Admin can access attendance selfies.');
  const kind = parse(z.enum(['check-in','check-out']), req.params.kind);
  const [field, expiry] = selfieFields[kind];
  const row = await Attendance.findOne({_id: validId(req.params.id), deleting: {$ne: true}}).select('+' + field + ' +' + expiry);
  if (!row || !hasVisibleSelfie(row, kind)) throw fail(404, 'Attendance selfie not found or expired.');
  return {row, field, expiry, file: row.get(field), kind};
}
export async function viewAttendanceSelfie(req, res) {
  const {file} = await findAttendanceSelfie(req);
  return sendPrivateImage(res, file);
}
export async function deleteAttendanceSelfie(req, res) {
  const {row, field, expiry, file, kind} = await findAttendanceSelfie(req);
  await removePrivateFile(file);
  const result = await Attendance.updateOne({_id: row._id, [field]: file, deleting: {$ne: true}}, {$unset: {[field]: '', [expiry]: ''}});
  if (!result.modifiedCount) throw fail(409, 'Attendance changed. Refresh and try again.');
  await audit(req, 'Deleted ' + kind + ' attendance selfie', 'attendance', row._id);
  res.json({message: 'Selfie deleted.', kind});
}
