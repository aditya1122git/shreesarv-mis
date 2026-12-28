import jwt from 'jsonwebtoken';
import { sessionCookie, tabScope } from '../utils/session.js';
import { config } from '../config/index.js';
import { User, Role } from '../models/index.js';
import { wrap, fail } from '../utils/helpers.js';
export const authenticate = wrap(async (req, res, next) => {
  let payload;
  const scope = tabScope(req), cookie = sessionCookie(req);
  try {
    payload = jwt.verify(req.cookies[cookie] || '', config.secret, {
      algorithms: ['HS256']
    });
  } catch {
    throw fail(401, 'Please sign in to continue.');
  }
  if ((payload.tab || '') !== scope) throw fail(401, 'Please sign in to continue.');
  const user = await User.findById(payload.sub);
  if (!user || ['archived', 'terminated'].includes(user.status) || user.tokenVersion !== payload.v) throw fail(401, 'Your session has expired. Please sign in again.');
  const role = await Role.findOne({
    name: user.role
  });
  user.access = {
    read: role?.read || [],
    write: role?.write || [],
    manage: role?.manage || []
  };
  req.user = user;
  next();
});
