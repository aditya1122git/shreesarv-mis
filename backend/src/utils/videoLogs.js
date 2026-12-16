import { Record, User } from '../models/index.js';
import { canManage } from '../middleware/authorization.js';
import { fail, today, validId } from './helpers.js';
export async function prepareVideoLog(req, input, existing) {
  const data = {
      ...input
    },
    manager = canManage(req.user, 'video-projects');
  const owner = data.assignedTo || String(existing?.assignedTo || req.user._id);
  if (!manager && owner !== String(req.user._id)) throw fail(403, 'You can only enter your own editor logs.');
  if (!manager && data.qualityRating !== undefined) throw fail(403, 'Only a manager can set quality ratings.');
  if (!(await User.exists({
    _id: validId(owner),
    status: {
      $nin: ['archived', 'terminated']
    }
  }))) throw fail(400, 'Choose an active editor.');
  const reference = data.videoProject || existing?.data.videoProject;
  if (reference) {
    const project = await Record.findOne({
      _id: validId(reference),
      module: 'video-projects',
      archived: false
    });
    if (!project || String(project.assignedTo) !== owner) throw fail(400, 'Choose a video project assigned to this editor.');
  }
  return {
    ...data,
    assignedTo: owner,
    entryDate: data.entryDate || existing?.data.entryDate || today()
  };
}
