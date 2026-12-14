import { z } from 'zod';
import { modules } from '../../../shared/modules.js';
import { fail } from './helpers.js';
export const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid linked record');
export const date = z.iso.date();
export const password = z.string().min(12).max(128);
export const employeeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().toLowerCase(),
  role: z.string(),
  department: z.string().max(100).optional().default(''),
  designation: z.string().max(100).optional().default(''),
  phone: z.string().max(30).optional().default(''),
  address: z.string().max(500).optional().default(''),
  joiningDate: date.optional(),
  salary: z.coerce.number().min(0).optional().default(0),
  status: z.enum(['active', 'on_leave', 'probation', 'archived', 'terminated']).optional().default('active'),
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
    if (field.type === 'number') rule = z.coerce.number().min(field.min ?? 0).max(field.max ?? 1e12);else if (field.type === 'select') rule = z.enum(field.options);else if (field.type === 'relation') rule = id;else if (field.type === 'date') rule = date;else if (field.type === 'month') rule = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);else if (field.type === 'email') rule = z.email();else if (field.type === 'url') rule = z.url().refine(s => /^https?:\/\//i.test(s), 'Only HTTP or HTTPS URLs are allowed');else rule = z.string().trim().max(field.type === 'textarea' ? 10000 : 300).min(field.required ? 1 : 0);
    shape[field.key] = field.required ? rule : rule.optional();
  }
  return z.object(shape).strict();
}
