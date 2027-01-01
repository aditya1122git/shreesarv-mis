import bcrypt from 'bcryptjs';
import { applyEmployeeIdentity } from '../utils/employeeIdentity.js';
import { employeeSocialRoles } from '../../../shared/modules.js';
import mongoose from 'mongoose';
import { attachEmployeeAccounts, planEmployeeAccounts, syncEmployeeAccounts } from '../utils/employeeAccounts.js';
import { z } from 'zod';
import { User, Role, Department, Counter, Record, Attendance, Leave, Notification, nextCode } from '../models/index.js';
import { fail, validId, audit } from '../utils/helpers.js';
import { isAdmin, isHR, isMonitor } from '../middleware/authorization.js';
import { publicUser } from '../utils/session.js';
import { parse, employeeSchema, employeeCodeSchema, password } from '../utils/validation.js';
import { saveFile, sendPrivateImage, removePrivateFile } from '../utils/files.js';
export const getEmployeeOptions = async (req, res) => {
  // A minimal directory for assignment selectors; no private personnel data.
  const users = await User.find({
    status: {
      $nin: ['archived', 'terminated']
    }
  }).select('name employeeCode department designation role').sort({
    employeeCode: 1
  });
  res.json(users);
};
export const getNextEmployeeCode = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'HR access required.');
  const c = await Counter.findById('employee');
  res.json({
    code: 'SIT' + String((c?.value || 0) + 1).padStart(3, '0')
  });
};
export const listEmployees = async (req, res) => {
  if (!isHR(req.user) && !isMonitor(req.user) && req.user.role !== 'Senior Manager') throw fail(403, 'Employee directory access required.');
  const users = await User.find().sort({
    employeeCode: 1
  }).limit(2000);
  res.json(await attachEmployeeAccounts(users.map(u => {
    const data = publicUser(u);
    if (!isHR(req.user)) {
      delete data.salary;
      delete data.leaveBalance;
      delete data.address;
      delete data.phone;
      delete data.email;
    }
    return data;
  })));
};
export const createEmployee = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'Only HR and Super Admin can create employees.');
  const data = parse(employeeSchema, req.body);
  if (!isAdmin(req.user) && ('attendanceMode' in data || 'attendanceRadius' in data || 'shiftStart' in data || 'shiftEnd' in data)) throw fail(403, 'Only Super Admin can set attendance location access.');
  if (!data.password) throw fail(400, 'An initial password of at least 8 characters with uppercase, lowercase, number and special character is required.');
  if (!(await Role.exists({
    name: data.role
  }))) throw fail(400, 'Choose a valid role.');
  if (!isAdmin(req.user) && data.role !== 'Employee') throw fail(403, 'Only Super Admin can assign privileged roles.');
  const {
    socialAccounts,
    ...details
  } = data;
  if (socialAccounts?.length && !employeeSocialRoles.includes(data.role)) throw fail(400, 'Employee profile social accounts apply only to Media Person and Social Media Handler roles.');
  if (socialAccounts?.some(account => account._id)) throw fail(400, 'New employees cannot take over existing social accounts.');
  if (details.role) details.designation = details.role;
  const accounts = await planEmployeeAccounts(socialAccounts);
  const employeeCode = await nextCode('employee', 'SIT');
  const hash = await bcrypt.hash(details.password, 12);
  let user;
  await mongoose.connection.transaction(async session => {
    [user] = await User.create([{
      ...details,
      password: hash,
      employeeCode
    }], {
      session
    });
    await syncEmployeeAccounts(user, accounts, req.user._id, session);
  });
  await audit(req, 'Created employee', 'employees', user._id);
  res.status(201).json((await attachEmployeeAccounts([publicUser(user)]))[0]);
};
export const updateEmployee = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'HR access required.');
  const { confirmationPassword, ...changes } = parse(z.object({confirmationPassword: z.string().min(1).max(128).optional()}).passthrough(), req.body);
  const personalDetails = Object.keys(changes).some(key => key !== 'socialAccounts');
  if (isAdmin(req.user) && (personalDetails || confirmationPassword)) {
    if (!confirmationPassword) throw fail(403, 'Enter your login password to confirm employee updates.');
    const administrator = await User.findById(req.user._id).select('+password');
    if (!administrator || !(await bcrypt.compare(confirmationPassword, administrator.password))) throw fail(403, 'Incorrect login password. Employee details were not updated.');
  }
  const user = await User.findById(validId(req.params.id));
  if (!user) throw fail(404, 'Employee not found.');
  const validated = parse(employeeSchema.omit({
    password: true
  }).extend({
    employeeCode: employeeCodeSchema,
    joiningDate: z.union([employeeSchema.shape.joiningDate.unwrap(), z.literal('')])
  }).partial(), changes);
  // Creation defaults must not be written during a partial employee update.
  const data = Object.fromEntries(Object.entries(validated).filter(([key]) => Object.hasOwn(changes, key)));
  if (!isAdmin(req.user) && ('attendanceMode' in data || 'attendanceRadius' in data || 'shiftStart' in data || 'shiftEnd' in data)) throw fail(403, 'Only Super Admin can set attendance location access.');
  if (!isAdmin(req.user) && (data.employeeCode && data.employeeCode !== user.employeeCode || data.email && data.email !== user.email)) throw fail(403, 'Only Super Admin can update employee IDs or email addresses.');
  if (!isAdmin(req.user) && (data.role || user.role === 'Super Admin')) throw fail(403, 'Only Super Admin can change roles or administrator accounts.');
  if (data.role && !(await Role.exists({
    name: data.role
  }))) throw fail(400, 'Invalid role.');
  if (user.role === 'Super Admin' && (data.role && data.role !== 'Super Admin' || ['archived', 'terminated'].includes(data.status))) {
    if ((await User.countDocuments({
      role: 'Super Admin',
      status: {
        $nin: ['archived', 'terminated']
      }
    })) <= 1) throw fail(400, 'Keep at least one active Super Admin.');
  }
  const {
    socialAccounts,
    ...details
  } = data;
  if(details.role)details.designation=details.role;
  const accounts = await planEmployeeAccounts(socialAccounts);
  if (socialAccounts?.length && !employeeSocialRoles.includes(details.role || user.role)) throw fail(400, 'Employee profile social accounts apply only to Media Person and Social Media Handler roles.');
  const revokeSessions = details.role && details.role !== user.role || ['archived', 'terminated'].includes(details.status);
  await mongoose.connection.transaction(async session => {
    await applyEmployeeIdentity(user, details, session);
    Object.assign(user, details);
    if (revokeSessions) user.tokenVersion += 1;
    await user.save({
      session
    });
    await syncEmployeeAccounts(user, accounts, req.user._id, session);
  });
  await audit(req, 'Updated employee', 'employees', user._id);
  res.json((await attachEmployeeAccounts([publicUser(user)]))[0]);
};
export const resetEmployeePassword = async (req, res) => {
  if (!isAdmin(req.user)) throw fail(403, 'Only Super Admin can reset credentials.');
  const data = parse(z.object({
    password
  }), req.body);
  const user = await User.findByIdAndUpdate(validId(req.params.id), {
    $set: {
      password: await bcrypt.hash(data.password, 12)
    },
    $inc: {
      tokenVersion: 1
    }
  }, {
    returnDocument: 'after'
  });
  if (!user) throw fail(404, 'Employee not found.');
  await audit(req, 'Reset credentials', 'employees', user._id);
  res.json({
    message: 'Password reset; previous sessions revoked.'
  });
};
export const uploadEmployeePhoto = async (req, res) => {
  if (String(req.user._id) !== req.params.id && !isHR(req.user)) throw fail(403, 'You can only update your own photo.');
  const user = await User.findById(validId(req.params.id));
  if (!user) throw fail(404, 'Employee not found.');
  const file = saveFile(req.file, {
    photo: true
  });
  user.photo = file.file;
  await user.save();
  res.json(publicUser(user));
};
export const downloadEmployeePhoto = async (req, res) => {
  if (String(req.user._id) !== req.params.id && !isHR(req.user)) throw fail(403, 'Private employee photo.');
  const user = await User.findById(validId(req.params.id));
  return sendPrivateImage(res, user?.photo, {
    download: req.query.download === '1'
  });
};
export const getEmployeeSocialAccounts = async (req, res) => {
  const employeeId = validId(req.params.id);
  if (String(req.user._id) !== employeeId && !isHR(req.user) && !isMonitor(req.user) && req.user.role !== 'Senior Manager' && req.user.role !== 'Social Media Manager') throw fail(403, 'Employee social accounts are private to the assigned employee and management.');
  if (!(await User.exists({
    _id: employeeId
  }))) throw fail(404, 'Employee not found.');
  res.json((await attachEmployeeAccounts([{
    _id: employeeId
  }]))[0].socialAccounts);
};
export const listDepartments = async (req, res) => {
  const [configured, used] = await Promise.all([Department.find().sort({
    name: 1
  }).lean(), User.distinct('department')]);
  const departments = [...new Set([...configured.map(row => row.name), ...used].filter(Boolean))].sort();
  res.json(departments.length ? departments : ['General']);
};
export const createDepartment = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'HR access required.');
  const data = parse(z.object({
    name: z.string().trim().min(2).max(100)
  }).strict(), req.body);
  const row = await Department.findOneAndUpdate({
    key: data.name.toLowerCase()
  }, {
    $setOnInsert: {
      ...data,
      key: data.name.toLowerCase()
    }
  }, {
    upsert: true,
    returnDocument: 'after'
  });
  await audit(req, 'Created department', 'employees', row._id);
  res.status(201).json({
    name: row.name
  });
};
export const createEmployeeBatch = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'HR access required.');
  const data = parse(z.object({
    employees: z.array(employeeSchema).min(1).max(50)
  }).strict(), req.body);
  const emails = data.employees.map(employee => employee.email);
  if (new Set(emails).size !== emails.length) throw fail(400, 'Duplicate email in this batch.');
  if (await User.exists({
    email: {
      $in: emails
    }
  })) throw fail(409, 'An email in this batch already belongs to an employee.');
  const roles = await Role.find().distinct('name');
  const plans = [];
  for (const employee of data.employees) {
    if (!employee.password) throw fail(400, 'Each employee needs an initial password.');
    if (!roles.includes(employee.role)) throw fail(400, 'Choose a valid role for every employee.');
    if (!isAdmin(req.user) && ('attendanceMode' in employee || 'attendanceRadius' in employee || 'shiftStart' in employee || 'shiftEnd' in employee)) throw fail(403, 'Only Super Admin can set attendance location access.');
    if (!isAdmin(req.user) && employee.role !== 'Employee') throw fail(403, 'Only Super Admin can assign privileged roles.');
    if (employee.socialAccounts?.length && !employeeSocialRoles.includes(employee.role)) throw fail(400, 'Employee profile social accounts apply only to Media Person and Social Media Handler roles.');
    if (employee.socialAccounts?.some(account => account._id)) throw fail(400, 'New employees cannot take over existing social accounts.');
    const {
      socialAccounts,
      ...details
    } = employee;
    plans.push({
      details: {
        ...details,
        designation: details.role,
        employeeCode: await nextCode('employee', 'SIT'),
        password: await bcrypt.hash(employee.password, 12)
      },
      accounts: await planEmployeeAccounts(socialAccounts)
    });
  }
  let users;
  await mongoose.connection.transaction(async session => {
    users = [];
    for (const plan of plans) {
      const [user] = await User.create([plan.details], {
        session
      });
      await syncEmployeeAccounts(user, plan.accounts, req.user._id, session);
      users.push(user);
    }
  });
  await audit(req, 'Created employee batch (' + users.length + ')', 'employees', users[0]._id);
  res.status(201).json(await attachEmployeeAccounts(users.map(publicUser)));
};
export const removeEmployeePhoto = async (req, res) => {
  if (String(req.user._id) !== req.params.id && !isHR(req.user)) throw fail(403, 'You can only update your own photo.');
  const user = await User.findById(validId(req.params.id));
  if (!user) throw fail(404, 'Employee not found.');
  await removePrivateFile(user.photo);
  user.photo = undefined;
  await user.save();
  await audit(req, 'Removed profile photo', 'employees', user._id);
  res.json(publicUser(user));
};
export const deleteUnusedEmployee = async (req, res) => {
  if (!isAdmin(req.user)) throw fail(403, 'Only Super Admin can delete unused employee accounts.');
  const data = parse(z.object({
    password: z.string().min(1).max(128)
  }).strict(), req.body);
  const actor = await User.findById(req.user._id).select('+password');
  if (!(await bcrypt.compare(data.password, actor.password))) throw fail(403, 'Login password is incorrect.');
  const target = validId(req.params.id);
  if (target === String(req.user._id)) throw fail(400, 'You cannot delete your own signed-in account.');
  let photo;
  await mongoose.connection.transaction(async session => {
    const user = await User.findById(target).session(session);
    if (!user) throw fail(404, 'Employee not found.');
    if (user.role === 'Super Admin') throw fail(409, 'Archive administrator accounts instead of permanently deleting them.');
    const history = await Record.exists({
      $or: [{
        assignedTo: target
      }, {
        createdBy: target
      }, {
        'data.team': target
      }, {
        'data.escalatedTo': target
      }, {
        'comments.author': target
      }, {
        'attachments.uploadedBy': target
      }, {
        'revisions.author': target
      }, {
        'payments.recordedBy': target
      }, {
        paidBy: target
      }]
    }).session(session);
    if (history || (await Attendance.exists({
      employee: target
    }).session(session)) || (await Leave.exists({
      $or: [{
        employee: target
      }, {
        reviewer: target
      }]
    }).session(session))) throw fail(409, 'This employee has saved work, social accounts or attendance history. Archive the employee to preserve those records.');
    photo = user.photo;
    await Counter.updateOne({
      _id: 'employee'
    }, {
      $addToSet: {
        reservedCodes: {
          $each: [user.employeeCode, ...(user.employeeCodeHistory || [])]
        }
      }
    }, {
      session,
      upsert: true
    });
    await Notification.deleteMany({
      user: target
    }).session(session);
    await User.deleteOne({
      _id: target
    }).session(session);
  });
  await removePrivateFile(photo);
  await audit(req, 'Deleted unused employee account', 'employees', target);
  res.json({
    message: 'Unused employee account deleted. Its employee IDs remain retired.'
  });
};

export const getEmployee = async (req, res) => {
  if (!isHR(req.user) && !isMonitor(req.user) && req.user.role !== 'Senior Manager') throw fail(403, 'Employee directory access required.');
  const employee = await User.findById(validId(req.params.id));
  if (!employee) throw fail(404, 'Employee not found.');
  const data = publicUser(employee);
  if (!isHR(req.user)) for (const key of ['salary','leaveBalance','address','phone','email']) delete data[key];
  res.json((await attachEmployeeAccounts([data]))[0]);
};
