import { modules } from '../../../shared/modules.js';
import { fail } from '../utils/helpers.js';
export const isAdmin = u => u.role === 'Super Admin';
export const isHR = u => ['Super Admin', 'HR Manager'].includes(u.role);
export const isMonitor = u => u.role === 'Administration';
export const isSocialEmployee = u => ['Social Media Handler', 'Media Person'].includes(u.role);
const ownSocialModules = ['facebook-pages', 'social-accounts', 'social-metrics', 'social-posts'];
export const canManage = (u, module) => isAdmin(u) || !(isSocialEmployee(u) && ownSocialModules.includes(module)) && u.access.manage.includes(module === 'video-logs' ? 'video-projects' : module);
export const canRead = (u, module) => module === 'social-accounts' && ['Media Person', 'Social Media Handler'].includes(u.role) || isAdmin(u) || u.access.read.includes(module === 'video-logs' ? 'video-projects' : module);
export const canWrite = (u, module) => !isMonitor(u) && (module === 'social-accounts' && ['Media Person', 'Social Media Handler'].includes(u.role) || isAdmin(u) || u.access.write.includes(module === 'video-logs' ? 'video-projects' : module));
export function scope(user, module) {
  if (isSocialEmployee(user) && module === 'facebook-pages') return {
    $and: [{$or: [{assignedTo: user._id}, {assignedTo: null, createdBy: user._id}]}]
  };
  if (isAdmin(user) || canManage(user, module) || isMonitor(user) || module === 'announcements') return {};
  return {
    $or: [{
      assignedTo: user._id
    }, {
      createdBy: user._id
    }, {
      'data.team': String(user._id)
    }]
  };
}
export function authorizeRecordModule(req, res, next) {
  const key = req.params.module;
  if (!Object.hasOwn(modules, key)) return next(fail(404, 'Module not found.'));
  if (!canRead(req.user, key)) return next(fail(403, 'You do not have access to this module.'));
  if (req.method !== 'GET' && !canWrite(req.user, key)) return next(fail(403, 'You have read-only access to this module.'));
  req.module = key;
  next();
}
export function requireAttendanceAccess(req, res, next) {
  if (isMonitor(req.user)) return next(fail(403, 'Administration has access to work monitoring only.'));
  next();
}
