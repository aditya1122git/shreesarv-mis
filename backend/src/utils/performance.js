import { Record, Attendance } from '../models/index.js';
import { canRead, scope, isHR } from '../middleware/authorization.js';
export async function preparePerformanceReview(req, data, existing) {
  if (data.qualityRating === undefined) return data;
  const person = data.assignedTo || String(existing?.assignedTo || ''),
    month = data.month || existing?.data.month;
  if (!person || !month) return data;
  const result = {
    ...data,
    quality: data.qualityRating * 20
  };
  for (const [module, key] of [['tasks', 'taskScore'], ['video-projects', 'videoScore'], ['projects', 'projectScore'], ['social-posts', 'socialScore']]) {
    if (!canRead(req.user, module)) continue;
    const rows = await Record.find({
      module,
      archived: false,
      $and: [scope(req.user, module), {
        $or: [{
          assignedTo: person
        }, {
          'data.team': person
        }]
      }]
    }).select('data.status data.progress').lean();
    if (rows.length) result[key] = Math.round(rows.filter(row => ['completed', 'approved', 'published', 'delivered'].includes(row.data.status)).length / rows.length * 100);
  }
  if (isHR(req.user)) {
    const days = await Attendance.find({
      employee: person,
      date: {
        $gte: month + '-01',
        $lte: month + '-31'
      }
    }).select('status').lean();
    if (days.length) result.attendanceScore = Math.round(days.reduce((sum, row) => sum + (['present', 'late'].includes(row.status) ? 1 : row.status === 'half_day' ? .5 : 0), 0) / days.length * 100);
  }
  return result;
}
