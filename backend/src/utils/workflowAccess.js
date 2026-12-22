import { removeOfficeNames } from './geofence.js';
import { Role, User } from '../models/index.js';
export async function upgradeWorkflowAccess() {
  await removeOfficeNames();
  await User.updateMany({
    $and: [{
      shiftStart: {
        $in: [null, '09:30']
      }
    }, {
      shiftEnd: {
        $in: [null, '']
      }
    }]
  }, {
    $set: {
      shiftStart: '10:00',
      shiftEnd: '18:00'
    }
  });
  await Role.updateOne({
    name: 'Media Person',
    workflowVersion: {
      $ne: 1
    }
  }, {
    $addToSet: {
      read: {
        $each: ['social-accounts', 'facebook-pages', 'social-metrics']
      },
      write: 'social-metrics'
    },
    $set: {
      workflowVersion: 1
    }
  });
}
