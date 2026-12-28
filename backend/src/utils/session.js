import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { fail } from './helpers.js';
// This selector is not a credential. The JWT remains in a private HttpOnly cookie.
export function tabScope(req) {
  const header = req.get('X-MIS-Tab');
  const query = req.query.__misTab;
  if (query !== undefined && !['GET', 'HEAD'].includes(req.method)) throw fail(400, 'Invalid tab session.');
  if (header !== undefined && query !== undefined && header !== query) throw fail(400, 'Conflicting tab session.');
  const scope = header ?? query;
  if (scope === undefined) return '';
  if (typeof scope !== 'string' || !/^[a-f0-9]{32}$/.test(scope)) throw fail(400, 'Invalid tab session.');
  return scope;
}
export function sessionCookie(req, prefix = 'mis_session') {
  const scope = tabScope(req);
  return scope ? prefix + '_' + scope : prefix;
}
export function session(req, res, user) {
  res.cookie(sessionCookie(req), jwt.sign({
    tab: tabScope(req),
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
