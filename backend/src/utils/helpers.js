import mongoose from 'mongoose';
import { Audit } from '../models/index.js';
export const fail = (status, message) => Object.assign(new Error(message), {
  status
});
export const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export function validId(id) {
  if (!mongoose.isValidObjectId(id)) throw fail(400, 'Invalid record ID.');
  return id;
}
export const today = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}).format(new Date());
export async function audit(req, action, module, recordId = '') {
  await Audit.create({
    actor: req.user?._id,
    name: req.user?.name || 'Unknown',
    action,
    module,
    recordId: String(recordId),
    ip: req.ip
  });
}
