// Form definitions shared by the React interface and Express validators.
const f = (key, label, type = 'text', extra = {}) => ({
  key,
  label,
  type,
  ...extra
});
const title = (label = 'Title') => f('title', label, 'text', {
  required: true
});
const status = options => f('status', 'Status', 'select', {
  options,
  required: true
});
const date = (key = 'deadline', label = 'Deadline') => f(key, label, 'date');
const notes = () => f('description', 'Description', 'textarea');
const employee = () => f('assignedTo', 'Assigned employee', 'relation', {
  relation: 'employees'
});
const client = () => f('client', 'Client', 'relation', {
  relation: 'clients'
});
const project = () => f('project', 'Project', 'relation', {
  relation: 'projects'
});
const priority = () => f('priority', 'Priority', 'select', {
  options: ['low', 'medium', 'high', 'urgent'],
  required: true
});
const num = (key, label, max) => f(key, label, 'number', {
  min: 0,
  ...(max === undefined ? {} : {
    max
  })
});
export const shortNoteLimit = 100;
export const socialPlatforms = ['Facebook', 'Instagram', 'X', 'YouTube'];
export const socialStoryPlatforms = ['Facebook', 'Instagram'];
const platform = () => f('platform', 'Platform', 'select', {
  options: socialPlatforms,
  required: true
});
export const modules = {
  tasks: {
    label: 'Tasks',
    singular: 'Task',
    icon: 'list-check',
    group: 'Workspace',
    fields: [title(), notes(), employee(), project(), priority(), status(['pending', 'in_progress', 'under_review', 'completed']), num('progress', 'Progress (%)', 100), date()]
  },
  projects: {
    label: 'Projects',
    singular: 'Project',
    icon: 'folder-open',
    group: 'Workspace',
    fields: [title('Project name'), notes(), client(), employee(), status(['active', 'on_hold', 'completed', 'cancelled']), num('progress', 'Progress (%)', 100), num('budget', 'Budget (INR)'), date('startDate', 'Start date'), date()]
  },
  clients: {
    label: 'Clients & CRM',
    singular: 'Client',
    icon: 'building',
    group: 'Business',
    fields: [title('Company name'), f('contactPerson', 'Contact person'), f('email', 'Email', 'email'), f('phone', 'Phone'), f('industry', 'Industry'), status(['lead', 'active', 'inactive']), notes()]
  },
  'social-accounts': {
    label: 'Social accounts',
    singular: 'Social account',
    icon: 'share-nodes',
    group: 'Media studio',
    fields: [title('Account name'), platform(), f('username', 'Username'), f('url', 'Profile URL', 'url'), employee(), client(), num('followers', 'Followers'), status(['active', 'inactive'])]
  },
  'facebook-pages': {
    label: 'Facebook Pages',
    singular: 'Facebook Page',
    icon: 'flag',
    group: 'Media studio',
    fields: [title('Page name'), f('pageId', 'Facebook Page ID'), f('url', 'Page URL', 'url'), client(), employee(), status(['active', 'inactive']), notes()]
  },
  'social-posts': {
    label: 'Content calendar',
    singular: 'Content entry',
    icon: 'calendar-days',
    group: 'Media studio',
    fields: [title(), platform(), f('account', 'Account', 'relation', {
      relation: 'social-accounts'
    }), f('page', 'Facebook Page', 'relation', {
      relation: 'facebook-pages'
    }), f('content', 'Caption / content', 'textarea'), f('campaign', 'Campaign'), employee(), date('scheduledDate', 'Publish date'), status(['draft', 'scheduled', 'published', 'cancelled']), f('url', 'Published URL', 'url')]
  },
  'social-metrics': {
    label: 'Daily social data',
    singular: 'Daily social metric',
    icon: 'chart-line',
    group: 'Media studio',
    fields: [title('Account name'), platform(), employee(), date('entryDate', 'Entry date'), ...['posts', 'followers', 'likes', 'comments', 'shares', 'reach'].map(k => num(k, k[0].toUpperCase() + k.slice(1)))]
  },
  'video-projects': {
    label: 'Video production',
    singular: 'Video project',
    icon: 'film',
    group: 'Media studio',
    fields: [title(), notes(), client(), employee(), project(), status(['pending', 'editing', 'under_review', 'revision', 'delivered']), num('progress', 'Progress (%)', 100), date(), f('deliveryUrl', 'Delivery URL', 'url')]
  },
  'media-reports': {
    label: 'Media & reporters',
    singular: 'Media report',
    icon: 'newspaper',
    group: 'Media studio',
    fields: [title('Headline'), f('category', 'Beat / category', 'select', {
      options: ['news', 'interview', 'event', 'field_report', 'article']
    }), f('location', 'Location'), notes(), employee(), client(), date('reportDate', 'Report date'), f('url', 'Media URL', 'url'), status(['draft', 'submitted', 'approved', 'revision'])]
  },
  'work-reports': {
    label: 'Daily work reports',
    singular: 'Work report',
    icon: 'file-lines',
    group: 'Workspace',
    fields: [title('Summary'), date('reportDate', 'Report date'), num('tasksCompleted', 'Tasks completed'), num('postsCreated', 'Posts created'), f('description', 'Work details', 'textarea'), f('blockers', 'Blockers', 'textarea'), f('nextPlan', 'Next day plan', 'textarea')]
  },
  tickets: {
    label: 'IT support',
    singular: 'Support ticket',
    icon: 'headset',
    group: 'Workspace',
    fields: [title(), notes(), priority(), employee(), status(['open', 'in_progress', 'escalated', 'resolved', 'closed']), f('resolution', 'Resolution notes', 'textarea')]
  },
  contracts: {
    label: 'Contracts & quotations',
    singular: 'Contract / quotation',
    icon: 'file-signature',
    group: 'Business',
    fields: [title(), client(), f('kind', 'Type', 'select', {
      options: ['quotation', 'contract']
    }), num('amount', 'Value (INR)'), date('validUntil', 'Valid until'), status(['draft', 'sent', 'accepted', 'expired']), notes()]
  },
  communications: {
    label: 'Client communications',
    singular: 'Communication',
    icon: 'comments',
    group: 'Business',
    fields: [title('Subject'), client(), f('channel', 'Channel', 'select', {
      options: ['call', 'email', 'meeting', 'note']
    }), date('contactDate', 'Contact date'), notes()]
  },
  invoices: {
    label: 'Invoices',
    singular: 'Invoice',
    icon: 'file-invoice-dollar',
    group: 'Finance',
    fields: [title('Invoice description'), client(), num('amount', 'Invoice total (INR)'), date('issuedDate', 'Issued date'), date('dueDate', 'Due date'), status(['draft', 'sent', 'cancelled']), notes()]
  },
  expenses: {
    label: 'Expenses',
    singular: 'Expense',
    icon: 'wallet',
    group: 'Finance',
    fields: [title(), f('category', 'Category', 'select', {
      options: ['infrastructure', 'software', 'travel', 'marketing', 'utilities', 'other']
    }), num('amount', 'Amount (INR)'), f('vendor', 'Vendor'), date('expenseDate', 'Expense date'), notes()]
  },
  salaries: {
    label: 'Payroll',
    singular: 'Salary record',
    icon: 'money-check-dollar',
    group: 'Finance',
    fields: [title('Payroll description'), f('assignedTo', 'Employee', 'relation', {
      relation: 'employees',
      required: true
    }), f('month', 'Payroll month', 'month', {
      required: true
    }), num('basic', 'Basic salary (INR)'), num('allowances', 'Allowances (INR)'), num('deductions', 'Deductions (INR)')]
  },
  performance: {
    label: 'Performance',
    singular: 'Performance review',
    icon: 'award',
    group: 'People',
    fields: [title('Review title'), f('assignedTo', 'Employee', 'relation', {
      relation: 'employees',
      required: true
    }), f('month', 'Review month', 'month', {
      required: true
    }), num('quality', 'Quality score', 100), num('delivery', 'Delivery score', 100), num('teamwork', 'Teamwork score', 100), notes()]
  },
  announcements: {
    label: 'Announcements',
    singular: 'Announcement',
    icon: 'bullhorn',
    group: 'Workspace',
    fields: [title(), notes(), date('expiresAt', 'Expires on')]
  }
};
// Legacy workflow fields extend the current forms without renaming stored fields.
modules.clients.fields.push(f('address', 'Office / billing address', 'textarea'));
modules.projects.fields.push(f('team', 'Project team', 'multirelation', {
  relation: 'employees'
}));
modules['facebook-pages'].fields.push(f('category', 'Page category'), num('followers', 'Followers'), num('likes', 'Page likes'), f('team', 'Additional handlers', 'multirelation', {
  relation: 'employees'
}));
modules['social-posts'].fields.push(f('activityType', 'Content type', 'select', {
  options: ['post', 'reel', 'story', 'video', 'carousel', 'live']
}), f('scheduledTime', 'Publish time (IST)', 'time'), ...['likes', 'comments', 'shares', 'reach'].map(k => num(k, k[0].toUpperCase() + k.slice(1))));
modules['social-posts'].fields.find(field => field.key === 'status').options.push('submitted', 'under_review', 'approved', 'rejected');
modules['social-metrics'].fields.push(num('engagements', 'Engagements'), f('account', 'Saved account', 'relation', {
  relation: 'social-accounts'
}), f('page', 'Facebook Page', 'relation', {
  relation: 'facebook-pages'
}), f('username', 'Username / handle'), f('url', 'Official profile URL', 'url'), f('description', 'Daily work notes', 'textarea', {max: shortNoteLimit}));
modules['video-projects'].fields.push(f('clientName', 'Client name (if not registered)'), f('deliveryStatus', 'Delivery status', 'select', {
  options: ['not_delivered', 'ready_for_review', 'delivered']
}));
modules['video-projects'].fields.find(field => field.key === 'status').options.push('in_progress', 'completed', 'revision_required', 'approved');
modules['media-reports'].fields.push(f('reporterName', 'Reporter / correspondent name'), f('mediaType', 'Media format', 'select', {
  options: ['article', 'video', 'photo', 'audio', 'press_release', 'multimedia']
}), num('views', 'Recorded views / reach'), f('editorialNotes', 'Editorial notes', 'textarea'));
modules['media-reports'].fields.find(field => field.key === 'category').options.push('news_story', 'press_release', 'event_coverage', 'investigative', 'social_bulletin');
modules['media-reports'].fields.find(field => field.key === 'status').options.push('under_review', 'published', 'rejected');
modules['work-reports'].fields.push(num('postsPublished', 'Posts published'), num('videosCompleted', 'Videos / edits completed'), num('videosReceived', 'Videos received'), num('videosEdited', 'Videos edited'), num('videosDelivered', 'Videos delivered'));
modules.expenses.fields.find(field => field.key === 'category').options.push('payroll', 'office');
modules['social-posts'].fields.find(field => field.key === 'status').options.push('failed');
modules['social-posts'].fields.find(field => field.key === 'activityType').options.push('photo');
modules.tickets.fields.push(f('category', 'Issue category', 'select', {
  options: ['hardware', 'software', 'network', 'access', 'other']
}), f('escalatedTo', 'Escalated to', 'relation', {
  relation: 'employees'
}));
modules.performance.fields.push(...[['taskScore', 'Task completion'], ['attendanceScore', 'Attendance'], ['projectScore', 'Project delivery'], ['videoScore', 'Video editing'], ['socialScore', 'Social media']].map(([key, label]) => num(key, label + ' score', 100)));
modules.invoices.fields.push(num('subtotal', 'Subtotal (INR)'), num('tax', 'Tax (INR)'));
modules['social-metrics'].fields.push(num('followersGained', 'Followers gained'));
modules['work-reports'].fields.push(employee());
modules.contracts.fields.push(f('referenceNumber', 'Reference number'));
modules['social-accounts'].fields.push(f('description', 'Notes', 'textarea'));
modules['social-posts'].fields.push(num('engagements', 'Engagements'), num('clicks', 'Clicks'));
modules['social-posts'].fields.find(field => field.key === 'activityType').options.push('campaign', 'thread');
modules.tasks.fields.find(field => field.key === 'status').options.push('rejected');
modules.projects.fields.find(field => field.key === 'status').options.push('planning');
modules['video-projects'].fields.find(field => field.key === 'status').options.push('assigned', 'editing_completed');
modules.tickets.fields.find(field => field.key === 'priority').options.push('critical');
modules.performance.fields.push(num('qualityRating', 'Manager quality rating (0 to 5)', 5));
// Shared report definitions belong with the module form definitions.
export const dailyReportCounters = {
  social: [['postsCreated', 'Posts created'], ['postsPublished', 'Posts published']],
  video: [['videosReceived', 'Videos received'], ['videosEdited', 'Videos edited'], ['videosDelivered', 'Videos delivered']],
  general: [['tasksCompleted', 'Tasks completed']]
};
export const reportKind = role => role === 'Video Editor' ? 'video' : ['Social Media Handler', 'Social Media Manager'].includes(role) ? 'social' : 'general';
export const workCounters = ['tasksCompleted', 'postsCreated', 'postsPublished', 'videosCompleted', 'videosReceived', 'videosEdited', 'videosDelivered'];
export const videoTypes = ['Reel / Short', 'Long Form / YouTube', 'Ad / Promo', 'News / Media Package', 'Motion Graphics', 'Event Highlight', 'Thumbnail & Cut'];
export const videoPlatforms = ['Multi-Platform', 'Instagram / FB Reel', 'Facebook', 'X (Twitter)', 'Client Website / TV'];
export const videoEditorFields = ['status', 'progress', 'deliveryUrl', 'deliveryStatus', 'videoType', 'platform', 'duration', 'rawVideoUrl', 'editedVideoUrl', 'revisionCount', 'editorNotes'];
modules['video-projects'].fields.push(f('videoType', 'Video type', 'select', {
  options: videoTypes
}), f('platform', 'Target platform', 'select', {
  options: videoPlatforms
}), date('assignedDate', 'Assigned date'), f('duration', 'Duration (01:30 or 45s)'), f('rawVideoUrl', 'Raw footage / Drive URL', 'url'), f('editedVideoUrl', 'Edited video URL', 'url'), num('revisionCount', 'Revisions count'), num('qualityRating', 'Quality rating (0 to 5)', 5), f('reviewComments', 'Review / client comments', 'textarea'), f('editorNotes', 'Editor notes / output summary', 'textarea'));
modules['video-logs'] = {
  label: 'Daily editor logs',
  singular: 'Editor daily log',
  icon: 'clapperboard',
  group: 'Media studio',
  internal: true,
  fields: [title('Video / project title'), employee(), f('videoProject', 'Existing video project (optional)', 'relation', {
    relation: 'video-projects'
  }), date('entryDate', 'Work / log date'), f('clientName', 'Client / brand'), f('videoType', 'Video type', 'select', {
    options: videoTypes
  }), f('platform', 'Target platform', 'select', {
    options: videoPlatforms
  }), status(['assigned', 'pending', 'in_progress', 'editing_completed', 'under_review', 'revision_required', 'completed', 'delivered']), num('videosReceived', 'Videos assigned / received'), num('videosEdited', 'Videos edited'), num('videosDelivered', 'Videos delivered'), num('revisionsDone', 'Revisions done'), num('editingHours', 'Editing hours', 24), f('duration', 'Video duration'), f('rawVideoUrl', 'Raw footage URL', 'url'), f('editedVideoUrl', 'Edited output URL', 'url'), num('qualityRating', 'Quality rating (0 to 5)', 5), f('description', 'Editing work summary', 'textarea', {
    required: true
  }), f('issues', 'Issues / review notes', 'textarea')]
};
modules['social-metrics'].fields.push(num('views', 'Views'), num('quotes', 'Quotes'), num('reposts', 'Reposts'));
modules['facebook-pages'].fields.push(f('username', 'Page handle / username'), f('clientName', 'Client / brand name'), f('location', 'Location / city'), f('websiteUrl', 'Website URL', 'url'), f('contactEmail', 'Contact email', 'email'), f('contactPhone', 'Contact phone'), f('language', 'Page language'), num('engagementRate', 'Engagement (%)', 100), f('verified', 'Verified Page (manual record)', 'checkbox'), f('bio', 'About / Page bio', 'textarea'));
modules['media-reports'].fields.find(field => field.key === 'title').label = 'Topic / story headline';
modules['media-reports'].fields.push(num('videosDelivered', 'Total videos delivered'), f('socialChannels', 'Social media coverage', 'socialchannels'));
modules['video-logs'].fields.find(field => field.key === 'status').allowSelfReported = true;
export const employeeSocialRoles = ['Media Person', 'Social Media Handler'];
export const roleNames = ['Super Admin', 'Administration', 'Senior Manager', 'HR Manager', 'IT Manager', 'Project Manager', 'Social Media Manager', 'Social Media Handler', 'Media Person', 'Video Editor', 'Employee', 'Accountant'];
export const recordPrefixes = {
  'video-logs': 'VLG-',
  tasks: 'TSK-',
  projects: 'PRJ-',
  clients: 'CLI-',
  'social-accounts': 'SOC-',
  'facebook-pages': 'FB-',
  'social-posts': 'POST-',
  'social-metrics': 'MET-',
  'video-projects': 'VID-',
  'media-reports': 'MED-',
  'work-reports': 'WRK-',
  tickets: 'TKT-',
  contracts: 'CON-',
  communications: 'COM-',
  invoices: 'INV-',
  expenses: 'EXP-',
  salaries: 'SAL-',
  performance: 'PRF-',
  announcements: 'ANN-'
};
const all = Object.keys(modules).filter(key => !modules[key].internal);
export const defaultAccess = {
  'Super Admin': {
    read: all,
    write: all,
    manage: all
  },
  Administration: {
    read: ['tasks', 'projects', 'work-reports', 'performance'],
    write: [],
    manage: []
  },
  'Senior Manager': {
    read: all.filter(k => !['salaries', 'expenses', 'invoices'].includes(k)),
    write: ['tasks', 'projects', 'social-posts', 'work-reports', 'announcements', 'performance', 'media-reports', 'video-projects'],
    manage: ['tasks', 'projects', 'social-posts', 'work-reports', 'performance', 'media-reports', 'video-projects']
  },
  'HR Manager': {
    read: ['performance', 'work-reports', 'announcements', 'salaries', 'tasks', 'projects'],
    write: ['performance', 'announcements', 'work-reports'],
    manage: ['performance']
  },
  'IT Manager': {
    read: ['tickets', 'tasks', 'projects', 'announcements', 'work-reports'],
    write: ['tickets', 'tasks', 'work-reports'],
    manage: ['tickets']
  },
  'Project Manager': {
    read: ['tasks', 'projects', 'clients', 'work-reports', 'announcements'],
    write: ['tasks', 'projects', 'work-reports'],
    manage: ['tasks', 'projects']
  },
  'Social Media Manager': {
    read: ['social-accounts', 'facebook-pages', 'social-posts', 'social-metrics', 'tasks', 'projects', 'work-reports', 'announcements'],
    write: ['social-accounts', 'facebook-pages', 'social-posts', 'social-metrics', 'work-reports'],
    manage: ['social-accounts', 'facebook-pages', 'social-posts', 'social-metrics']
  },
  'Social Media Handler': {
    read: ['social-accounts', 'facebook-pages', 'social-posts', 'social-metrics', 'tasks', 'work-reports', 'announcements'],
    write: ['social-posts', 'social-metrics', 'work-reports', 'tasks'],
    manage: []
  },
  'Media Person': {
    read: ['media-reports', 'social-accounts', 'facebook-pages', 'social-metrics', 'tasks', 'projects', 'work-reports', 'announcements'],
    write: ['media-reports', 'social-metrics', 'tasks', 'work-reports'],
    manage: []
  },
  'Video Editor': {
    read: ['video-projects', 'tasks', 'projects', 'work-reports', 'announcements'],
    write: ['video-projects', 'tasks', 'work-reports'],
    manage: []
  },
  Employee: {
    read: ['tasks', 'projects', 'tickets', 'work-reports', 'announcements', 'performance'],
    write: ['tasks', 'tickets', 'work-reports'],
    manage: []
  },
  Accountant: {
    read: ['invoices', 'expenses', 'salaries', 'clients', 'contracts', 'communications', 'announcements', 'work-reports'],
    write: ['invoices', 'expenses', 'salaries', 'clients', 'contracts', 'communications', 'work-reports'],
    manage: ['invoices', 'expenses', 'salaries', 'clients', 'contracts', 'communications']
  }
};
export function socialProfileUrl(platform, username, url) {
  if (url && /^https?:\/\//i.test(url)) return url;
  const handle = String(username || '').trim().replace(/^@+/, '');
  if (!handle) return '';
  const base = {
    Facebook: 'https://www.facebook.com/',
    Instagram: 'https://www.instagram.com/',
    X: 'https://x.com/',
    YouTube: 'https://www.youtube.com/@'
  }[platform];
  return base ? base + encodeURIComponent(handle) : '';
}

// Attendance clock helpers are shared by the API, exports and live interface.
export function attendanceHours(row, now = Date.now()) {
  if (row?.checkIn && !row.checkOut && !row.manual) return Math.round(Math.max(0, Number(now) - new Date(row.checkIn).getTime()) / 3600000 * 100) / 100;
  return Number(row?.hours) || 0;
}
export function attendanceDuration(minutes) {
  const total = Math.max(0, Math.floor(Number(minutes) || 0)),
    hours = Math.floor(total / 60),
    rest = total % 60;
  return hours ? hours + ' Hour' + (rest ? ' ' + rest + ' Min' : '') : total + ' Min';
}
export function attendanceLateMinutes(instant, shiftStart = '10:00', shiftEnd = '') {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(new Date(instant)).split(':').map(Number);
  const toMinutes = value => value.split(':').map(Number).reduce((h, m) => h * 60 + m);
  let current = parts[0] * 60 + parts[1],
    start = toMinutes(shiftStart);
  if (shiftEnd && toMinutes(shiftEnd) < start && current <= toMinutes(shiftEnd)) current += 1440;
  return Math.max(0, current - start);
}
export function attendanceOvertimeMinutes(row, now = Date.now()) {
  if (!row?.checkIn || row.manual) return 0;
  const start = row.shiftStart || '10:00',
    end = row.shiftEnd || '18:00';
  const day = row.date || new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(row.checkIn));
  let shiftEnd = new Date(day + 'T' + end + ':00+05:30').getTime();
  if (end <= start) shiftEnd += 86400000;
  const shiftStart = new Date(day + 'T' + start + ':00+05:30').getTime();
  const workedFullShiftAt = new Date(row.checkIn).getTime() + (shiftEnd - shiftStart);
  const overtimeStart = Math.max(shiftEnd, workedFullShiftAt);
  const stop = row.checkOut ? new Date(row.checkOut).getTime() : Number(now);
  return Math.max(0, Math.floor((stop - overtimeStart) / 60000));
}

export const socialCommentLinkFields = [
  ['positiveCommentLinks', '+ve Comment'],
  ['negativeCommentLinks', '-ve Comment']
];

export function socialHttpLinks(value) {
  return Array.isArray(value) ? value.filter(link => typeof link === 'string')
    .map(link => link.trim()).filter(link => /^https?:\/\/[^\s]+$/i.test(link)) : [];
}

export function socialCommentLinkGroups(data) {
  const legacy = socialHttpLinks(data.commentLinks);
  return [
    ...socialCommentLinkFields.map(([field, label]) => ({label: label + ' Links', links: socialHttpLinks(data[field])})),
    {label: 'Unclassified Comment Links', links: legacy.length ? legacy : socialHttpLinks([data.commentUrl])}
  ];
}

modules['social-metrics'].fields.push(num('stories', 'Stories posted'), num('positiveComments', '+ve Comments'), num('negativeComments', '-ve Comments'), f('postLinks', 'Post Links', 'url-list', {required: true}), ...socialCommentLinkFields.map(([field, label]) => f(field, label + ' Links', 'url-list', {allowEmpty: true})), f('commentLinks', 'Unclassified Comment Links', 'url-list'), num('subscribersLost', 'Subscribers lost'), num('watchTimeHours', 'Watch time (hours)'), num('averageViewDurationSeconds', 'Average view duration (seconds)'), num('uniqueViewers', 'Unique viewers'));
export const socialMetricFields = [['posts','Posts'],['stories','Stories posted'],['followers','Total followers'],['followersGained','Followers gained today'],['likes','Likes'],['positiveComments','+ve Comments'],['negativeComments','-ve Comments'],['shares','Shares'],['reach','Reach'],['engagements','Engagements'],['views','Views'],['quotes','Quotes'],['reposts','Reposts'],['subscribersLost','Subscribers lost'],['watchTimeHours','Watch time (hours)'],['averageViewDurationSeconds','Average view duration (seconds)'],['uniqueViewers','Unique viewers']];
export const youtubeMetricKeys = ['posts','followers','followersGained','subscribersLost','views','watchTimeHours','averageViewDurationSeconds','uniqueViewers','likes','positiveComments','negativeComments','shares'];
export function socialFieldsForPlatform(platform) {
  if(platform === 'YouTube') return youtubeMetricKeys.map(key => [key, ({posts:'Videos published',followers:'Total subscribers',followersGained:'Subscribers gained'})[key] || socialMetricFields.find(field => field[0] === key)[1]]);
  return socialMetricFields.filter(([key]) => {
    if (key === 'stories') return socialStoryPlatforms.includes(platform);
    if (['subscribersLost', 'watchTimeHours', 'averageViewDurationSeconds', 'uniqueViewers'].includes(key)) return false;
    return platform === 'X' ? key !== 'shares' : !['views', 'quotes', 'reposts'].includes(key);
  });
}
export const socialMetricStep = key => ['watchTimeHours','averageViewDurationSeconds'].includes(key) ? '0.01' : '1';
