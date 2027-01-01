import { socialProfileUrl, socialStoryPlatforms, socialCommentLinkGroups } from '../../../shared/modules.js';
import { Record, User } from '../models/index.js';
import { canManage, canRead, isSocialEmployee, scope } from '../middleware/authorization.js';
import { fail, validId, today } from './helpers.js';
const activeUser = {
  status: {
    $nin: ['archived', 'terminated']
  }
};
function assignmentQuery(employee) {
  return {
    $or: [{
      assignedTo: employee
    }, {
      'data.team': String(employee)
    }]
  };
}
export async function assignedMetricAccounts(req) {
  const manager = canManage(req.user, 'social-metrics');
  const employee = manager && req.query.employee ? validId(String(req.query.employee)) : String(req.user._id);
  const records = await Record.find({
    module: {
      $in: ['social-accounts', 'facebook-pages']
    },
    archived: false,
    'data.status': {
      $ne: 'inactive'
    },
    ...(!manager && isSocialEmployee(req.user) ? {$or: [
      {module: 'social-accounts', ...assignmentQuery(employee)},
      {module: 'facebook-pages', assignedTo: employee}
    ]} : !manager || req.query.employee ? assignmentQuery(employee) : {})
  }).select('module title code data assignedTo').populate({
    path: 'assignedTo',
    select: 'name employeeCode role',
    match: activeUser
  }).sort({
    title: 1
  }).lean();
  const teamIds = [...new Set(records.flatMap(record => record.data.team || []))];
  const teamUsers = teamIds.length ? await User.find({
    _id: {
      $in: teamIds
    },
    ...activeUser
  }).select('name employeeCode role').lean() : [];
  return records.map(record => {
    const primary = record.assignedTo || (record.data.team || []).map(id => teamUsers.find(user => String(user._id) === id)).find(Boolean);
    if (!primary) return null;
    const platform = record.module === 'facebook-pages' ? 'Facebook' : record.data.platform;
    return {
      _id: record._id,
      kind: record.module === 'facebook-pages' ? 'page' : 'account',
      title: record.title,
      platform,
      username: record.data.username || '',
      url: socialProfileUrl(platform, record.data.username, record.data.url),
      followers: record.data.followers || 0,
      assignedTo: primary
    };
  }).filter(Boolean);
}
const metricSources = [
  {field: 'account', module: 'social-accounts'},
  {field: 'page', module: 'facebook-pages'}
];

export async function resolveMetricAccountNames(rows, user) {
  const metrics = rows.filter(row => row.module === 'social-metrics');
  if (!metrics.length) return rows;
  const sources = metricSources.flatMap(({field, module}) => {
    if (!canRead(user, module)) return [];
    const ids = [...new Set(metrics.map(row => String(row.data[field] ?? '')).filter(id => /^[a-f0-9]{24}$/i.test(id)))];
    return ids.length ? [{module, _id: {$in: ids}, ...scope(user, module)}] : [];
  });
  if (!sources.length) return rows;
  const accounts = await Record.find({archived: false, $or: sources}).select('module title').lean();
  const titles = new Map(accounts.map(account => [account.module + ':' + String(account._id), account.title]));
  return rows.map(row => {
    if (row.module !== 'social-metrics') return row;
    const {field, module} = row.data.account ? metricSources[0] : metricSources[1];
    const title = titles.get(module + ':' + String(row.data[field]).toLowerCase());
    return title ? {...row, title, data: {...row.data, title}} : row;
  });
}

export async function prepareSocialMetric(req, input, existing) {
  let source = {...input};
  const hasReference = Boolean(source.account || source.page);
  if (!hasReference) {
    if (!existing) throw fail(400, 'Choose an account assigned by your administrator.');
    source = normalizeDailyMetrics(source, existing.data.platform, existing);
    // Numeric edits keep historical snapshots even when the old account was archived.
    for (const key of ['title', 'platform', 'username', 'url', 'assignedTo']) delete source[key];
    return source;
  }
  const key = source.account ? 'account' : 'page',
    module = key === 'account' ? 'social-accounts' : 'facebook-pages';
  const reference = await Record.findOne({
    _id: validId(source[key]),
    module,
    archived: false,
    'data.status': {
      $ne: 'inactive'
    }
  }).lean();
  if (!reference) throw fail(400, 'The selected account is inactive or unavailable.');
  if (module === 'facebook-pages' && isSocialEmployee(req.user) && String(reference.assignedTo) !== String(req.user._id)) throw fail(403, 'This Facebook Page is not assigned to you.');
  const recipients = [...new Set([reference.assignedTo, ...(reference.data.team || [])].filter(Boolean).map(String))];
  const manager = canManage(req.user, 'social-metrics');
  if (!manager && !recipients.includes(String(req.user._id))) throw fail(403, 'This account is not assigned to you.');
  if (!manager && source.assignedTo && String(source.assignedTo) !== String(req.user._id)) throw fail(403, 'You cannot assign daily data to another employee.');
  const activeRecipients = await User.find({
    _id: {
      $in: recipients
    },
    ...activeUser
  }).select('_id').lean();
  const defaultOwner = recipients.find(id => activeRecipients.some(user => String(user._id) === id));
  const owner = !manager ? String(req.user._id) : source.assignedTo ? validId(source.assignedTo) : defaultOwner;
  if (!owner || !recipients.includes(String(owner)) || !(await User.exists({
    _id: owner,
    ...activeUser
  }))) throw fail(400, 'The selected account needs an active assigned employee.');
  const platform = key === 'page' ? 'Facebook' : reference.data.platform;
  if (source.platform && source.platform !== platform) throw fail(400, 'Selected social account does not match this platform.');
  source = normalizeDailyMetrics(source, platform, existing);
  // Retain compatibility for older clients which submitted an account and a Page together.
  if (source.account && source.page) {
    const page = await Record.findOne({
      _id: validId(source.page),
      module: 'facebook-pages',
      archived: false,
      'data.status': {
        $ne: 'inactive'
      },
      ...(!manager ? scope(req.user, 'facebook-pages') : {})
    }).lean();
    if (!page || platform !== 'Facebook') throw fail(400, 'Selected Facebook Page is unavailable for this account.');
  }
  return {
    ...source,
    title: reference.title,
    platform,
    username: reference.data.username || undefined,
    url: socialProfileUrl(platform, reference.data.username, reference.data.url) || undefined,
    assignedTo: String(owner),
    entryDate: source.entryDate || existing?.data.entryDate || today()
  };
}

function normalizeDailyMetrics(source, platform, existing) {
  const data = {...source};
  const alreadyHasLinks = existing && socialCommentLinkGroups(existing.data).some(group => group.links.length);
  if ((!existing || alreadyHasLinks) && !socialCommentLinkGroups({...existing?.data, ...data}).some(group => group.links.length)) {
    throw fail(400, 'Add at least one positive or negative comment link.');
  }
  if ('positiveComments' in data || 'negativeComments' in data) {
    const positive = Number(data.positiveComments ?? existing?.data.positiveComments ?? 0);
    const negative = Number(data.negativeComments ?? existing?.data.negativeComments ?? 0);
    if (![positive,negative].every(value => Number.isSafeInteger(value) && value >= 0 && value <= 1e12)) throw fail(400, 'Comment counts must be nonnegative whole numbers.');
    if (positive + negative > 1e12) throw fail(400, 'Total comments exceed the supported limit.');
    if (data.comments !== undefined && Number(data.comments) !== positive + negative) throw fail(400, 'Total comments must equal positive plus negative comments.');
    data.positiveComments = positive; data.negativeComments = negative; data.comments = positive + negative;
  }
  if ('stories' in data && !socialStoryPlatforms.includes(platform)) throw fail(400, 'Stories are available for Facebook and Instagram accounts.');
  if (platform === 'YouTube' && ['reposts','quotes','reach','engagements'].some(key => key in data)) throw fail(400, 'YouTube daily data does not support reposts, quotes, reach or engagements.');
  if (platform !== 'YouTube' && ['subscribersLost','watchTimeHours','averageViewDurationSeconds','uniqueViewers'].some(key => key in data)) throw fail(400, 'Choose a YouTube account for YouTube analytics fields.');
  return data;
}
