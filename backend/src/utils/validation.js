import { z } from 'zod';
import { passwordIsStrong, PASSWORD_HELP } from '../../../shared/password.js';
import { modules, socialPlatforms } from '../../../shared/modules.js';
import { fail } from './helpers.js';
export const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid linked record');
export const date = z.iso.date();
export const password = z.string().min(8).max(128).refine(passwordIsStrong, PASSWORD_HELP);
export const employeeCodeSchema = z.string().trim().toUpperCase().regex(/^SIT[0-9]{3,9}$/, 'Employee ID must look like SIT001.').refine(code => Number(code.slice(3)) > 0, 'Employee ID must have a positive number.');
export const employeeSocialAccountSchema = z.object({
  _id: id.optional(),
  platform: z.enum(socialPlatforms),
  title: z.string().trim().max(200).optional().default(''),
  username: z.string().trim().max(100).transform(value => value.replace(/^@+/, '')).optional().default(''),
  description: z.string().max(10000).optional(),
  url: z.url().refine(value => /^https?:\/\//i.test(value), 'Only HTTP or HTTPS profile links are allowed'),
  followers: z.coerce.number().int().nonnegative().max(1e12).optional().default(0),
  status: z.enum(['active', 'inactive']).optional().default('active')
}).strict().superRefine((account, context) => {
  if (account.platform !== 'Facebook' && !/^[a-zA-Z0-9._-]+$/.test(account.username)) context.addIssue({code: 'custom', path: ['username'], message: 'Enter a username without spaces'});
});
export const employeeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().toLowerCase(),
  role: z.string(),
  department: z.string().trim().min(1, 'Select a department.').max(100),
  designation: z.string().max(100).optional().default(''),
  phone: z.string().trim().regex(/^(?:\+91)?[0-9]{10}$/, 'Enter a 10-digit Indian phone number.').transform(value => '+91' + value.replace(/^\+91/, '')),
  address: z.string().trim().min(1, 'Address is required.').max(500),
  joiningDate: date.optional(),
  salary: z.number().min(0),
  status: z.enum(['active', 'on_leave', 'probation', 'archived', 'terminated']).optional().default('active'),
  shiftStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  shiftEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  attendanceMode: z.enum(['office', 'anywhere']).optional(),
  attendanceRadius: z.number().min(0.01).max(100000).optional(),
  socialAccounts: z.array(employeeSocialAccountSchema).optional(),
  password: password.optional()
}).strict();
export function parse(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) throw fail(400, result.error.issues.map(i => `${i.path.join('.') || 'Input'}: ${i.message}`).join('; '));
  return result.data;
}
export function recordSchema(key) {
  const shape = {};
  for (const field of modules[key].fields) {
    let rule;
    if (field.type === 'url-list') {
      const link = z.string().trim().max(2048).pipe(z.url().refine(value => /^https?:\/\//i.test(value), 'Only HTTP or HTTPS URLs are allowed'));
      rule = z.array(link);
      if (!field.allowEmpty) rule = rule.min(1, 'Add at least one ' + (field.key === 'postLinks' ? 'post' : 'comment') + ' link.');
    } else if (field.type === 'checkbox') rule = z.boolean();else if (field.type === 'socialchannels') {
      const count = z.coerce.number().int().min(0).max(1e12).optional();
      const channel = z.object({
        username: z.string().trim().max(100).optional(),
        postUrl: z.url().refine(value => /^https?:\/\//i.test(value)).optional(),
        likes: count,
        comments: count,
        shares: count,
        reach: count,
        quotes: count,
        notes: z.string().max(1000).optional()
      }).strict();
      rule = z.object({
        Facebook: channel.optional(),
        Instagram: channel.optional(),
        X: channel.optional()
      }).strict();
    } else if (field.type === 'number') rule = z.coerce.number().min(field.min ?? 0).max(field.max ?? 1e12);else if (field.type === 'select') rule = z.enum(field.options);else if (field.type === 'relation') rule = id;else if (field.type === 'multirelation') rule = z.array(id).max(100).refine(values => new Set(values).size === values.length, 'Duplicate team member');else if (field.type === 'time') rule = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);else if (field.type === 'date') rule = date;else if (field.type === 'month') rule = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);else if (field.type === 'email') rule = z.email();else if (field.type === 'url') rule = z.url().refine(s => /^https?:\/\//i.test(s), 'Only HTTP or HTTPS URLs are allowed');else rule = z.string().trim().max(field.max ?? (field.type === 'textarea' ? 10000 : 300)).min(field.required ? 1 : 0);
    if (key === 'work-reports' && ['tasksCompleted', 'postsCreated', 'postsPublished', 'videosCompleted', 'videosReceived', 'videosEdited', 'videosDelivered'].includes(field.key) || key === 'social-metrics' && field.type === 'number' && !['watchTimeHours','averageViewDurationSeconds'].includes(field.key)) rule = rule.int();
    if (key === 'media-reports' && field.key === 'videosDelivered') rule = rule.int();
    if (['video-projects', 'video-logs'].includes(key) && ['revisionCount', 'videosReceived', 'videosEdited', 'videosDelivered', 'revisionsDone'].includes(field.key)) rule = rule.int();
    if (field.key === 'duration') rule = rule.regex(/^(?:[0-9]{1,3}:[0-5][0-9](?::[0-5][0-9])?|[0-9]+(?:\.[0-9]+)?\s*(?:s|sec|secs|m|min|mins|h|hr|hrs))?$/i, 'Use a duration such as 01:30 or 45s.');
    shape[field.key] = field.required ? rule : rule.optional();
  }
  return z.object(shape).strict();
}
