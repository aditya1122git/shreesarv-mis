import { Record, nextCode } from '../models/index.js';
import { fail } from './helpers.js';

// Use the existing Social accounts records as the single source of truth.
export async function planEmployeeAccounts(accounts) {
  if (accounts === undefined) return undefined;
  const ids = accounts.map(account => account._id).filter(Boolean);
  if (new Set(ids).size !== ids.length) throw fail(400, 'A social account can appear only once.');
  const handles = accounts.map(account => account.platform + ':' + account.username.toLowerCase());
  if (new Set(handles).size !== handles.length) throw fail(400, 'Duplicate social username for this platform.');
  return Promise.all(accounts.map(async account => ({
    ...account,
    code: account._id ? undefined : await nextCode('social-accounts', 'SOC-')
  })));
}
export async function syncEmployeeAccounts(user, accounts, actor, session) {
  if (accounts === undefined) return;
  const existing = await Record.find({
    module: 'social-accounts',
    assignedTo: user._id,
    archived: false
  }).session(session);
  const byId = new Map(existing.map(account => [String(account._id), account]));
  for (const account of accounts) {
    if (account._id && !byId.has(account._id)) throw fail(400, 'Social account is not assigned to this employee.');
    const title = account.title || user.name + ' (' + account.platform + ')';
    const data = {
      title,
      platform: account.platform,
      username: account.username,
      url: account.url,
      followers: account.followers,
      status: account.status,
      assignedTo: String(user._id)
    };
    if (account._id) {
      const record = byId.get(account._id);
      record.title = title;
      record.data = {
        ...record.data,
        ...data
      };
      await record.save({
        session
      });
    } else {
      await Record.create([{
        module: 'social-accounts',
        code: account.code,
        title,
        data,
        assignedTo: user._id,
        createdBy: actor
      }], {
        session
      });
    }
  }
  const retained = new Set(accounts.map(account => account._id).filter(Boolean));
  const removed = existing.filter(account => !retained.has(String(account._id))).map(account => account._id);
  if (removed.length) await Record.updateMany({
    _id: {
      $in: removed
    }
  }, {
    $set: {
      archived: true
    }
  }, {
    session
  });
}
export async function attachEmployeeAccounts(users) {
  const accounts = await Record.find({
    module: 'social-accounts',
    archived: false,
    assignedTo: {
      $in: users.map(user => user._id)
    }
  }).sort({
    createdAt: 1
  }).lean();
  return users.map(user => ({
    ...user,
    socialAccounts: accounts.filter(account => String(account.assignedTo) === String(user._id)).map(account => ({
      _id: account._id,
      title: account.title,
      platform: account.data.platform,
      username: account.data.username || '',
      url: account.data.url || '',
      followers: account.data.followers || 0,
      status: account.data.status || 'active'
    }))
  }));
}
