import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { isAdmin } from '../middleware/authorization.js';
import { applyEmployeeIdentity } from '../utils/employeeIdentity.js';
import { z } from 'zod';
import { User, Role } from '../models/index.js';
import { fail, audit } from '../utils/helpers.js';
import { session, publicUser, sessionCookie } from '../utils/session.js';
import { parse, password, employeeCodeSchema } from '../utils/validation.js';
import { verifyCaptcha } from '../utils/captcha.js';
export const signIn = async (req, res) => {
  const data = parse(z.object({
    identifier: z.string().trim().min(1).max(200),
    password: z.string().min(1).max(128),
    captchaId: z.string().regex(/^[a-f0-9]{48}$/),
    captchaAnswer: z.string().trim().min(1).max(12)
  }).strict(), req.body);
  await verifyCaptcha(req, res, data.captchaId, data.captchaAnswer);
  const user = await User.findOne({
    $or: [{
      employeeCode: data.identifier.toUpperCase()
    }, {
      email: data.identifier.toLowerCase()
    }]
  }).select('+password');
  const valid = await bcrypt.compare(data.password, user?.password || '$2b$12$C6UzMDM.H6dfI/f/IKcEe.9Z9ZP2YcFQNjQJrW8qZzKfQgV7bG9uW');
  if (!user || !valid || ['archived', 'terminated'].includes(user.status)) throw fail(401, 'Employee ID or password is incorrect.');
  const role = await Role.findOne({
    name: user.role
  });
  user.access = {
    read: role?.read || [],
    write: role?.write || [],
    manage: role?.manage || []
  };
  req.user = user;
  await audit(req, 'Signed in', 'auth', user._id);
  session(req, res, user);
  res.json(publicUser(user));
};
export const getCurrentUser = (req, res) => res.json(publicUser(req.user));
export const signOut = async (req, res) => {
  await User.updateOne({
    _id: req.user._id
  }, {
    $inc: {
      tokenVersion: 1
    }
  });
  res.clearCookie(sessionCookie(req), {
    path: '/'
  });
  res.json({
    message: 'Signed out.'
  });
};
export const updateProfile = async (req, res) => {
  const shape = {
    name: z.string().trim().min(2).max(120),
    phone: z.string().max(30),
    address: z.string().max(500)
  };
  if (isAdmin(req.user)) {
    shape.designation = z.string().trim().max(100).optional();
    shape.employeeCode = employeeCodeSchema.optional();
    shape.email = z.email().toLowerCase().optional();
  }
  const data = parse(z.object(shape).strict(), req.body);
  await mongoose.connection.transaction(async session => {
    await applyEmployeeIdentity(req.user, data, session);
    Object.assign(req.user, data);
    await req.user.save({
      session
    });
  });
  await audit(req, 'Updated profile', 'employees', req.user._id);
  res.json(publicUser(req.user));
};
export const changePassword = async (req, res) => {
  const data = parse(z.object({
    currentPassword: z.string().max(128),
    newPassword: password
  }), req.body);
  const user = await User.findById(req.user._id).select('+password');
  if (!(await bcrypt.compare(data.currentPassword, user.password))) throw fail(400, 'Current password is incorrect.');
  user.password = await bcrypt.hash(data.newPassword, 12);
  user.tokenVersion += 1;
  await user.save();
  await audit(req, 'Changed password', 'auth', user._id);
  session(req, res, user);
  res.json({
    message: 'Password updated.'
  });
};
