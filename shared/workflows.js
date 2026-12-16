export const dailyReportCounters = {
  social: [['postsCreated', 'Posts created'], ['postsPublished', 'Posts published']],
  video: [['videosReceived', 'Videos received'], ['videosEdited', 'Videos edited'], ['videosDelivered', 'Videos delivered']],
  general: [['tasksCompleted', 'Tasks completed']]
};
export const reportKind = role => role === 'Video Editor' ? 'video' : ['Social Media Handler', 'Social Media Manager'].includes(role) ? 'social' : 'general';
export const workCounters = ['tasksCompleted', 'postsCreated', 'postsPublished', 'videosCompleted', 'videosReceived', 'videosEdited', 'videosDelivered'];
