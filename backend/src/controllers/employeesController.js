import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, Role, Counter, nextCode } from '../models/index.js';
import { fail, validId, audit } from '../utils/helpers.js';
import { isAdmin, isHR, isMonitor } from '../middleware/authorization.js';
import { publicUser } from '../utils/session.js';
import { parse, employeeSchema, password } from '../utils/validation.js';
import { saveFile, sendFile } from '../utils/files.js';
export const getEmployeeOptions = async (req, res) => {
  // A minimal directory for assignment selectors; no private personnel data.
  const users = await User.find({
    status: {
      $nin: ['archived', 'terminated']
    }
  }).select('name employeeCode department designation').sort({
    employeeCode: 1
  });
  res.json(users);
};
export const getNextEmployeeCode = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'HR access required.');
  const c = await Counter.findById('employee');
  res.json({
    code: 'EMP' + String((c?.value || 0) + 1).padStart(3, '0')
  });
};
export const listEmployees = async (req, res) => {
  if (!isHR(req.user) && !isMonitor(req.user) && req.user.role !== 'Senior Manager') throw fail(403, 'Employee directory access required.');
  const users = await User.find().sort({
    employeeCode: 1
  }).limit(2000);
  res.json(users.map(u => {
    const data = publicUser(u);
    if (!isHR(req.user)) {
      delete data.salary;
      delete data.leaveBalance;
      delete data.address;
      delete data.phone;
      delete data.email;
    }
    return data;
  }));
};
export const createEmployee = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'Only HR and Super Admin can create employees.');
  const data = parse(employeeSchema, req.body);
  if (!data.password) throw fail(400, 'An initial password of at least 12 characters is required.');
  if (!(await Role.exists({
    name: data.role
  }))) throw fail(400, 'Choose a valid role.');
  if (!isAdmin(req.user) && data.role !== 'Employee') throw fail(403, 'Only Super Admin can assign privileged roles.');
  const user = await User.create({
    ...data,
    password: await bcrypt.hash(data.password, 12),
    employeeCode: await nextCode('employee', 'EMP')
  });
  await audit(req, 'Created employee', 'employees', user._id);
  res.status(201).json(publicUser(user));
};
export const updateEmployee = async (req, res) => {
  if (!isHR(req.user)) throw fail(403, 'HR access required.');
  const user = await User.findById(validId(req.params.id));
  if (!user) throw fail(404, 'Employee not found.');
  const data = parse(employeeSchema.omit({
    password: true
  }).partial(), req.body);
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
  Object.assign(user, data);
  if (data.role || ['archived', 'terminated'].includes(data.status)) user.tokenVersion += 1;
  await user.save();
  await audit(req, 'Updated employee', 'employees', user._id);
  res.json(publicUser(user));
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
  return sendFile(res, user?.photo);
};
