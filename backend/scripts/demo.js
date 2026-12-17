import bcrypt from 'bcryptjs';
import { User, Record, Notification, Audit, nextCode } from '../src/models/index.js';
import { today } from '../src/utils/helpers.js';
import { recordPrefixes } from '../../shared/modules.js';
// Explicit opt-in demo. It never connects to the URI in .env.
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
async function seedDemo() {
  const admin = await User.findOne({
      employeeCode: 'SIT001'
    }),
    password = await bcrypt.hash('ShreesarvDemo@2026', 12);
  const people = [['Aditi Sharma', 'HR Manager', 'People & Culture', 'HR Manager'], ['Rahul Verma', 'Project Manager', 'Engineering', 'Project Lead'], ['Priya Singh', 'Social Media Handler', 'Digital Media', 'Social Media Strategist'], ['Arjun Kumar', 'Video Editor', 'Creative Studio', 'Senior Video Editor'], ['Neha Patel', 'Employee', 'Engineering', 'Frontend Developer'], ['Rohan Das', 'Media Person', 'Editorial', 'Media Reporter']];
  const users = [];
  for (const [name, role, department, designation] of people) users.push(await User.create({
    name,
    role,
    department,
    designation,
    email: name.toLowerCase().replace(' ', '.') + '@demo.test',
    password,
    employeeCode: await nextCode('employee', 'SIT'),
    joiningDate: '2026-10-05',
    salary: 45000
  }));
  async function record(module, title, data = {}, assignedTo) {
    return Record.create({
      module,
      title,
      code: await nextCode(module, recordPrefixes[module]),
      createdBy: admin._id,
      assignedTo: assignedTo ? users[assignedTo - 1]._id : undefined,
      data: {
        title,
        ...data,
        ...(assignedTo ? {
          assignedTo: String(users[assignedTo - 1]._id)
        } : {})
      }
    });
  }
  const client = await record('clients', 'Aarohan Technologies', {
    contactPerson: 'Vikram Mehta',
    email: 'hello@example.test',
    industry: 'Technology',
    status: 'active'
  });
  const deadline = days => {
    const d = new Date(today() + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const project = await record('projects', 'Aarohan · Website experience', {
    client: String(client._id),
    budget: 350000,
    status: 'active',
    progress: 72,
    deadline: deadline(8),
    description: 'A refreshed website and a stronger digital presence.'
  }, 2);
  await record('projects', 'Shreesarv · Brand stories', {
    budget: 180000,
    status: 'active',
    progress: 48,
    deadline: deadline(12)
  }, 4);
  await record('projects', 'Q4 · Social growth campaign', {
    budget: 120000,
    status: 'active',
    progress: 85,
    deadline: deadline(5)
  }, 3);
  const tasks = [['Review homepage designs', 'under_review', 90, 5], ['Prepare January content calendar', 'in_progress', 65, 3], ['Deliver brand film first cut', 'in_progress', 55, 4], ['Approve website sitemap', 'completed', 100, 2], ['Complete employee onboarding', 'completed', 100, 1], ['Publish weekly field report', 'pending', 0, 6], ['Build client dashboard', 'in_progress', 40, 5], ['Review campaign copy', 'completed', 100, 3]];
  for (let i = 0; i < tasks.length; i++) {
    const [title, status, progress, person] = tasks[i];
    await record('tasks', title, {
      status,
      progress,
      priority: i % 3 === 0 ? 'high' : 'medium',
      deadline: deadline(i + 1),
      project: String(project._id)
    }, person);
  }
  for (const platform of ['Facebook', 'Instagram', 'X']) await record('social-accounts', 'Shreesarv · ' + platform, {
    platform,
    username: 'shreesarv',
    url: 'https://example.com',
    status: 'active',
    followers: 2500
  }, 3);
  await record('facebook-pages', 'Shreesarv Intelligence Tech', {
    status: 'active',
    pageId: 'DEMO-PAGE',
    url: 'https://example.com'
  }, 3);
  await record('social-posts', 'Behind the scenes · Our team', {
    platform: 'Instagram',
    status: 'scheduled',
    scheduledDate: deadline(1),
    content: 'Meet the people making great work happen.'
  }, 3);
  await record('video-projects', 'Shreesarv · Brand film', {
    status: 'editing',
    progress: 55,
    deadline: deadline(4)
  }, 4);
  await record('media-reports', 'Local innovation, global ambition', {
    category: 'interview',
    location: 'Patna',
    status: 'submitted',
    reportDate: today()
  }, 6);
  await record('tickets', 'Set up creative workstation', {
    status: 'open',
    priority: 'medium',
    description: 'Install the approved video editing tools.'
  }, 4);
  await record('work-reports', 'Weekly creative production update', {
    reportDate: today(),
    tasksCompleted: 3,
    postsCreated: 4,
    description: 'Delivered campaign concepts and completed the first brand film storyboard.'
  }, 4);
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - i);
    const date = d.toISOString().slice(0, 10);
    const amount = [185000, 245000, 220000, 315000, 288000, 365000][5 - i];
    const inv = await record('invoices', `Monthly retainer · ${date.slice(0, 7)}`, {
      client: String(client._id),
      amount: amount + 35000,
      status: 'sent',
      issuedDate: date,
      dueDate: deadline(15)
    });
    inv.payments.push({
      amount,
      reference: 'DEMO-' + date,
      date,
      recordedBy: admin._id
    });
    await inv.save();
    await record('expenses', `Operations · ${date.slice(0, 7)}`, {
      amount: Math.round(amount * .55),
      category: 'infrastructure',
      expenseDate: date,
      vendor: 'Demo vendor'
    });
  }
  await record('announcements', 'A workspace for better work', {
    description: 'Welcome to the Shreesarv MIS demo. Explore your people, projects, media studio and finances.'
  });
  await Notification.create({
    user: admin._id,
    title: 'Welcome to your demo workspace',
    message: 'This workspace contains sample records. All changes are temporary.',
    link: '/'
  });
  await Audit.insertMany([{
    actor: users[4]._id,
    name: users[4].name,
    action: 'Updated task progress',
    module: 'tasks'
  }, {
    actor: users[2]._id,
    name: users[2].name,
    action: 'Scheduled a content entry',
    module: 'social-posts'
  }, {
    actor: users[3]._id,
    name: users[3].name,
    action: 'Submitted a work report',
    module: 'work-reports'
  }, {
    actor: admin._id,
    name: admin.name,
    action: 'Created demo workspace',
    module: 'system'
  }]);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
process.env.MONGOMS_DOWNLOAD_DIR = path.join(root, '.cache', 'mongodb');
process.env.MONGOMS_DOWNLOAD_IGNORE_MISSING_HEADER = 'true';
console.log('Preparing an isolated demo MongoDB. First run downloads the MongoDB binary.');
const mongo = await MongoMemoryReplSet.create({
  replSet: {
    count: 1
  },
  binary: {
    version: '7.0.31',
    downloadDir: process.env.MONGOMS_DOWNLOAD_DIR
  }
});
process.env.MONGODB_URI = mongo.getUri();
process.env.MONGODB_DB = 'shreesarv_demo';
process.env.JWT_SECRET_KEY = crypto.randomBytes(48).toString('hex');
process.env.MIS_DEMO = 'true';
const mongoose = (await import('mongoose')).default;
const {
  seed
} = await import('./seed.js');
await mongoose.connect(process.env.MONGODB_URI, {
  dbName: 'shreesarv_demo'
});
await seed({
  accounts: [{
    name: 'Shreesarv Admin',
    email: 'demo@shreesarv.test',
    role: 'Super Admin',
    password: 'ShreesarvDemo@2026'
  }],
  credentialsFile: null
});
await seedDemo();
await mongoose.disconnect();
console.log('\nDEMO ONLY — http://localhost:5173 | SIT001 | ShreesarvDemo@2026\nData is temporary and is deleted when this command stops.\n');
const child = spawn(process.execPath, [path.join(root, 'node_modules/concurrently/dist/bin/concurrently.js'), '-k', '-n', 'API,WEB', 'npm run dev -w backend', 'npm run dev -w frontend'], {
  cwd: root,
  env: process.env,
  stdio: 'inherit'
});
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  child.kill('SIGTERM');
  await mongo.stop();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', stop);
