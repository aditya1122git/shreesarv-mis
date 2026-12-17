import { User, Counter } from '../models/index.js';
import { fail } from './helpers.js';
// Call inside the user's save transaction; identifiers stay tied to the same MongoDB user.
export async function applyEmployeeIdentity(user, changes, session) {
  if (changes.employeeCode && changes.employeeCode !== user.employeeCode) {
    if (await Counter.exists({
      _id: 'employee',
      reservedCodes: changes.employeeCode
    }).session(session)) throw fail(409, 'This employee ID was retired and cannot be reused.');
    const conflict = await User.exists({
      _id: {
        $ne: user._id
      },
      $or: [{
        employeeCode: changes.employeeCode
      }, {
        employeeCodeHistory: changes.employeeCode
      }]
    }).session(session);
    if (conflict) throw fail(409, 'This employee ID is already used or reserved by another employee.');
    user.employeeCodeHistory = [...new Set([...(user.employeeCodeHistory || []), user.employeeCode])];
    await Counter.updateOne({
      _id: 'employee'
    }, {
      $max: {
        value: Number(changes.employeeCode.slice(3))
      }
    }, {
      upsert: true,
      session
    });
  }
  if (changes.email && changes.email !== user.email && (await User.exists({
    _id: {
      $ne: user._id
    },
    email: changes.email
  }).session(session))) throw fail(409, 'This email is already registered to another employee.');
}
