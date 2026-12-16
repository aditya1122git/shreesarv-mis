import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
export function session(req, res, user) {
  res.cookie('mis_session', jwt.sign({
    v: user.tokenVersion
  }, config.secret, {
    subject: String(user._id),
    expiresIn: '8h',
    algorithm: 'HS256'
  }), {
    httpOnly: true,
    sameSite: 'strict',
    secure: Boolean(req.secure),
    maxAge: 8 * 60 * 60 * 1000,
    path: '/'
  });
}
export function publicUser(user) {
  const u = user.toObject();
  delete u.password;
  delete u.employeeCodeHistory;
  delete u.tokenVersion;
  return {
    ...u,
    access: user.access
  };
}
