import { Role } from '../models/index.js';
export async function upgradeWorkflowAccess() {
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
