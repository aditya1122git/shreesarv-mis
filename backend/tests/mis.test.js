import test, { before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import mongoose from 'mongoose';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET_KEY = crypto.randomBytes(48).toString('hex');
const adminPassword = 'IntegrationAdmin@Test123';
const employeeInput = details => ({
  phone: '9876543210',
  address: 'Integration test address',
  department: 'General',
  salary: 0,
  ...details
});
const employeeBatchInput = body => ({
  ...body,
  employees: body.employees.map(employeeInput)
});
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve('../.cache/mongodb');
process.env.MONGOMS_DOWNLOAD_IGNORE_MISSING_HEADER = 'true';
const {
  config
} = await import('../src/config/index.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shreesarv-mis-'));
config.uploadDir = tmp;
const {
  createApp
} = await import('../src/app.js');
const {
  seed,
  referenceAccounts
} = await import('../scripts/seed.js');
const {
  User,
  Record,
  Leave,
  Captcha
} = await import('../src/models/index.js');
const {
  today
} = await import('../src/utils/helpers.js');
const {
  loginLimit,
  captchaLimit,
  apiLimit,
  attendanceDeleteLimit,
  employeeUpdateLimit
} = await import('../src/middleware/security.js');
beforeEach(async () => {
  for (const limiter of [loginLimit, captchaLimit, apiLimit, attendanceDeleteLimit, employeeUpdateLimit]) for (const key of ['::ffff:127.0.0.1', '127.0.0.1', '::1']) await limiter.resetKey(key);
});
const attendanceTestPhoto = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9X8AAAAASUVORK5CYII=', 'base64');
const gps = (extra = {}) => ({
  latitude: 25.6,
  longitude: 85.1,
  accuracy: 3,
  timestamp: Date.now(),
  ...extra
});
let mongo, app, admin, worker, other, monitor, employee, peer;
async function challenge(agent, headers = {}) {
  // Deterministic randomness in tests only; the real API never exposes its answer.
  const random = mock.method(crypto, 'randomInt', (min, max) => max === undefined ? 0 : min);
  try {
    const response = await agent.get('/api/auth/captcha').set(headers).expect(200);
    const svg = Buffer.from(response.body.image.split(',')[1], 'base64').toString('utf8');
    assert.ok(!svg.includes('<text'));
    return {
      id: response.body.id,
      answer: 'AAAAA',
      cookie: response.headers['set-cookie'][0].split(';')[0],
      setCookie: response.headers['set-cookie'][0]
    };
  } finally {
    random.mock.restore();
  }
}
async function signIn(agent, credentials) {
  const c = await challenge(agent);
  return agent.post('/api/auth/login').send({
    ...credentials,
    captchaId: c.id,
    captchaAnswer: c.answer
  }).expect(200);
}
before(async () => {
  mongo = await MongoMemoryReplSet.create({
    replSet: {
      count: 1
    },
    binary: {
      version: '7.0.31',
      downloadDir: process.env.MONGOMS_DOWNLOAD_DIR
    }
  });
  await mongoose.connect(mongo.getUri(), {
    dbName: 'mis_test'
  });
  await seed({
    accounts: [{
      name: 'Integration Admin',
      email: 'admin@integration.test',
      role: 'Super Admin',
      password: adminPassword
    }],
    credentialsFile: null
  });
  const {
    OfficeLocation
  } = await import('../src/utils/geofence.js');
  await OfficeLocation.create({
    _id: 'office',
    latitude: 25.6,
    longitude: 85.1,
    name: 'Integration office'
  });
  app = createApp();
  admin = request.agent(app);
  await signIn(admin, {
    identifier: 'SIT001',
    password: adminPassword
  });
}, {
  timeout: 300000
});
after(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
  fs.rmSync(tmp, {
    recursive: true,
    force: true
  });
});
test('Login CAPTCHA rejects missing, wrong, expired, replayed and cross-browser challenges', async () => {
  const guest = request.agent(app),
    credentials = {
      identifier: 'SIT001',
      password: adminPassword
    };
  await guest.post('/api/auth/login').send(credentials).expect(400);
  let c = await challenge(guest);
  await guest.post('/api/auth/login').send({
    ...credentials,
    captchaId: c.id,
    captchaAnswer: 'WRONG'
  }).expect(400);
  await guest.post('/api/auth/login').set('Cookie', c.cookie).send({
    ...credentials,
    captchaId: c.id,
    captchaAnswer: c.answer
  }).expect(400);
  c = await challenge(guest);
  await Captcha.updateOne({
    _id: c.id
  }, {
    $set: {
      expiresAt: new Date(Date.now() - 1000)
    }
  });
  await guest.post('/api/auth/login').send({
    ...credentials,
    captchaId: c.id,
    captchaAnswer: c.answer
  }).expect(400);
  const old = await challenge(guest);
  c = await challenge(guest);
  assert.equal(await Captcha.exists({
    _id: old.id
  }), null);
  await request(app).post('/api/auth/login').send({
    ...credentials,
    captchaId: c.id,
    captchaAnswer: c.answer
  }).expect(400);
  await guest.post('/api/auth/login').send({
    ...credentials,
    captchaId: c.id,
    captchaAnswer: c.answer.toLowerCase()
  }).expect(400);
  c = await challenge(guest);
  await guest.post('/api/auth/login').send({
    ...credentials,
    captchaId: c.id,
    captchaAnswer: c.answer
  }).expect(200);
  await guest.post('/api/auth/login').set('Cookie', c.cookie).send({
    ...credentials,
    captchaId: c.id,
    captchaAnswer: c.answer
  }).expect(400);
});
test('Authentication, employee counter, role isolation and private attendance', async () => {
  for (const endpoint of ['/health', '/api/health']) {
    const health = await request(app).get(endpoint).expect(200);
    assert.equal(health.body.service, 'Shreesarv MIS');
    assert.equal(health.body.database, 'connected');
  }
  await request(app).get('/api/dashboard').expect(401);
  await request(app).post('/api/auth/login').set('Origin', 'https://untrusted.example').send({
    identifier: 'SIT001',
    password: adminPassword
  }).expect(403);
  employee = (await admin.post('/api/employees').send(employeeInput({
    name: 'Riya Worker',
    email: 'riya@integration.test',
    role: 'Employee',
    password: 'WorkerPassword@Test123'
  })).expect(201)).body;
  assert.equal(employee.employeeCode, 'SIT002');
  assert.equal(employee.password, undefined);
  await admin.patch('/api/employees/' + employee._id).send({
    confirmationPassword: adminPassword,
    status: 'archived'
  }).expect(200);
  peer = (await admin.post('/api/employees').send(employeeInput({
    name: 'Karan Worker',
    email: 'karan@integration.test',
    role: 'Employee',
    password: 'WorkerPassword@Test123'
  })).expect(201)).body;
  assert.equal(peer.employeeCode, 'SIT003');
  await admin.patch('/api/employees/' + employee._id).send({
    confirmationPassword: adminPassword,
    status: 'active'
  }).expect(200);
  const observer = (await admin.post('/api/employees').send(employeeInput({
    name: 'Read Only',
    email: 'observer@integration.test',
    role: 'Administration',
    password: 'ObserverPassword@Test123'
  })).expect(201)).body;
  worker = request.agent(app);
  other = request.agent(app);
  monitor = request.agent(app);
  await signIn(worker, {
    identifier: employee.employeeCode,
    password: 'WorkerPassword@Test123'
  });
  await signIn(other, {
    identifier: peer.employeeCode,
    password: 'WorkerPassword@Test123'
  });
  await signIn(monitor, {
    identifier: observer.employeeCode,
    password: 'ObserverPassword@Test123'
  });
  const task = (await admin.post('/api/records/tasks').send({
    title: 'Assigned only to Riya',
    assignedTo: employee._id,
    status: 'pending',
    priority: 'high'
  }).expect(201)).body;
  assert.equal((await worker.get('/api/records/tasks').expect(200)).body.total, 1);
  assert.equal((await other.get('/api/records/tasks').expect(200)).body.total, 0);
  await other.get('/api/records/tasks/' + task._id).expect(404);
  await worker.patch('/api/records/tasks/' + task._id).send({
    assignedTo: peer._id
  }).expect(403);
  await worker.patch('/api/records/tasks/' + task._id).send({
    status: 'completed',
    progress: 100
  }).expect(200);
  await worker.get('/api/records/expenses').expect(403);
  await monitor.post('/api/records/work-reports').send({
    title: 'Cannot write'
  }).expect(403);
  await monitor.get('/api/attendance').expect(403);
  await worker.post('/api/attendance/check-in').attach('file', Buffer.from('MZnotajpeg'), 'fake.jpg').expect(400);
  const jpg = Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 255, 217]);
  const attendance = (await worker.post('/api/attendance/check-in').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(201)).body;
  await worker.post('/api/attendance/check-in').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(409);
  await other.get(`/api/attendance/${attendance._id}/photo/in`).expect(404);
  await request(app).get(`/api/attendance/${attendance._id}/photo/in`).expect(401);
  await admin.get(`/api/attendance/${attendance._id}/photo/in`).expect(404);
  await worker.post('/api/attendance/check-out').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(200);
  await worker.post('/api/attendance/check-out').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(409);
});
test('Leave approvals deduct once and retain balance on replay', async () => {
  const leave = (await worker.post('/api/attendance/leaves').send({
    type: 'annual',
    startDate: today(),
    endDate: today(),
    reason: 'Personal work'
  }).expect(201)).body;
  const results = await Promise.all([admin.post(`/api/attendance/leaves/${leave._id}/review`).send({
    decision: 'approved'
  }), admin.post(`/api/attendance/leaves/${leave._id}/review`).send({
    decision: 'approved'
  })]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal((await User.findById(employee._id)).leaveBalance.annual, 17);
  assert.equal((await Leave.findById(leave._id)).status, 'approved');
});
test('Confirmed leave deletion removes the request and credits approved days only once', async () => {
  const owner = peer._id;
  const balanceBefore = (await User.findById(owner)).leaveBalance.casual;
  const startDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const leave = await Leave.create({employee: owner, type: 'casual', startDate, endDate: startDate, days: 1, reason: 'Deletion verification'});
  const url = '/api/attendance/leaves/' + leave._id;
  await other.delete(url).expect(403);
  assert.ok(await Leave.exists({_id: leave._id}));
  await admin.post(url + '/review').send({decision: 'approved'}).expect(200);
  assert.equal((await User.findById(owner)).leaveBalance.casual, balanceBefore - 1);
  const results = await Promise.all([admin.delete(url), admin.delete(url)]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 404]);
  assert.equal(await Leave.exists({_id: leave._id}), null);
  assert.equal((await User.findById(owner)).leaveBalance.casual, balanceBefore);
  assert.equal(await mongoose.model('Audit').countDocuments({module: 'leaves', recordId: String(leave._id), action: 'Deleted leave request'}), 1);

  const pending = await Leave.create({employee: owner, type: 'casual', startDate, endDate: startDate, days: 1, reason: 'Pending deletion'});
  const pendingUrl = '/api/attendance/leaves?includePendingCount=1';
  const before = (await admin.get(pendingUrl).expect(200)).body.pendingCount;
  await admin.delete('/api/attendance/leaves/' + pending._id).expect(200);
  const after = (await admin.get(pendingUrl).expect(200)).body;
  assert.equal(after.pendingCount, before - 1);
  assert.ok(!after.leaves.some(row => row._id === String(pending._id)));
  assert.equal((await User.findById(owner)).leaveBalance.casual, balanceBefore);
});
test('Validation, finance payments, payroll uniqueness and exports', async () => {
  await admin.post('/api/records/social-accounts').send({
    title: 'Unsupported',
    platform: 'TikTok',
    status: 'active'
  }).expect(400);
  await admin.post('/api/records/tasks').send({
    title: 'Bad progress',
    status: 'pending',
    priority: 'low',
    progress: 150
  }).expect(400);
  const invoice = (await admin.post('/api/records/invoices').send({
    title: 'Client invoice',
    amount: 1000,
    status: 'sent'
  }).expect(201)).body;
  const results = await Promise.all([admin.post(`/api/records/invoices/${invoice._id}/payments`).send({
    amount: 700,
    reference: 'PAY-1',
    date: today()
  }), admin.post(`/api/records/invoices/${invoice._id}/payments`).send({
    amount: 700,
    reference: 'PAY-2',
    date: today()
  })]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const paid = await admin.post(`/api/records/invoices/${invoice._id}/payments`).send({
    amount: 300,
    reference: 'PAY-3',
    date: today()
  }).expect(200);
  assert.equal(paid.body.balance, 0);
  assert.equal(paid.body.paymentStatus, 'paid');
  await admin.patch(`/api/records/invoices/${invoice._id}`).send({
    amount: 1500
  }).expect(409);
  await admin.delete(`/api/records/invoices/${invoice._id}`).expect(409);
  const salaryBody = {
    title: 'Salary',
    assignedTo: employee._id,
    month: today().slice(0, 7),
    basic: 30000,
    allowances: 2000,
    deductions: 1000
  };
  const salary = (await admin.post('/api/records/salaries').send(salaryBody).expect(201)).body;
  assert.equal(salary.net, 31000);
  await admin.post('/api/records/salaries').send(salaryBody).expect(409);
  await admin.post(`/api/records/salaries/${salary._id}/disburse`).expect(200);
  await admin.post(`/api/records/salaries/${salary._id}/disburse`).expect(409);
  const pdf = await admin.get('/api/records/invoices/export/pdf').expect(200);
  assert.equal(pdf.headers['content-type'], 'application/pdf');
  const excel = await admin.get('/api/attendance/report/excel?month=' + today().slice(0, 7)).expect(200);
  assert.match(excel.headers['content-type'], /spreadsheetml/);
  const dash = await admin.get('/api/dashboard').expect(200);
  assert.equal(dash.body.finance.revenue, 1000);
});
test('Role configuration and revoked sessions', async () => {
  await admin.put('/api/roles/Administration').send({
    read: ['tasks'],
    write: ['tasks'],
    manage: []
  }).expect(400);
  await worker.get('/api/audit').expect(403);
  await worker.post('/api/auth/logout').expect(200);
  await worker.get('/api/auth/me').expect(401);
  assert.ok((await Record.countDocuments()) > 0);
});
test('Cross-module codes, project milestones, report periods and broadcasts', async () => {
  const mediaOwner = (await admin.post('/api/employees').send(employeeInput({
    name: 'Cross Module Handler',
    email: 'cross.module.handler@integration.test',
    role: 'Social Media Handler',
    password: 'CrossModule@Test123'
  })).expect(201)).body;
  const social = (await admin.post('/api/records/social-accounts').send({
    title: 'Company Instagram',
    platform: 'Instagram',
    status: 'active',
    assignedTo: mediaOwner._id
  }).expect(201)).body;
  const post = (await admin.post('/api/records/social-posts').send({
    title: 'Launch story',
    platform: 'Instagram',
    status: 'scheduled',
    account: social._id,
    scheduledDate: today(),
    assignedTo: mediaOwner._id
  }).expect(201)).body;
  assert.notEqual(social.code, post.code);
  assert.equal((await other.get('/api/records/social-posts').expect(403)).status, 403);
  const project = (await admin.post('/api/records/projects').send({
    title: 'Website launch',
    status: 'active',
    assignedTo: peer._id
  }).expect(201)).body;
  await admin.post(`/api/records/projects/${project._id}/milestones`).send({
    title: 'Design sign-off',
    deadline: today()
  }).expect(201);
  let detail = (await admin.get(`/api/records/projects/${project._id}`).expect(200)).body;
  assert.equal(detail.milestones.length, 1);
  await other.patch(`/api/records/projects/${project._id}/milestones/${detail.milestones[0]._id}`).send({
    completed: true
  }).expect(403);
  await admin.patch(`/api/records/projects/${project._id}/milestones/${detail.milestones[0]._id}`).send({
    completed: true
  }).expect(200);
  await admin.post('/api/records/announcements').send({
    title: 'Company update',
    description: 'A new internal announcement.'
  }).expect(201);
  assert.ok((await other.get('/api/notifications').expect(200)).body.some(n => n.title === 'Company update'));
  await other.post('/api/records/work-reports').send({
    title: 'Today’s work',
    reportDate: today()
  }).expect(201);
  assert.equal((await other.get(`/api/records/work-reports?from=${today()}&to=${today()}`).expect(200)).body.total, 1);
  await admin.get('/api/records/communications/export/excel').expect(200);
  const first = (await admin.post('/api/notifications/deadlines').expect(200)).body.message;
  const second = (await admin.post('/api/notifications/deadlines').expect(200)).body.message;
  assert.match(second, /^0 new/);
});
test('Reference account seeding is repeatable and never resets existing credentials', async () => {
  const credentialsFile = path.join(tmp, 'seed-credentials.json');
  const before = await User.findOne({
    employeeCode: 'SIT001'
  }).select('+password');
  const first = await seed({
    credentialsFile
  });
  assert.equal(first.created.length, 6);
  assert.equal(first.preserved.length, 1);
  const firstReport = JSON.parse(fs.readFileSync(credentialsFile, 'utf8'));
  assert.equal(firstReport.accounts.length, 6);
  assert.ok(firstReport.accounts.every(a => a.password.length >= 12));
  assert.equal(new Set(firstReport.accounts.map(a => a.password)).size, 6);
  const second = await seed({
    credentialsFile
  });
  assert.equal(second.created.length, 0);
  assert.equal(second.preserved.length, 7);
  const after = await User.findOne({
    employeeCode: 'SIT001'
  }).select('+password');
  assert.equal(after.password, before.password);
  for (const account of referenceAccounts.filter(a => a.role !== 'Super Admin')) assert.equal(await User.countDocuments({
    email: account.email
  }), 1);
});
test('Production origin checks work behind the VPS reverse proxy', async () => {
  const original = config.production;
  config.production = true;
  try {
    const sameSite = await request(app).post('/api/auth/login').set('Host', 'mis.example.com').set('X-Forwarded-Proto', 'https').set('Origin', 'https://mis.example.com').send({});
    assert.equal(sameSite.status, 400);
    assert.equal(sameSite.headers['access-control-allow-origin'], 'https://mis.example.com');
    await request(app).post('/api/auth/login').set('Host', 'mis.example.com').set('X-Forwarded-Proto', 'https').set('Origin', 'https://untrusted.example').send({}).expect(403);
  } finally {
    config.production = original;
  }
});
test('Production CAPTCHA and session cookies support HTTP and stay Secure over HTTPS', async () => {
  const original = config.production;
  config.production = true;
  try {
    const guest = request.agent(app),
      credentials = {
        identifier: 'SIT001',
        password: adminPassword
      };
    let c = await challenge(guest);
    assert.doesNotMatch(c.setCookie, /; Secure(?:;|$)/i);
    const login = await guest.post('/api/auth/login').send({
      ...credentials,
      captchaId: c.id,
      captchaAnswer: c.answer
    }).expect(200);
    const httpSession = login.headers['set-cookie'].find(value => value.startsWith('mis_session='));
    assert.doesNotMatch(httpSession, /; Secure(?:;|$)/i);
    assert.match(httpSession, /HttpOnly/);
    assert.match(httpSession, /SameSite=Strict/);
    await guest.get('/api/auth/me').expect(200);
    c = await challenge(request(app), {
      'X-Forwarded-Proto': 'https'
    });
    assert.match(c.setCookie, /; Secure(?:;|$)/i);
    const secureLogin = await request(app).post('/api/auth/login').set('X-Forwarded-Proto', 'https').set('Cookie', c.cookie).send({
      ...credentials,
      captchaId: c.id,
      captchaAnswer: c.answer
    }).expect(200);
    assert.match(secureLogin.headers['set-cookie'].find(value => value.startsWith('mis_session=')), /; Secure(?:;|$)/i);
  } finally {
    config.production = original;
  }
});
test('Employee social profiles save atomically, stay scoped and preserve unrelated updates', async () => {
  await signIn(worker, {
    identifier: employee.employeeCode,
    password: 'WorkerPassword@Test123'
  });
  const credentials = {
    name: 'Social Handler One',
    email: 'handler.one@integration.test',
    role: 'Social Media Handler',
    password: 'HandlerPassword@Test123'
  };
  const profiles = [{
    platform: 'Facebook',
    username: '@office.fb',
    url: 'https://facebook.com/office.fb'
  }, {
    platform: 'Instagram',
    username: '@office.ig',
    url: 'https://instagram.com/office.ig'
  }, {
    platform: 'X',
    username: '@office_x',
    url: 'https://x.com/office_x'
  }];
  const created = (await admin.post('/api/employees').send(employeeInput({
    ...credentials,
    socialAccounts: profiles
  })).expect(201)).body;
  assert.equal(created.socialAccounts.length, 3);
  assert.equal(created.socialAccounts[0].username, 'office.fb');
  assert.equal(created.password, undefined);
  const handler = request.agent(app);
  await signIn(handler, {
    identifier: created.employeeCode,
    password: credentials.password
  });
  assert.equal((await handler.get('/api/records/social-accounts').expect(200)).body.total, 3);
  assert.equal((await handler.get('/api/employees/' + created._id + '/social-accounts').expect(200)).body.length, 3);
  await worker.get('/api/employees/' + created._id + '/social-accounts').expect(403);
  await admin.patch('/api/employees/' + created._id).send({
    confirmationPassword: adminPassword,
    phone: '9876543210'
  }).expect(200);
  assert.equal((await admin.get('/api/employees/' + created._id + '/social-accounts')).body.length, 3);
  const before = await User.findById(created._id);
  await admin.patch('/api/employees/' + created._id).send({
    confirmationPassword: adminPassword,
    name: 'Must roll back',
    socialAccounts: [{
      _id: String(new mongoose.Types.ObjectId()),
      platform: 'X',
      username: 'intruder',
      url: 'https://x.com/intruder'
    }]
  }).expect(400);
  assert.equal((await User.findById(created._id)).name, before.name);
  assert.equal((await admin.get('/api/employees/' + created._id + '/social-accounts')).body.length, 3);
  const retained = created.socialAccounts.slice(0, 2).map(({
    _id,
    platform,
    title,
    username,
    url,
    followers,
    status
  }) => ({
    _id,
    platform,
    title,
    username,
    url,
    followers,
    status
  }));
  await admin.patch('/api/employees/' + created._id).send({
    confirmationPassword: adminPassword,
    socialAccounts: retained
  }).expect(200);
  assert.equal((await handler.get('/api/records/social-accounts')).body.total, 2);
  assert.equal(await Record.countDocuments({
    module: 'social-accounts',
    assignedTo: created._id,
    archived: true
  }), 1);
  await admin.post('/api/employees').send(employeeInput({
    ...credentials,
    email: 'invalid-profile@integration.test',
    socialAccounts: [{
      platform: 'Instagram',
      username: 'valid',
      url: 'javascript:alert(1)'
    }]
  })).expect(400);
  assert.equal(await User.exists({
    email: 'invalid-profile@integration.test'
  }), null);
  const dept = (await admin.post('/api/employees/departments').send({
    name: 'Digital Operations'
  }).expect(201)).body;
  assert.equal(dept.name, 'Digital Operations');
  assert.ok((await handler.get('/api/employees/departments')).body.includes('Digital Operations'));
});
test('Batch employee IDs reject duplicates and enforce HR role boundaries', async () => {
  const make = (name, email, role = 'Employee') => ({
    name,
    email,
    role,
    password: 'BatchPassword@Test123'
  });
  const rows = [make('Batch Employee A', 'batch.a@integration.test'), make('Batch Employee B', 'batch.b@integration.test')];
  const created = (await admin.post('/api/employees/bulk').send(employeeBatchInput({
    employees: rows
  })).expect(201)).body;
  assert.equal(created.length, 2);
  assert.notEqual(created[0].employeeCode, created[1].employeeCode);
  assert.equal(Number(created[1].employeeCode.slice(3)) - Number(created[0].employeeCode.slice(3)), 1);
  assert.ok(created.every(row => !row.password));
  await admin.post('/api/employees/bulk').send(employeeBatchInput({
    employees: [make('Duplicate A', 'duplicate@integration.test'), make('Duplicate B', 'duplicate@integration.test')]
  })).expect(400);
  assert.equal(await User.exists({
    email: 'duplicate@integration.test'
  }), null);
  await admin.post('/api/employees/bulk').send(employeeBatchInput({
    employees: [make('Existing', 'batch.a@integration.test'), make('Not Created', 'not.created@integration.test')]
  })).expect(409);
  assert.equal(await User.exists({
    email: 'not.created@integration.test'
  }), null);
  const hrProfile = (await admin.post('/api/employees').send(employeeInput(make('HR Operator', 'hr.operator@integration.test', 'HR Manager'))).expect(201)).body;
  const hr = request.agent(app);
  await signIn(hr, {
    identifier: hrProfile.employeeCode,
    password: 'BatchPassword@Test123'
  });
  await hr.post('/api/employees/bulk').send(employeeBatchInput({
    employees: [make('Forbidden Admin', 'forbidden.admin@integration.test', 'Super Admin')]
  })).expect(403);
  await worker.post('/api/employees/bulk').send(employeeBatchInput({
    employees: [make('Forbidden Employee', 'forbidden.employee@integration.test')]
  })).expect(403);
});
test('HR manual attendance keeps GPS and is audited; worker cannot change it', async () => {
  const record = await mongoose.model('Attendance').findOne({
    employee: employee._id,
    date: today()
  });
  const entry = {
    employee: employee._id,
    date: today(),
    status: 'present',
    hours: 8,
    lateMinutes: 0,
    notes: 'Approved correction after attendance review'
  };
  await worker.post('/api/attendance/manual').send(entry).expect(403);
  const saved = (await admin.post('/api/attendance/manual').send(entry).expect(200)).body;
  assert.equal(saved.manual, true);
  assert.equal(saved.hours, 8);
  assert.deepEqual(saved.gpsCheckIn, record.gpsCheckIn);
  assert.ok(await mongoose.model('Audit').exists({
    module: 'attendance',
    action: /Recorded manual attendance/
  }));
  await admin.post('/api/attendance/manual').send({
    ...entry,
    status: 'absent',
    hours: 8
  }).expect(400);
  await admin.post('/api/attendance/manual').send({
    ...entry,
    date: '2099-01-01'
  }).expect(400);
});
test('Social accounts and owner-only Pages retain role isolation', async () => {
  const make = async (name, email) => (await admin.post('/api/employees').send(employeeInput({
    name,
    email,
    role: 'Social Media Handler',
    password: 'MediaHandler@Test123'
  })).expect(201)).body;
  const one = await make('Page Handler A', 'page.a@integration.test'),
    two = await make('Page Handler B', 'page.b@integration.test'),
    outsider = await make('Other Handler', 'page.c@integration.test');
  const a = request.agent(app),
    b = request.agent(app),
    c = request.agent(app);
  for (const [agent, person] of [[a, one], [b, two], [c, outsider]]) await signIn(agent, {
    identifier: person.employeeCode,
    password: 'MediaHandler@Test123'
  });
  const account = (await admin.post('/api/records/social-accounts').send({
    title: 'Page Social Account',
    platform: 'Facebook',
    username: 'page.account',
    url: 'https://facebook.com/page.account',
    assignedTo: one._id,
    status: 'active'
  }).expect(201)).body;
  const page = (await admin.post('/api/records/facebook-pages').send({
    title: 'Shared Page',
    assignedTo: one._id,
    team: [two._id],
    followers: 100,
    likes: 30,
    status: 'active'
  }).expect(201)).body;
  await b.get('/api/records/facebook-pages/' + page._id).expect(404);
  await c.get('/api/records/facebook-pages/' + page._id).expect(404);
  await a.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    title: 'Wrong platform',
    platform: 'Instagram',
    account: account._id,
    entryDate: today(),
    reach: 20
  }).expect(400);
  await a.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    title: 'Daily profile metrics',
    platform: 'Facebook',
    account: account._id,
    page: page._id,
    entryDate: today(),
    username: 'page.account',
    url: 'https://facebook.com/page.account',
    reach: 123,
    followers: 110,
    description: 'Daily campaign results'
  }).expect(201);
  await b.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    title: 'Other handler metrics',
    platform: 'Facebook',
    page: page._id,
    entryDate: today(),
    reach: 50
  }).expect(403);
  const summary = (await a.get('/api/records/social-metrics/summary?from=' + today() + '&to=' + today())).body;
  assert.equal(summary.totals.reach, 123);
  assert.equal(summary.totals.impressions, undefined);
  assert.equal(summary.totals.followers, 110);
  assert.equal((await c.get('/api/records/social-metrics/summary')).body.total, 0);
  await a.post('/api/records/social-posts').send({
    title: 'Self approval',
    platform: 'Facebook',
    account: account._id,
    status: 'approved'
  }).expect(403);
  const detail = (await admin.get('/api/records/facebook-pages/' + page._id).expect(200)).body;
  assert.equal(detail.related.find(group => group.module === 'social-metrics').rows.length, 1);
  const directory = (await admin.get('/api/employees')).body.find(employee => employee._id === one._id);
  assert.ok(directory.socialAccounts.some(profile => profile.username === 'page.account'));
});
test('Video file categories and revision decisions are tracked and cannot be self-approved', async () => {
  const editorProfile = (await admin.post('/api/employees').send(employeeInput({
    name: 'Video Operator',
    email: 'video.operator@integration.test',
    role: 'Video Editor',
    password: 'VideoPassword@Test123'
  })).expect(201)).body;
  const editor = request.agent(app);
  await signIn(editor, {
    identifier: editorProfile.employeeCode,
    password: 'VideoPassword@Test123'
  });
  const project = (await admin.post('/api/records/video-projects').send({
    title: 'Legacy video production',
    assignedTo: editorProfile._id,
    status: 'editing',
    deliveryStatus: 'not_delivered',
    clientName: 'Campaign client'
  }).expect(201)).body;
  const video = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(32)]);
  await editor.post('/api/records/video-projects/' + project._id + '/attachments').field('category', 'raw').attach('file', video, {
    filename: 'raw.mp4',
    contentType: 'video/mp4'
  }).expect(201);
  await editor.post('/api/records/video-projects/' + project._id + '/revisions').send({
    notes: 'First cut ready for review',
    status: 'submitted'
  }).expect(201);
  await editor.post('/api/records/video-projects/' + project._id + '/revisions').send({
    notes: 'Attempted self approval',
    status: 'approved'
  }).expect(403);
  await editor.patch('/api/records/video-projects/' + project._id).send({
    deliveryStatus: 'delivered'
  }).expect(403);
  await admin.post('/api/records/video-projects/' + project._id + '/revisions').send({
    notes: 'Please adjust the intro',
    status: 'revision_required'
  }).expect(201);
  const detail = (await editor.get('/api/records/video-projects/' + project._id)).body;
  assert.equal(detail.attachments[0].category, 'raw');
  assert.equal(detail.revisions.length, 2);
  assert.equal(detail.data.status, 'revision_required');
  await other.get('/api/records/video-projects/' + project._id).expect(403);
});
test('Work monitoring and exports preserve read-only access and financial privacy', async () => {
  const project = (await admin.post('/api/records/projects').send({
    title: 'Private budget project',
    assignedTo: employee._id,
    team: [peer._id],
    budget: 123456,
    status: 'active'
  }).expect(201)).body;
  const monitorView = (await monitor.get('/api/records/projects/' + project._id).expect(200)).body;
  assert.equal(monitorView.data.budget, undefined);
  const summary = (await monitor.get('/api/work-monitoring?period=weekly').expect(200)).body;
  assert.ok(summary.rows.some(row => row._id === employee._id));
  assert.ok(summary.rows.every(row => row.salary === undefined && row.attendanceDays === null && row.hours === null));
  const own = (await worker.get('/api/work-monitoring').expect(200)).body;
  assert.equal(own.rows.length, 1);
  assert.equal(own.rows[0]._id, employee._id);
  await worker.get('/api/work-monitoring/employees/' + peer._id).expect(403);
  const work = (await monitor.get('/api/work-monitoring/employees/' + employee._id).expect(200)).body;
  assert.ok(work.every(group => !['salaries', 'invoices', 'expenses'].includes(group.module)));
  assert.ok(work.flatMap(group => group.rows).every(row => row.data.budget === undefined));
  await monitor.get('/api/work-monitoring/export/excel?period=monthly').expect(200).expect('Content-Type', /spreadsheetml/);
  await monitor.post('/api/attendance/manual').send({}).expect(403);
});
test('Office helper returns scoped live data and cannot expose restricted modules', async () => {
  const response = (await worker.post('/api/assistant').send({
    message: 'Summarize tasks'
  }).expect(200)).body;
  assert.match(response.answer, /tasks:/);
  assert.ok(response.links.every(link => link.url === '/modules/tasks'));
  await worker.post('/api/assistant').send({
    message: 'Social media overview'
  }).expect(403);
  await monitor.post('/api/assistant').send({
    message: 'Attendance today'
  }).expect(403);
  await request(app).post('/api/assistant').send({
    message: 'Office report'
  }).expect(401);
  await admin.post('/api/assistant').send({
    message: 'Office report'
  }).expect(200);
});
test('Existing reviews, single-record payroll exports and advanced filters remain compatible', async () => {
  const review = (await admin.post('/api/records/performance').send({
    title: 'Legacy three-score review',
    assignedTo: employee._id,
    month: today().slice(0, 7),
    quality: 90,
    delivery: 80,
    teamwork: 70
  }).expect(201)).body;
  assert.equal(review.score, 80);
  const invoice = (await admin.post('/api/records/invoices').send({
    title: 'Invoice with legacy tax fields',
    subtotal: 1000,
    tax: 180,
    status: 'sent'
  }).expect(201)).body;
  assert.equal(invoice.data.amount, 1180);
  const payment = (await admin.post('/api/records/invoices/' + invoice._id + '/payments').send({
    amount: 180,
    reference: 'UPI payment reference',
    method: 'upi',
    date: today()
  }).expect(200)).body;
  assert.equal(payment.payments[0].method, 'upi');
  assert.equal(payment.balance, 1000);
  const profile = await User.findOne({
    email: 'page.a@integration.test'
  });
  const records = (await admin.get('/api/records/social-metrics?employee=' + profile._id).expect(200)).body;
  const summary = (await admin.get('/api/records/social-metrics/summary?employee=' + profile._id).expect(200)).body;
  assert.equal(summary.total, records.total);
  assert.equal(summary.totals.reach, 123);
  assert.ok((await admin.get('/api/records/social-accounts?search=page%2Eaccount').expect(200)).body.rows.some(record => record.data.username === 'page.account'));
  await admin.get('/api/records/invoices/export/excel?recordId=' + invoice._id).expect(200).expect('Content-Type', /spreadsheetml/);
});
test('A manual absence does not block a later camera check-in or permit checkout without check-in', async () => {
  await admin.post('/api/attendance/manual').send({
    employee: peer._id,
    date: today(),
    status: 'absent',
    hours: 0,
    lateMinutes: 0,
    notes: 'Initial attendance placeholder'
  }).expect(200);
  const image = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(24)]);
  await other.post('/api/attendance/check-out').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(409);
  const row = (await other.post('/api/attendance/check-in').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(201)).body;
  assert.ok(row.checkIn);
  assert.ok(row.gpsCheckIn);
  assert.equal(row.inPhoto, undefined);
  assert.equal(row.notes, 'Initial attendance placeholder');
  assert.equal(await mongoose.model('Attendance').countDocuments({
    employee: peer._id,
    date: today()
  }), 1);
});
test('Monthly attendance exports, per-record audit and individual notifications retain ownership', async () => {
  await admin.get('/api/attendance/report/excel?month=' + today().slice(0, 7) + '&summary=1').expect(200).expect('Content-Type', /spreadsheetml/);
  const notification = await mongoose.model('Notification').create({
    user: employee._id,
    title: 'Owned notification',
    message: 'Private work alert'
  });
  const unreadBefore = (await worker.get('/api/notifications/unread-count').expect(200)).body.count;
  assert.ok(unreadBefore > 0);
  await other.patch('/api/notifications/' + notification._id + '/read').expect(404);
  await worker.patch('/api/notifications/' + notification._id + '/read').expect(200);
  assert.equal((await mongoose.model('Notification').findById(notification._id)).read, true);
  assert.equal((await worker.get('/api/notifications/unread-count').expect(200)).body.count, unreadBefore - 1);
  await worker.patch('/api/notifications/' + notification._id + '/read').expect(200);
  assert.equal((await worker.get('/api/notifications/unread-count').expect(200)).body.count, unreadBefore - 1);
  const task = await Record.findOne({
    module: 'tasks',
    assignedTo: employee._id
  });
  const detail = (await worker.get('/api/records/tasks/' + task._id).expect(200)).body;
  assert.ok(detail.history.length > 0);
  assert.ok(detail.history.every(event => event.ip === undefined));
});
test('Returned profile rows can be edited directly and incomplete legacy accounts stay untouched', async () => {
  const user = await User.findOne({
    email: 'handler.one@integration.test'
  });
  const profiles = (await admin.get('/api/employees/' + user._id + '/social-accounts').expect(200)).body;
  assert.ok(profiles.every(profile => profile.assignedTo === undefined && profile.client === undefined));
  await admin.patch('/api/employees/' + user._id).send({
    confirmationPassword: adminPassword,
    socialAccounts: profiles
  }).expect(200);
  const incomplete = (await admin.post('/api/records/social-accounts').send({
    title: 'Legacy account without profile link',
    platform: 'Instagram',
    assignedTo: user._id,
    status: 'active'
  }).expect(201)).body;
  const projected = (await admin.get('/api/employees/' + user._id + '/social-accounts')).body.find(profile => profile._id === incomplete._id);
  assert.equal(projected.username, '');
  assert.equal(projected.url, '');
  const version = (await User.findById(user._id)).tokenVersion;
  await admin.patch('/api/employees/' + user._id).send({
    confirmationPassword: adminPassword,
    name: user.name,
    role: user.role,
    phone: '1234567890'
  }).expect(200);
  assert.equal((await User.findById(user._id)).tokenVersion, version);
  assert.equal((await Record.findById(incomplete._id)).archived, false);
});
test('Employee profile social fields are restricted to Media Person and Social Media Handler', async () => {
  const socialAccounts = [{
    platform: 'Instagram',
    username: 'new.handler',
    url: 'https://instagram.com/new.handler'
  }];
  const make = (name, email, role) => ({
    name,
    email,
    role,
    password: 'RoleScopedPassword@Test123',
    socialAccounts
  });
  await admin.post('/api/employees').send(employeeInput(make('Unsupported Social Manager', 'unsupported.social@integration.test', 'Social Media Manager'))).expect(400);
  await admin.post('/api/employees').send(employeeInput(make('Unsupported Employee', 'unsupported.employee@integration.test', 'Employee'))).expect(400);
  assert.equal(await User.exists({
    email: 'unsupported.employee@integration.test'
  }), null);
  const media = (await admin.post('/api/employees').send(employeeInput(make('Media Reporter Profile', 'media.profile@integration.test', 'Media Person'))).expect(201)).body;
  assert.equal(media.socialAccounts.length, 1);
  const accountId = media.socialAccounts[0]._id;
  await admin.patch('/api/employees/' + media._id).send({
    confirmationPassword: adminPassword,
    role: 'Employee'
  }).expect(200);
  assert.equal((await Record.findById(accountId)).archived, false);
  await admin.patch('/api/employees/' + media._id).send({
    confirmationPassword: adminPassword,
    socialAccounts
  }).expect(400);
  await admin.post('/api/employees/bulk').send(employeeBatchInput({
    employees: [make('Unsupported Batch', 'unsupported.batch@integration.test', 'Accountant')]
  })).expect(400);
});
test('Employee attendance accepts valid selfies and legacy endpoints remain unavailable', async () => {
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'GPS Preview Employee',
    email: 'gps.preview@integration.test',
    role: 'Employee',
    password: 'GpsPreview@Test123'
  })).expect(201)).body;
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: person.employeeCode,
    password: 'GpsPreview@Test123'
  });
  const before = fs.readdirSync(tmp).sort();
  await actor.post('/api/attendance/check-in').field('gps', JSON.stringify({
    ...gps(),
    file: 'data:image/jpeg;base64,abc'
  })).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(400);
  await actor.post('/api/attendance/check-in').attach('file', Buffer.from('fake image'), 'selfie.jpg').expect(400);
  const row = (await actor.post('/api/attendance/check-in').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(201)).body;
  assert.equal(row.inPhoto, undefined);
  assert.equal(row.outPhoto, undefined);
  assert.equal(row.gpsCheckIn.distance, 0);
  const stored = await mongoose.model('Attendance').findById(row._id).select('+selfieCheckIn +selfieCheckInExpiresAt');
  assert.ok(stored.selfieCheckInExpiresAt > stored.checkIn);
  assert.deepEqual(fs.readdirSync(tmp).sort(), [...before, stored.selfieCheckIn].sort());
  await actor.get('/api/attendance/' + row._id + '/photo/in').expect(404);
  await admin.get('/api/attendance/' + row._id + '/photo/in?download=1').expect(404);
});
test('Only Super Admin with a correct password can delete attendance and both saved selfies', async () => {
  const {
    saveFile
  } = await import('../src/utils/files.js');
  const bytes = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(24)]);
  const make = () => saveFile({
    buffer: bytes,
    size: bytes.length,
    originalname: 'selfie.png'
  }, {
    photo: true
  }).file;
  const inPhoto = make(),
    outPhoto = make();
  const row = await mongoose.model('Attendance').create({
    employee: employee._id,
    date: '2026-02-03',
    inPhoto,
    outPhoto
  });
  const endpoint = '/api/attendance/' + row._id;
  await worker.delete(endpoint).send({
    password: 'WorkerPassword@Test123'
  }).expect(403);
  await admin.delete(endpoint).send({
    password: 'WrongPassword@Test123'
  }).expect(403);
  await admin.delete(endpoint).send({}).expect(400);
  assert.ok(await mongoose.model('Attendance').exists({
    _id: row._id
  }));
  assert.ok(fs.existsSync(path.join(tmp, inPhoto)));
  assert.ok(fs.existsSync(path.join(tmp, outPhoto)));
  await admin.delete(endpoint).send({
    password: adminPassword
  }).expect(200);
  assert.equal(await mongoose.model('Attendance').exists({
    _id: row._id
  }), null);
  assert.equal(fs.existsSync(path.join(tmp, inPhoto)), false);
  assert.equal(fs.existsSync(path.join(tmp, outPhoto)), false);
  await admin.get(endpoint + '/photo/in').expect(404);
  const log = await mongoose.model('Audit').findOne({
    recordId: String(row._id),
    action: 'Deleted attendance record'
  }).lean();
  assert.ok(log);
  assert.ok(!JSON.stringify(log).includes(adminPassword));
  await admin.delete(endpoint).send({
    password: adminPassword
  }).expect(404);
});
test('Failed photo cleanup keeps attendance locked and permits a safe deletion retry', async () => {
  const {
    saveFile,
    removePrivateFile
  } = await import('../src/utils/files.js');
  const bytes = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(24)]);
  const photo = saveFile({
    buffer: bytes,
    size: bytes.length,
    originalname: 'selfie.png'
  }, {
    photo: true
  }).file;
  const row = await mongoose.model('Attendance').create({
    employee: employee._id,
    date: '2026-02-04',
    inPhoto: photo
  });
  const unlink = mock.method(fs.promises, 'unlink', async () => {
    throw Object.assign(new Error('File busy'), {
      code: 'EACCES'
    });
  });
  try {
    await admin.delete('/api/attendance/' + row._id).send({
      password: adminPassword
    }).expect(503);
  } finally {
    unlink.mock.restore();
  }
  assert.equal((await mongoose.model('Attendance').findById(row._id)).deleting, true);
  await worker.get('/api/attendance/' + row._id + '/photo/in').expect(404);
  await admin.post('/api/attendance/manual').send({
    employee: employee._id,
    date: '2026-02-04',
    status: 'present',
    hours: 8,
    lateMinutes: 0,
    notes: 'Should not overwrite a deleting row'
  }).expect(409);
  await admin.delete('/api/attendance/' + row._id).send({
    password: adminPassword
  }).expect(200);
  assert.equal(fs.existsSync(path.join(tmp, photo)), false);
  await assert.rejects(removePrivateFile('../outside.jpg'), /Invalid private file/);
});
test('Daily metrics select assigned accounts and derive profile identity without repeated fields', async () => {
  const create = async (name, email, handle) => (await admin.post('/api/employees').send(employeeInput({
    name,
    email,
    role: 'Social Media Handler',
    password: 'DailyHandler@Test123',
    socialAccounts: [{
      platform: 'Instagram',
      title: name + ' Instagram',
      username: handle,
      url: 'https://www.instagram.com/' + handle
    }]
  })).expect(201)).body;
  const one = await create('Daily Handler One', 'daily.one@integration.test', 'daily.one'),
    two = await create('Daily Handler Two', 'daily.two@integration.test', 'daily.two');
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: one.employeeCode,
    password: 'DailyHandler@Test123'
  });
  const account = one.socialAccounts[0],
    otherAccount = two.socialAccounts[0];
  const options = (await actor.get('/api/records/social-metrics/accounts').expect(200)).body;
  assert.ok(options.some(option => option._id === account._id));
  assert.ok(options.every(option => option._id !== otherAccount._id));
  const created = (await actor.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    account: account._id,
    entryDate: '2026-12-01',
    posts: 3,
    followers: 1000,
    reach: 50,
    title: 'Forged name',
    username: 'spoofed',
    url: 'https://wrong.invalid'
  }).expect(201)).body;
  assert.equal(created.title, account.title);
  assert.equal(created.data.platform, 'Instagram');
  assert.equal(created.data.username, 'daily.one');
  assert.equal(created.data.url, account.url);
  assert.equal(created.assignedTo, one._id);
  await actor.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    account: otherAccount._id,
    entryDate: '2026-12-01',
    posts: 2
  }).expect(403);
  await actor.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    account: account._id,
    assignedTo: two._id,
    entryDate: '2026-12-01'
  }).expect(403);
  await actor.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    entryDate: '2026-12-01',
    posts: 2
  }).expect(400);
  await actor.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    account: account._id,
    entryDate: '2026-12-02',
    posts: 7,
    followers: 1100,
    reach: 70
  }).expect(201);
  const summary = (await actor.get('/api/records/social-metrics/summary?from=2026-12-01&to=2026-12-02').expect(200)).body;
  const instagram = summary.platforms.find(row => row._id === 'Instagram');
  assert.equal(instagram.posts, 10);
  assert.equal(instagram.reach, 120);
  assert.equal(instagram.followers, 1100);
  assert.equal(summary.totals.followers, 1100);
});
test('Archived metric accounts retain historical snapshots and cannot receive new data', async () => {
  const user = await User.findOne({
      email: 'daily.one@integration.test'
    }),
    account = await Record.findOne({
      module: 'social-accounts',
      assignedTo: user._id
    });
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: user.employeeCode,
    password: 'DailyHandler@Test123'
  });
  const metric = await Record.findOne({
    module: 'social-metrics',
    'data.account': String(account._id)
  });
  await admin.delete('/api/records/social-accounts/' + account._id).expect(200);
  assert.ok(!(await actor.get('/api/records/social-metrics/accounts')).body.some(option => option._id === String(account._id)));
  const edited = (await actor.patch('/api/records/social-metrics/' + metric._id).send({
    likes: 25,
    description: 'Updated daily figures'
  }).expect(200)).body;
  assert.equal(edited.title, metric.title);
  assert.equal(edited.data.url, metric.data.url);
  assert.equal(edited.data.account, metric.data.account);
  await actor.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    account: String(account._id),
    entryDate: today()
  }).expect(400);
});
test('Account dropdown includes owner-assigned Pages and more than one legacy page of accounts', async () => {
  const user = await User.findOne({
      email: 'daily.one@integration.test'
    }),
    otherUser = await User.findOne({
      email: 'daily.two@integration.test'
    });
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: user.employeeCode,
    password: 'DailyHandler@Test123'
  });
  const rows = Array.from({
    length: 105
  }, (_, index) => ({
    module: 'social-accounts',
    code: 'CHOICE-' + index,
    title: 'Assigned account ' + index,
    data: {
      platform: 'X',
      status: 'active',
      username: 'choice_' + index
    },
    assignedTo: user._id,
    createdBy: otherUser._id
  }));
  await Record.insertMany(rows);
  const page = (await admin.post('/api/records/facebook-pages').send({
    title: 'Owned Page for daily data',
    assignedTo: String(user._id),
    team: [String(otherUser._id)],
    status: 'active',
    url: 'https://facebook.com/team.daily'
  }).expect(201)).body;
  const options = (await actor.get('/api/records/social-metrics/accounts').expect(200)).body;
  assert.ok(options.length >= 106);
  assert.ok(options.some(option => option.title === 'Assigned account 104'));
  assert.ok(options.some(option => option._id === page._id && option.kind === 'page'));
  const saved = (await actor.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    page: page._id,
    entryDate: today(),
    posts: 2
  }).expect(201)).body;
  assert.equal(saved.data.platform, 'Facebook');
  assert.equal(saved.assignedTo, String(user._id));
  assert.equal(saved.data.url, 'https://facebook.com/team.daily');
});
test('Daily data options work with metrics-only permissions while preserving assignment isolation', async () => {
  await mongoose.model('Role').create({
    name: 'Metrics Reporter',
    read: ['social-metrics'],
    write: ['social-metrics'],
    manage: []
  });
  const user = (await admin.post('/api/employees').send(employeeInput({
    name: 'Metrics Only Employee',
    email: 'metrics.only@integration.test',
    role: 'Metrics Reporter',
    password: 'MetricsOnly@Test123'
  })).expect(201)).body;
  const account = await Record.create({
    module: 'social-accounts',
    code: 'LEGACY-METRICS-ONLY',
    title: 'Metrics only X account',
    assignedTo: user._id,
    createdBy: user._id,
    data: {
      title: 'Metrics only X account',
      platform: 'X',
      username: 'metrics_only',
      status: 'active'
    }
  });
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: user.employeeCode,
    password: 'MetricsOnly@Test123'
  });
  await actor.get('/api/records/social-accounts').expect(403);
  const options = (await actor.get('/api/records/social-metrics/accounts').expect(200)).body;
  assert.equal(options.length, 1);
  assert.equal(options[0].url, 'https://x.com/metrics_only');
  const saved = (await actor.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    account: account._id,
    entryDate: today(),
    reach: 18
  }).expect(201)).body;
  assert.equal(saved.title, account.title);
  assert.equal(saved.data.url, 'https://x.com/metrics_only');
});
test('New passwords require eight characters and every required character class', async () => {
  const {
    passwordIsStrong,
    PASSWORD_PATTERN
  } = await import('../../shared/password.js');
  const html = new RegExp('^(?:' + PASSWORD_PATTERN + ')$');
  for (const value of ['abc123!a', 'ABC123!A', 'Abcdefg!', 'Abcd1234', 'Abc123!', 'Abcd123 ']) {
    assert.equal(passwordIsStrong(value), false);
    assert.equal(html.test(value), false);
  }
  for (const value of ['Abcd123!', 'Abc1234_']) {
    assert.equal(passwordIsStrong(value), true);
    assert.equal(html.test(value), true);
  }
  const created = (await admin.post('/api/employees').send(employeeInput({
    name: 'Eight Character Password',
    email: 'eight.password@integration.test',
    role: 'Employee',
    password: 'Abcd123!'
  })).expect(201)).body;
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: created.employeeCode,
    password: 'Abcd123!'
  });
  await admin.post('/api/employees/' + created._id + '/reset-password').send({
    password: 'Abcd1234'
  }).expect(400);
  await admin.post('/api/employees/' + created._id + '/reset-password').send({
    password: 'Zyxw987!'
  }).expect(200);
  await actor.get('/api/auth/me').expect(401);
  await signIn(actor, {
    identifier: created.employeeCode,
    password: 'Zyxw987!'
  });
  await actor.post('/api/auth/password').send({
    currentPassword: 'Zyxw987!',
    newPassword: 'Pqrs456 '
  }).expect(400);
  await actor.post('/api/auth/password').send({
    currentPassword: 'Zyxw987!',
    newPassword: 'Pqrs456!'
  }).expect(200);
  await actor.get('/api/auth/me').expect(200);
  await admin.post('/api/employees/bulk').send(employeeBatchInput({
    employees: [{
      name: 'Weak Password Row',
      email: 'weak.batch@integration.test',
      role: 'Employee',
      password: 'abcdefgh'
    }]
  })).expect(400);
  assert.equal(await User.exists({
    email: 'weak.batch@integration.test'
  }), null);
});
test('Super Admin can update employee login IDs and emails without breaking internal links', async () => {
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'Identity Update User',
    email: 'identity.before@integration.test',
    role: 'Employee',
    password: 'Abcd123!'
  })).expect(201)).body;
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: person.employeeCode,
    password: 'Abcd123!'
  });
  const task = (await admin.post('/api/records/tasks').send({
    title: 'Stable identity assignment',
    assignedTo: person._id,
    status: 'pending',
    priority: 'medium'
  }).expect(201)).body;
  const changed = (await admin.patch('/api/employees/' + person._id).send({
    confirmationPassword: adminPassword,
    employeeCode: 'sit900',
    email: 'IDENTITY.AFTER@integration.test'
  }).expect(200)).body;
  assert.equal(changed._id, person._id);
  assert.equal(changed.employeeCode, 'SIT900');
  assert.equal(changed.email, 'identity.after@integration.test');
  assert.equal(changed.employeeCodeHistory, undefined);
  assert.equal((await actor.get('/api/auth/me').expect(200)).body.employeeCode, 'SIT900');
  assert.equal(String((await Record.findById(task._id)).assignedTo), person._id);
  const old = await challenge(request.agent(app));
  await request(app).post('/api/auth/login').set('Cookie', old.cookie).send({
    identifier: person.employeeCode,
    password: 'Abcd123!',
    captchaId: old.id,
    captchaAnswer: old.answer
  }).expect(401);
  await signIn(actor, {
    identifier: 'SIT900',
    password: 'Abcd123!'
  });
  await signIn(actor, {
    identifier: 'identity.after@integration.test',
    password: 'Abcd123!'
  });
  await admin.patch('/api/employees/' + person._id).send({
    confirmationPassword: adminPassword,
    employeeCode: peer.employeeCode,
    name: 'Should roll back'
  }).expect(409);
  assert.equal((await User.findById(person._id)).name, person.name);
  await admin.patch('/api/employees/' + person._id).send({
    confirmationPassword: adminPassword,
    email: 'admin@integration.test'
  }).expect(409);
  const next = (await admin.post('/api/employees').send(employeeInput({
    name: 'Next After Manual ID',
    email: 'next.manual.id@integration.test',
    role: 'Employee',
    password: 'Abcd123!'
  })).expect(201)).body;
  assert.equal(next.employeeCode, 'SIT901');
  await admin.patch('/api/employees/' + next._id).send({
    confirmationPassword: adminPassword,
    employeeCode: person.employeeCode
  }).expect(409);
  const hrPerson = await User.findOne({
    email: 'hr.operator@integration.test'
  });
  const hr = request.agent(app);
  await signIn(hr, {
    identifier: hrPerson.employeeCode,
    password: 'BatchPassword@Test123'
  });
  await hr.patch('/api/employees/' + person._id).send({
    employeeCode: 'SIT902'
  }).expect(403);
  await hr.patch('/api/employees/' + person._id).send({
    email: 'hr.changed@integration.test'
  }).expect(403);
  await actor.patch('/api/auth/profile').send({
    name: person.name,
    phone: '',
    address: '',
    employeeCode: 'SIT903'
  }).expect(400);
});
test('Super Admin can update their own employee ID and email from My Profile', async () => {
  const before = (await admin.get('/api/auth/me').expect(200)).body;
  const changed = (await admin.patch('/api/auth/profile').send({
    name: before.name,
    phone: before.phone || '',
    address: before.address || '',
    employeeCode: 'SIT950',
    email: 'admin.updated@integration.test'
  }).expect(200)).body;
  assert.equal(changed._id, before._id);
  assert.equal(changed.employeeCode, 'SIT950');
  assert.equal(changed.email, 'admin.updated@integration.test');
  assert.ok(changed.access);
  await admin.get('/api/dashboard').expect(200);
  await signIn(request.agent(app), {
    identifier: 'SIT950',
    password: adminPassword
  });
  const conflict = await admin.patch('/api/auth/profile').send({
    name: before.name,
    phone: '',
    address: '',
    employeeCode: 'SIT900',
    email: 'admin.conflict@integration.test'
  }).expect(409);
  assert.match(conflict.body.message, /employee ID/);
  assert.equal((await User.findById(before._id)).email, 'admin.updated@integration.test');
  await admin.patch('/api/auth/profile').send({
    name: before.name,
    phone: before.phone || '',
    address: before.address || '',
    employeeCode: before.employeeCode,
    email: before.email
  }).expect(200);
  assert.equal((await admin.get('/api/auth/me').expect(200)).body.employeeCode, before.employeeCode);
});
test('Legacy daily social and video reports preserve employee ownership and monitoring totals', async () => {
  const video = (await admin.post('/api/employees').send(employeeInput({
    name: 'Daily Video Editor',
    email: 'daily.video.editor@integration.test',
    role: 'Video Editor',
    password: 'VideoDaily@Test123'
  })).expect(201)).body;
  const editor = request.agent(app);
  await signIn(editor, {
    identifier: video.employeeCode,
    password: 'VideoDaily@Test123'
  });
  const report = (await editor.post('/api/records/work-reports').send({
    title: 'Edited client reel',
    description: 'Completed reel delivery',
    reportDate: today(),
    videosReceived: 4,
    videosEdited: 3,
    videosDelivered: 2,
    nextPlan: 'Edit backlog'
  }).expect(201)).body;
  assert.equal(String(report.assignedTo), video._id);
  assert.equal(report.data.videosCompleted, 3);
  await editor.post('/api/records/work-reports').send({
    title: 'Invalid decimal',
    videosReceived: 1.5
  }).expect(400);
  await editor.post('/api/records/work-reports').send({
    title: 'Spoofed owner',
    assignedTo: employee._id
  }).expect(403);
  await other.patch('/api/records/work-reports/' + report._id).send({
    videosEdited: 99
  }).expect(404);
  await editor.patch('/api/records/work-reports/' + report._id).send({
    videosEdited: 4
  }).expect(200);
  const summary = (await monitor.get('/api/work-monitoring?period=daily&to=' + today()).expect(200)).body.rows.find(row => row._id === video._id);
  assert.equal(summary.videosReceived, 4);
  assert.equal(summary.videosEdited, 4);
  assert.equal(summary.videosDelivered, 2);
  assert.equal(summary.submitted, true);
  assert.equal(summary.hours, null);
  const own = (await editor.get('/api/records/work-reports?employee=' + video._id).expect(200)).body;
  assert.equal(own.total, 1);
  const media = (await admin.post('/api/employees').send(employeeInput({
    name: 'Media Metrics Person',
    email: 'media.metrics.new@integration.test',
    role: 'Media Person',
    password: 'MediaDaily@Test123',
    socialAccounts: [{
      platform: 'Instagram',
      username: 'media.metrics.unique',
      url: 'https://instagram.com/media.metrics.unique'
    }]
  })).expect(201)).body;
  const mediaAgent = request.agent(app);
  await signIn(mediaAgent, {
    identifier: media.employeeCode,
    password: 'MediaDaily@Test123'
  });
  const options = (await mediaAgent.get('/api/records/social-metrics/accounts').expect(200)).body;
  const metric = (await mediaAgent.post('/api/records/social-metrics').send({
    postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
    account: options[0]._id,
    posts: 3,
    followers: 110,
    followersGained: 10
  }).expect(201)).body;
  assert.equal(String(metric.assignedTo), media._id);
  assert.equal((await mediaAgent.get('/api/records/social-metrics/summary').expect(200)).body.totals.followersGained, 10);
  await editor.get('/api/records/social-metrics/accounts').expect(403);
});
test('Administration can assign and reassign tasks without acquiring other edit permissions', async () => {
  const task = (await monitor.post('/api/work-monitoring/tasks').send({
    title: 'Administration assignment',
    assignedTo: employee._id,
    priority: 'medium',
    status: 'pending',
    deadline: today()
  }).expect(201)).body;
  assert.equal(String(task.assignedTo), String(employee._id));
  await worker.get('/api/records/tasks/' + task._id).expect(200);
  await worker.post('/api/work-monitoring/tasks').send({
    title: 'Escalation bypass',
    assignedTo: peer._id,
    priority: 'medium',
    status: 'pending'
  }).expect(403);
  await monitor.patch('/api/work-monitoring/tasks/' + task._id + '/assignment').send({
    assignedTo: peer._id,
    status: 'completed'
  }).expect(400);
  await monitor.patch('/api/work-monitoring/tasks/' + task._id + '/assignment').send({
    assignedTo: peer._id
  }).expect(200);
  await worker.get('/api/records/tasks/' + task._id).expect(404);
  await other.get('/api/records/tasks/' + task._id).expect(200);
  await monitor.patch('/api/records/tasks/' + task._id).send({
    status: 'completed'
  }).expect(403);
  await monitor.post('/api/records/projects').send({
    title: 'Forbidden',
    status: 'active'
  }).expect(403);
});
test('Employee onboarding reuses unassigned social profiles without offering cross-employee takeover', async () => {
  const account = (await admin.post('/api/records/social-accounts').send({
    title: 'Official standalone profile',
    platform: 'Instagram',
    username: 'standalone.claim.unique',
    url: 'https://instagram.com/standalone.claim.unique',
    status: 'active'
  }).expect(201)).body;
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'Profile Claim Handler',
    email: 'profile.claim@integration.test',
    role: 'Social Media Handler',
    password: 'ProfileClaim@Test123',
    socialAccounts: [{
      platform: 'Instagram',
      username: 'standalone.claim.unique',
      url: 'https://instagram.com/standalone.claim.unique'
    }]
  })).expect(201)).body;
  assert.equal(person.socialAccounts.length, 1);
  assert.equal(person.socialAccounts[0]._id, account._id);
  assert.equal(await Record.countDocuments({
    module: 'social-accounts',
    'data.username': 'standalone.claim.unique',
    archived: false
  }), 1);
  await admin.post('/api/employees').send(employeeInput({
    name: 'Takeover Handler',
    email: 'profile.takeover@integration.test',
    role: 'Social Media Handler',
    password: 'ProfileClaim@Test123',
    socialAccounts: [{
      platform: 'Instagram',
      username: 'standalone.claim.unique',
      url: 'https://instagram.com/standalone.claim.unique'
    }]
  })).expect(409);
  assert.equal(await User.exists({
    email: 'profile.takeover@integration.test'
  }), null);
});
test('Studio, finance and system reference pages respect role scope and preserve live values', async () => {
  const finance = (await admin.get('/api/finance-overview?month=' + today().slice(0, 7)).expect(200)).body;
  assert.equal(typeof finance.revenue, 'number');
  assert.equal(typeof finance.expenses, 'number');
  assert.ok(Array.isArray(finance.ledger));
  await admin.get('/api/finance-overview?month=2026-99').expect(400);
  await monitor.get('/api/finance-overview').expect(403);
  await worker.get('/api/system-overview').expect(403);
  const system = (await admin.get('/api/system-overview').expect(200)).body;
  assert.equal(system.database, 'connected');
  assert.equal(system.mongoUri, undefined);
  assert.equal(system.secret, undefined);
  const roster = (await admin.get('/api/studio-roster/video-projects').expect(200)).body;
  assert.ok(roster.some(row => row.email === undefined && row.role === 'Video Editor'));
  await worker.get('/api/studio-roster/video-projects').expect(403);
  const video = await User.findOne({
    email: 'daily.video.editor@integration.test'
  });
  const review = (await admin.post('/api/records/performance').send({
    title: 'Restored quality rating',
    assignedTo: String(video._id),
    month: today().slice(0, 7),
    qualityRating: 4.5
  }).expect(201)).body;
  assert.equal(review.data.quality, 90);
  assert.equal(review.score, 90);
  await admin.post('/api/records/performance').send({
    title: 'Out of range',
    assignedTo: String(video._id),
    month: today().slice(0, 7),
    qualityRating: 6
  }).expect(400);
  await monitor.post('/api/work-monitoring/tasks').send({
    title: 'Cannot pre-complete',
    assignedTo: String(video._id),
    priority: 'medium',
    status: 'completed',
    progress: 100
  }).expect(403);
});
test('Unused-account deletion verifies password, retires IDs, and retains employees with history', async () => {
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'Unused Account',
    email: 'unused.delete@integration.test',
    role: 'Employee',
    password: 'UnusedDelete@Test123'
  })).expect(201)).body;
  await worker.delete('/api/employees/' + person._id).send({
    password: 'irrelevant'
  }).expect(403);
  await admin.delete('/api/employees/' + person._id).send({
    password: 'incorrect'
  }).expect(403);
  assert.ok(await User.exists({
    _id: person._id
  }));
  await admin.delete('/api/employees/' + person._id).send({
    password: adminPassword
  }).expect(200);
  assert.equal(await User.exists({
    _id: person._id
  }), null);
  await admin.patch('/api/employees/' + peer._id).send({
    confirmationPassword: adminPassword,
    employeeCode: person.employeeCode
  }).expect(409);
  await admin.delete('/api/employees/' + employee._id).send({
    password: adminPassword
  }).expect(409);
  assert.ok(await User.exists({
    _id: employee._id
  }));
  const own = (await admin.get('/api/auth/me').expect(200)).body;
  await admin.delete('/api/employees/' + own._id).send({
    password: adminPassword
  }).expect(400);
});
test('Workflow permission upgrade runs once without reseeding users or resetting later role choices', async () => {
  const {
    Role
  } = await import('../src/models/index.js');
  const {
    upgradeWorkflowAccess
  } = await import('../src/utils/workflowAccess.js');
  const role = await Role.findOne({
    name: 'Media Person'
  });
  const original = {
    read: [...role.read],
    write: [...role.write]
  };
  await Role.updateOne({
    _id: role._id
  }, {
    $pull: {
      read: {
        $in: ['social-metrics', 'social-accounts', 'facebook-pages']
      },
      write: 'social-metrics'
    },
    $unset: {
      workflowVersion: 1
    }
  });
  const userCount = await User.countDocuments();
  await upgradeWorkflowAccess();
  const upgraded = await Role.findById(role._id);
  assert.ok(upgraded.read.includes('social-metrics'));
  assert.ok(upgraded.write.includes('social-metrics'));
  assert.equal(upgraded.workflowVersion, 1);
  await Role.updateOne({
    _id: role._id
  }, {
    $pull: {
      read: 'social-metrics'
    }
  });
  await upgradeWorkflowAccess();
  assert.equal((await Role.findById(role._id)).read.includes('social-metrics'), false);
  assert.equal(await User.countDocuments(), userCount);
  await Role.updateOne({
    _id: role._id
  }, {
    $set: original
  });
});
test('Deploy 4 editor metadata and project-wise logs preserve ownership and manager decisions', async () => {
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'Reference Four Editor',
    email: 'reference.four.editor@integration.test',
    role: 'Video Editor',
    password: 'ReferenceFour@Test123'
  })).expect(201)).body;
  const editor = request.agent(app);
  await signIn(editor, {
    identifier: person.employeeCode,
    password: 'ReferenceFour@Test123'
  });
  const project = (await admin.post('/api/records/video-projects').send({
    title: 'Reference Four Reel',
    assignedTo: person._id,
    status: 'assigned',
    videoType: 'Reel / Short',
    platform: 'Instagram / FB Reel',
    duration: '01:30',
    rawVideoUrl: 'https://drive.google.com/raw',
    revisionCount: 0,
    qualityRating: 4.5
  }).expect(201)).body;
  await editor.patch('/api/records/video-projects/' + project._id).send({
    status: 'editing_completed',
    duration: '45s',
    editedVideoUrl: 'https://example.com/edited.mp4',
    editorNotes: 'Captions complete',
    revisionCount: 2
  }).expect(200);
  await editor.patch('/api/records/video-projects/' + project._id).send({
    qualityRating: 5
  }).expect(403);
  await editor.patch('/api/records/video-projects/' + project._id).send({
    status: 'approved'
  }).expect(403);
  const batch = (await editor.post('/api/records/video-logs/bulk').send({
    entryDate: today(),
    entries: [{
      title: 'Reference Four Reel',
      videoProject: project._id,
      description: 'Cuts and captions',
      videosReceived: 3,
      videosEdited: 2,
      videosDelivered: 1,
      revisionsDone: 2,
      editingHours: 2.5,
      duration: '45s',
      status: 'delivered'
    }]
  }).expect(201)).body;
  assert.equal(batch.created, 1);
  const log = batch.rows[0];
  assert.equal(String(log.assignedTo), person._id);
  await other.get('/api/records/video-logs/' + log._id).expect(403);
  const anotherEditor = request.agent(app);
  await signIn(anotherEditor, {
    identifier: 'daily.video.editor@integration.test',
    password: 'VideoDaily@Test123'
  });
  await anotherEditor.get('/api/records/video-logs/' + log._id).expect(404);
  await editor.patch('/api/records/video-logs/' + log._id).send({
    editingHours: 3,
    videosEdited: 3
  }).expect(200);
  await editor.patch('/api/records/video-logs/' + log._id).send({
    assignedTo: peer._id
  }).expect(403);
  await editor.patch('/api/records/video-logs/' + log._id).send({
    qualityRating: 5
  }).expect(403);
  const own = (await editor.get('/api/work-monitoring?period=daily&to=' + today()).expect(200)).body.rows[0];
  assert.equal(own.editorLogs, 1);
  assert.equal(own.editingHours, 3);
  assert.equal(own.loggedVideosEdited, 3);
  assert.equal(own.videosEdited, 0);
  const before = await Record.countDocuments({
    module: 'video-logs'
  });
  await editor.post('/api/records/video-logs/bulk').send({
    entryDate: today(),
    entries: [{
      title: 'Valid first row',
      description: 'Valid',
      editingHours: 1
    }, {
      title: 'Invalid row',
      description: 'Invalid',
      editingHours: 25
    }]
  }).expect(400);
  assert.equal(await Record.countDocuments({
    module: 'video-logs'
  }), before);
  await editor.post('/api/records/video-logs/bulk').send({
    entryDate: today(),
    entries: [{
      title: 'Cross employee',
      description: 'No',
      assignedTo: peer._id
    }]
  }).expect(403);
  await editor.post('/api/records/video-logs/bulk').send({
    entryDate: today(),
    entries: [{
      title: 'Fraction',
      description: 'No',
      videosEdited: 1.5
    }]
  }).expect(400);
  await editor.delete('/api/records/video-logs/' + log._id).expect(200);
  assert.equal((await editor.get('/api/records/video-logs').expect(200)).body.total, 0);
  const manual = (await editor.post('/api/records/video-projects').send({
    title: 'Own manual video project',
    status: 'assigned',
    clientName: 'Internal brand',
    duration: '02:30'
  }).expect(201)).body;
  assert.equal(String(manual.assignedTo), person._id);
  await editor.patch('/api/records/video-projects/' + manual._id).send({
    title: 'Own updated brief',
    clientName: 'Updated brand'
  }).expect(200);
  await editor.post('/api/records/video-projects').send({
    title: 'Cannot assign someone else',
    status: 'assigned',
    assignedTo: peer._id
  }).expect(403);
  await editor.post('/api/records/video-projects').send({
    title: 'Cannot rate own work',
    status: 'assigned',
    qualityRating: 5
  }).expect(403);
  await editor.get('/api/records/video-projects?platform=' + encodeURIComponent('Instagram / FB Reel')).expect(200);
});
test('Deploy 4 bulk social/Page data is atomic and keeps X views, quotes and reposts separate', async () => {
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'Reference Four Handler',
    email: 'reference.four.handler@integration.test',
    role: 'Social Media Handler',
    password: 'ReferenceFour@Test123',
    socialAccounts: [{
      platform: 'X',
      username: 'reference.four.x',
      url: 'https://x.com/reference.four.x'
    }]
  })).expect(201)).body;
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: person.employeeCode,
    password: 'ReferenceFour@Test123'
  });
  const page = (await admin.post('/api/records/facebook-pages').send({
    title: 'Extended Page',
    pageId: '12345678',
    username: 'extended.page',
    status: 'active',
    assignedTo: person._id,
    location: 'Patna',
    websiteUrl: 'https://example.com',
    contactEmail: 'page@example.com',
    contactPhone: '1234567890',
    language: 'English',
    engagementRate: 5.5,
    verified: true,
    bio: 'Page description'
  }).expect(201)).body;
  const batch = (await actor.post('/api/records/social-metrics/bulk').send({
    entryDate: today(),
    entries: [{
      postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
      account: person.socialAccounts[0]._id,
      posts: 2,
      views: 150,
      quotes: 4,
      reposts: 8,
      reach: 20
    }, {
      postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
      page: page._id,
      posts: 1,
      shares: 5,
      reach: 200,
      followers: 99
    }]
  }).expect(201)).body;
  assert.equal(batch.created, 2);
  assert.equal(batch.rows[0].data.platform, 'X');
  assert.equal(batch.rows[1].data.url, 'https://www.facebook.com/extended.page');
  const summary = (await actor.get('/api/records/social-metrics/summary').expect(200)).body;
  assert.equal(summary.totals.views, 150);
  assert.equal(summary.totals.quotes, 4);
  assert.equal(summary.totals.reposts, 8);
  assert.equal(summary.daily.find(row => row._id.platform === 'X').views, 150);
  const before = await Record.countDocuments({
    module: 'social-metrics',
    assignedTo: person._id
  });
  await actor.post('/api/records/social-metrics/bulk').send({
    entryDate: today(),
    entries: [{
      postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
      account: person.socialAccounts[0]._id,
      views: 100
    }, {
      postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
      account: person.socialAccounts[0]._id,
      views: -1
    }]
  }).expect(400);
  assert.equal(await Record.countDocuments({
    module: 'social-metrics',
    assignedTo: person._id
  }), before);
  await other.post('/api/records/social-metrics/bulk').send({
    entryDate: today(),
    entries: [{
      postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
      page: page._id,
      reach: 999
    }]
  }).expect(403);
  await admin.patch('/api/records/facebook-pages/' + page._id).send({
    verified: 'false'
  }).expect(400);
  await admin.patch('/api/records/facebook-pages/' + page._id).send({
    engagementRate: 101
  }).expect(400);
});
test('Deploy 4 media topics and platform coverage remain structured, validated and scoped', async () => {
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'Reference Four Reporter',
    email: 'reference.four.reporter@integration.test',
    role: 'Media Person',
    password: 'ReferenceFour@Test123'
  })).expect(201)).body;
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: person.employeeCode,
    password: 'ReferenceFour@Test123'
  });
  const report = (await actor.post('/api/records/media-reports').send({
    title: 'Reference Four Topic',
    category: 'news_story',
    reportDate: today(),
    status: 'submitted',
    location: 'Buxar',
    videosDelivered: 2,
    socialChannels: {
      Instagram: {
        username: 'reporter',
        postUrl: 'https://instagram.com/p/example',
        likes: 10,
        comments: 3,
        shares: 2,
        reach: 50
      },
      X: {
        username: 'reporter',
        likes: 4,
        comments: 1,
        quotes: 2,
        shares: 3,
        reach: 100
      }
    }
  }).expect(201)).body;
  assert.equal(report.data.videosDelivered, 2);
  const summary = (await actor.get('/api/records/media-reports/summary').expect(200)).body;
  assert.equal(summary.totals.videosDelivered, 2);
  assert.equal(summary.coverage.find(row => row._id === 'X').quotes, 2);
  await other.get('/api/records/media-reports/' + report._id).expect(403);
  const anotherReporter = request.agent(app);
  await signIn(anotherReporter, {
    identifier: 'media.metrics.new@integration.test',
    password: 'MediaDaily@Test123'
  });
  await anotherReporter.get('/api/records/media-reports/' + report._id).expect(404);
  await actor.patch('/api/records/media-reports/' + report._id).send({
    socialChannels: {
      X: {
        postUrl: 'javascript:alert(1)'
      }
    }
  }).expect(400);
  await actor.patch('/api/records/media-reports/' + report._id).send({
    socialChannels: {
      X: {
        likes: -1
      }
    }
  }).expect(400);
  assert.equal((await actor.get('/api/records/media-reports?coveragePlatform=X').expect(200)).body.total, 1);
  assert.equal((await actor.get('/api/records/media-reports?coveragePlatform=Facebook').expect(200)).body.total, 0);
  await actor.get('/api/records/media-reports/export/excel').expect(200);
});
test('GPS geofencing checks radius, accuracy, freshness and Super Admin-only policy updates', async () => {
  const {
    haversine
  } = await import('../src/utils/geofence.js');
  assert.equal(haversine({
    latitude: 0,
    longitude: 0
  }, {
    latitude: 0,
    longitude: 0
  }), 0);
  assert.ok(Math.abs(haversine({
    latitude: 0,
    longitude: 0
  }, {
    latitude: 0,
    longitude: 1
  }) - 111194.93) < 1);
  assert.ok(Number.isFinite(haversine({
    latitude: 0,
    longitude: 0
  }, {
    latitude: 0,
    longitude: 180
  })));
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'GPS Radius Employee',
    email: 'gps.radius@integration.test',
    role: 'Employee',
    password: 'GpsRadius@Test123'
  })).expect(201)).body;
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: person.employeeCode,
    password: 'GpsRadius@Test123'
  });
  await actor.put('/api/attendance/office-location').send({
    latitude: 0,
    longitude: 0,
    name: 'Unauthorized'
  }).expect(403);
  await actor.put('/api/attendance/location-policy/' + person._id).send({
    mode: 'anywhere',
    radius: 10
  }).expect(403);
  const policy = (await actor.get('/api/attendance/location-policy').expect(200)).body;
  assert.equal(policy.users, undefined);
  await admin.put('/api/attendance/location-policy/' + person._id).send({
    mode: 'office',
    radius: 10
  }).expect(200);
  await actor.post('/api/attendance/check-in').field('gps', JSON.stringify({})).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(400);
  await actor.post('/api/attendance/check-in').field('gps', JSON.stringify(gps({
    latitude: 91
  }))).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(400);
  await actor.post('/api/attendance/check-in').field('gps', JSON.stringify(gps({
    timestamp: Date.now() - 180000
  }))).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(400);
  const lowPrecision = (await actor.post('/api/attendance/location-check').send(gps({
    accuracy: 64
  })).expect(200)).body;
  assert.equal(lowPrecision.distance, 0);
  assert.equal(lowPrecision.accuracy, 64);
  await actor.post('/api/attendance/location-check').send(gps({
    latitude: 25.61,
    accuracy: 5000
  })).expect(403);
  await actor.post('/api/attendance/check-in').field('gps', JSON.stringify(gps({
    latitude: 25.61
  }))).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(403);
  await actor.post('/api/attendance/location-check').send(gps({
    latitude: 25.61
  })).expect(403);
  await actor.post('/api/attendance/location-check').send({}).expect(400);
  const checked = (await actor.post('/api/attendance/location-check').send(gps()).expect(200)).body;
  assert.equal(checked.distance, 0);
  assert.equal(checked.radius, 10);
  assert.equal(await mongoose.model('Attendance').countDocuments({
    employee: person._id
  }), 0);
  const row = (await actor.post('/api/attendance/check-in').field('gps', JSON.stringify(gps({
    latitude: 25.60004,
    accuracy: 64
  }))).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(201)).body;
  assert.ok(row.gpsCheckIn.distance > 4 && row.gpsCheckIn.distance < 5);
  assert.equal(row.gpsCheckIn.radius, 10);
  assert.equal(row.gpsCheckIn.accuracy, 64);
  await actor.post('/api/attendance/check-out').field('gps', JSON.stringify(gps({
    latitude: 25.61
  }))).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(403);
  await admin.put('/api/attendance/location-policy/' + person._id).send({
    mode: 'anywhere',
    radius: 10
  }).expect(200);
  const out = (await actor.post('/api/attendance/check-out').field('gps', JSON.stringify(gps({
    latitude: 28.6,
    longitude: 77.2,
    accuracy: 100
  }))).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(200)).body;
  assert.equal(out.gpsCheckOut.mode, 'anywhere');
  assert.ok(out.gpsCheckOut.distance > 100000);
  await admin.put('/api/attendance/location-policy/' + person._id).send({
    mode: 'office',
    radius: 0
  }).expect(400);
  const {
    OfficeLocation
  } = await import('../src/utils/geofence.js');
  const office = await OfficeLocation.findByIdAndDelete('office');
  const second = (await admin.post('/api/employees').send(employeeInput({
    name: 'GPS Setup Employee',
    email: 'gps.setup@integration.test',
    role: 'Employee',
    password: 'GpsSetup@Test123'
  })).expect(201)).body;
  const secondActor = request.agent(app);
  await signIn(secondActor, {
    identifier: second.employeeCode,
    password: 'GpsSetup@Test123'
  });
  await secondActor.post('/api/attendance/check-in').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(409);
  await admin.put('/api/attendance/location-policy/' + second._id).send({
    mode: 'anywhere',
    radius: 20
  }).expect(200);
  await secondActor.post('/api/attendance/check-in').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(201);
  await admin.put('/api/attendance/office-location').send({
    latitude: office.latitude,
    longitude: office.longitude
  }).expect(200);
});
test('Social roles can add unlimited own accounts and Super Admin can add for either role', async () => {
  const {
    employeeSchema
  } = await import('../src/utils/validation.js');
  const {
    socialProfileUrl
  } = await import('../../shared/modules.js');
  const accounts = Array.from({
    length: 31
  }, (_, i) => ({
    platform: 'Instagram',
    title: 'Profile ' + i,
    username: 'unlimited.' + i,
    url: 'https://instagram.com/unlimited.' + i
  }));
  assert.ok(employeeSchema.safeParse(employeeInput({
    name: 'No Account Cap',
    email: 'no.cap@test.dev',
    role: 'Media Person',
    socialAccounts: accounts
  })).success);
  const many = (await admin.post('/api/employees').send(employeeInput({
    name: 'No Account Cap',
    email: 'no.cap@test.dev',
    role: 'Media Person',
    password: 'NoAccountCap@Test123',
    socialAccounts: accounts
  })).expect(201)).body;
  assert.equal(many.socialAccounts.length, 31);
  for (const role of ['Media Person', 'Social Media Handler']) {
    const tag = role === 'Media Person' ? 'media' : 'handler';
    const person = (await admin.post('/api/employees').send(employeeInput({
      name: 'Self Social ' + tag,
      email: 'self.social.' + tag + '@integration.test',
      role,
      password: 'SelfSocial@Test123'
    })).expect(201)).body;
    const actor = request.agent(app);
    await signIn(actor, {
      identifier: person.employeeCode,
      password: 'SelfSocial@Test123'
    });
    const account = (await actor.post('/api/records/social-accounts').send({
      title: 'Own ' + tag,
      platform: 'X',
      username: 'own.' + tag,
      url: 'https://x.com/own.' + tag,
      status: 'active'
    }).expect(201)).body;
    assert.equal(account.assignedTo, person._id);
    await actor.post('/api/records/social-accounts').send({
      title: 'Cannot assign',
      platform: 'X',
      status: 'active',
      assignedTo: employee._id
    }).expect(403);
    const managed = (await admin.post('/api/records/social-accounts').send({
      title: 'Admin added ' + tag,
      platform: 'Instagram',
      username: 'admin.' + tag,
      url: 'https://instagram.com/admin.' + tag,
      assignedTo: person._id,
      status: 'active'
    }).expect(201)).body;
    assert.equal(managed.assignedTo, person._id);
    const choices = (await actor.get('/api/records/social-metrics/accounts').expect(200)).body;
    assert.ok(choices.some(row => row._id === account._id));
    assert.ok(choices.some(row => row._id === managed._id));
    const metric = (await actor.post('/api/records/social-metrics').send({
      postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
      account: account._id,
      posts: 2,
      reposts: 5,
      quotes: 3,
      views: 100
    }).expect(201)).body;
    assert.equal(metric.data.reposts, 5);
    assert.equal(metric.data.quotes, 3);
    await actor.post('/api/records/social-metrics').send({
      postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'],
      account: account._id,
      impressions: 100
    }).expect(400);
    await worker.get('/api/records/social-accounts/' + account._id).expect(403);
  }
  await admin.post('/api/records/social-accounts').send({
    title: 'Invalid owner',
    platform: 'Facebook',
    status: 'active',
    assignedTo: employee._id
  }).expect(400);
});
test('Super Admin sets attendance radius or Anywhere when creating and editing employees', async () => {
  const make = (tag, extra = {}) => ({
    name: 'Radius ' + tag,
    email: 'radius.' + tag + '@integration.test',
    role: 'Employee',
    password: 'RadiusCreate@Test123',
    ...extra
  });
  const office = (await admin.post('/api/employees').send(employeeInput(make('office', {
    attendanceMode: 'office',
    attendanceRadius: 10
  }))).expect(201)).body;
  assert.equal(office.attendanceMode, 'office');
  assert.equal(office.attendanceRadius, 10);
  const anywhere = (await admin.post('/api/employees').send(employeeInput(make('anywhere', {
    attendanceMode: 'anywhere',
    attendanceRadius: 20
  }))).expect(201)).body;
  assert.equal(anywhere.attendanceMode, 'anywhere');
  const updated = (await admin.patch('/api/employees/' + office._id).send({
    confirmationPassword: adminPassword,
    attendanceRadius: 30
  }).expect(200)).body;
  assert.equal(updated.attendanceRadius, 30);
  assert.equal(updated.attendanceMode, 'office');
  const unchanged = (await admin.patch('/api/employees/' + office._id).send({
    confirmationPassword: adminPassword,
    phone: '9876543210'
  }).expect(200)).body;
  assert.equal(unchanged.attendanceRadius, 30);
  await admin.post('/api/employees').send(employeeInput(make('invalid', {
    attendanceRadius: 0
  }))).expect(400);
  await admin.patch('/api/employees/' + office._id).send({
    confirmationPassword: adminPassword,
    attendanceMode: 'invalid'
  }).expect(400);
  const manager = (await admin.post('/api/employees').send(employeeInput({
    name: 'Radius HR',
    email: 'radius.hr@integration.test',
    role: 'HR Manager',
    password: 'RadiusHR@Test123'
  })).expect(201)).body;
  const hr = request.agent(app);
  await signIn(hr, {
    identifier: manager.employeeCode,
    password: 'RadiusHR@Test123'
  });
  await hr.post('/api/employees').send(employeeInput(make('hrblocked', {
    attendanceRadius: 500
  }))).expect(403);
  await hr.patch('/api/employees/' + office._id).send({
    attendanceMode: 'anywhere'
  }).expect(403);
  await hr.post('/api/employees/bulk').send(employeeBatchInput({
    employees: [make('bulkblocked', {
      attendanceMode: 'anywhere'
    })]
  })).expect(403);
  const defaults = (await hr.post('/api/employees').send(employeeInput(make('default'))).expect(201)).body;
  assert.equal(defaults.attendanceMode, 'office');
  assert.equal(defaults.attendanceRadius, 20);
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: anywhere.employeeCode,
    password: 'RadiusCreate@Test123'
  });
  const policy = (await actor.get('/api/attendance/location-policy').expect(200)).body;
  assert.equal(policy.mode, 'anywhere');
  await actor.patch('/api/auth/profile').send({
    attendanceRadius: 10000
  }).expect(400);
});
test('Attendance duration displays hours/minutes and live hours stop at checkout or manual correction', async () => {
  const {
    attendanceHours,
    attendanceDuration,
    attendanceLateMinutes
  } = await import('../../shared/modules.js');
  assert.equal(attendanceDuration(70), '1 Hour 10 Min');
  assert.equal(attendanceDuration(59), '59 Min');
  assert.equal(attendanceDuration(167), '2 Hour 47 Min');
  assert.equal(attendanceDuration(60), '1 Hour');
  assert.equal(attendanceLateMinutes('2026-12-17T05:40:00Z', '10:00'), 70);
  assert.equal(attendanceLateMinutes('2026-12-17T03:30:00Z'), 0);
  assert.equal(attendanceLateMinutes('2026-12-17T04:30:00Z'), 0);
  assert.equal(attendanceLateMinutes('2026-12-17T19:30:00Z', '22:00', '06:00'), 180);
  const now = Date.now();
  assert.equal(attendanceHours({
    checkIn: new Date(now - 4200000),
    hours: 0
  }, now), 1.17);
  assert.equal(attendanceHours({
    checkIn: new Date(now - 4200000),
    hours: 8,
    manual: true
  }, now), 8);
  assert.equal(attendanceHours({
    checkIn: new Date(now - 4200000),
    checkOut: new Date(now - 60000),
    hours: 1.15
  }, now), 1.15);
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'Live Hours Worker',
    email: 'live.hours@integration.test',
    role: 'Employee',
    password: 'LiveHours@Test123'
  })).expect(201)).body;
  assert.equal(person.shiftStart, '10:00');
  assert.equal(person.shiftEnd, '18:00');
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: person.employeeCode,
    password: 'LiveHours@Test123'
  });
  const row = await mongoose.model('Attendance').create({
    employee: person._id,
    date: today(),
    checkIn: new Date(Date.now() - 4200000),
    hours: 0
  });
  const current = (await actor.get('/api/attendance/today').expect(200)).body;
  assert.ok(current.hours >= 1.16 && current.hours < 1.2);
  assert.equal(current.inProgress, true);
  const list = (await admin.get('/api/attendance?month=' + today().slice(0, 7)).expect(200)).body;
  assert.ok(list.find(record => record._id === String(row._id)).hours > 1);
  assert.equal((await mongoose.model('Attendance').findById(row._id)).hours, 0);
  await mongoose.model('Attendance').updateOne({
    _id: row._id
  }, {
    $set: {
      checkOut: new Date(),
      hours: 1.17
    }
  });
  assert.equal((await actor.get('/api/attendance/today').expect(200)).body.inProgress, false);
});
test('Only Super Admin can update shifts and later shift edits preserve recorded check-in snapshots', async () => {
  const {
    attendanceLateMinutes
  } = await import('../../shared/modules.js');
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'Shift Worker',
    email: 'shift.worker@integration.test',
    role: 'Employee',
    password: 'ShiftWorker@Test123',
    attendanceMode: 'anywhere'
  })).expect(201)).body;
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: person.employeeCode,
    password: 'ShiftWorker@Test123'
  });
  const endpoint = '/api/attendance/location-policy/' + person._id;
  await actor.put(endpoint).send({
    mode: 'anywhere',
    radius: 20,
    shiftStart: '10:00',
    shiftEnd: '18:00'
  }).expect(403);
  await admin.put(endpoint).send({
    mode: 'anywhere',
    radius: 20,
    shiftStart: '25:00'
  }).expect(400);
  await admin.put(endpoint).send({
    mode: 'anywhere',
    radius: 20,
    shiftStart: '10:00',
    shiftEnd: '18:00'
  }).expect(200);
  const row = (await actor.post('/api/attendance/check-in').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(201)).body;
  assert.equal(row.shiftStart, '10:00');
  assert.equal(row.shiftEnd, '18:00');
  assert.equal(row.lateMinutes, attendanceLateMinutes(row.checkIn, '10:00', '18:00'));
  await admin.put(endpoint).send({
    mode: 'anywhere',
    radius: 20,
    shiftStart: '11:00',
    shiftEnd: '19:00'
  }).expect(200);
  assert.equal((await mongoose.model('Attendance').findById(row._id)).shiftStart, '10:00');
  await admin.put(endpoint).send({
    mode: 'office',
    radius: 50
  }).expect(200);
  assert.equal((await User.findById(person._id)).shiftStart, '11:00');
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  await mongoose.model('Attendance').updateOne({
    _id: row._id
  }, {
    $set: {
      date: yesterday,
      checkIn: new Date(Date.now() - 3600000)
    }
  });
  assert.equal((await actor.get('/api/attendance/today').expect(200)).body._id, row._id);
  await actor.post('/api/attendance/check-in').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(409);
  await actor.post('/api/attendance/check-out').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(200);
});
test('Shift overtime starts after shift end and full shift hours and freezes at checkout', async () => {
  const {
    attendanceOvertimeMinutes
  } = await import('../../shared/modules.js');
  const row = {
    date: '2026-12-17',
    shiftStart: '10:00',
    shiftEnd: '18:00',
    checkIn: '2026-12-17T04:30:00Z'
  };
  assert.equal(attendanceOvertimeMinutes(row, new Date('2026-12-17T12:29:00Z')), 0);
  assert.equal(attendanceOvertimeMinutes(row, new Date('2026-12-17T13:40:00Z')), 70);
  assert.equal(attendanceOvertimeMinutes({
    ...row,
    checkOut: '2026-12-17T13:40:00Z'
  }, new Date('2026-12-18T00:00:00Z')), 70);
  assert.equal(attendanceOvertimeMinutes({
    ...row,
    checkIn: '2026-12-17T13:00:00Z',
    checkOut: '2026-12-17T13:40:00Z'
  }), 0);
  const lateStart = {...row, checkIn: '2026-12-17T05:30:00Z'};
  assert.equal(attendanceOvertimeMinutes({...lateStart, checkOut: '2026-12-17T13:30:00Z'}), 0);
  assert.equal(attendanceOvertimeMinutes({...lateStart, checkOut: '2026-12-17T14:00:00Z'}), 30);
  assert.equal(attendanceOvertimeMinutes({
    ...row, shiftStart: '22:00', shiftEnd: '06:00',
    checkIn: '2026-12-17T17:30:00Z', checkOut: '2026-12-18T02:00:00Z'
  }), 30);
  assert.equal(attendanceOvertimeMinutes({
    ...row,
    manual: true
  }, new Date('2026-12-17T13:40:00Z')), 0);
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'Overtime Worker',
    email: 'overtime.worker@integration.test',
    role: 'Employee',
    password: 'OvertimeWorker@Test123',
    attendanceMode: 'anywhere'
  })).expect(201)).body;
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: person.employeeCode,
    password: 'OvertimeWorker@Test123'
  });
  const entry = await mongoose.model('Attendance').create({
    ...row,
    employee: person._id,
    checkIn: new Date(Date.now() - 7200000),
    date: today()
  });
  const before = (await actor.get('/api/attendance/today').expect(200)).body;
  assert.ok(before.hours >= 2);
  assert.equal(before.overtimeMinutes, attendanceOvertimeMinutes(entry));
  const saved = (await actor.post('/api/attendance/check-out').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(200)).body;
  assert.equal(saved.overtimeMinutes, attendanceOvertimeMinutes(saved));
});
test('Default shift upgrade changes the previous default pair while preserving custom shifts', async () => {
  const {
    upgradeWorkflowAccess
  } = await import('../src/utils/workflowAccess.js');
  const old = await User.create({
    name: 'Old Default Shift',
    employeeCode: 'SIT880001',
    email: 'old.default.shift@integration.test',
    role: 'Employee',
    password: 'test-only-hash',
    shiftStart: '09:30',
    shiftEnd: ''
  });
  const custom = await User.create({
    name: 'Custom Shift',
    employeeCode: 'SIT880002',
    email: 'custom.shift@integration.test',
    role: 'Employee',
    password: 'test-only-hash',
    shiftStart: '11:00',
    shiftEnd: '19:00'
  });
  await upgradeWorkflowAccess();
  const changed = await User.findById(old._id),
    preserved = await User.findById(custom._id);
  assert.equal(changed.shiftStart, '10:00');
  assert.equal(changed.shiftEnd, '18:00');
  assert.equal(preserved.shiftStart, '11:00');
  assert.equal(preserved.shiftEnd, '19:00');
});
test('Designation choices set the matching access role on create, edit and batch creation', async () => {
  const one = (await admin.post('/api/employees').send(employeeInput({
    name: 'Designation Role User',
    email: 'designation.role@integration.test',
    role: 'Video Editor',
    designation: 'Other text',
    password: 'Designation@Test123'
  })).expect(201)).body;
  assert.equal(one.designation, 'Video Editor');
  assert.equal(one.role, 'Video Editor');
  const changed = (await admin.patch('/api/employees/' + one._id).send({
    confirmationPassword: adminPassword,
    role: 'Media Person',
    designation: 'Other text'
  }).expect(200)).body;
  assert.equal(changed.designation, 'Media Person');
  assert.equal(changed.role, 'Media Person');
  const batch = (await admin.post('/api/employees/bulk').send(employeeBatchInput({
    employees: [{
      name: 'Batch Designation',
      email: 'batch.designation@integration.test',
      role: 'Social Media Handler',
      designation: 'Unused label',
      password: 'Designation@Test123'
    }]
  })).expect(201)).body;
  assert.equal(batch[0].designation, batch[0].role);
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: changed.employeeCode,
    password: 'Designation@Test123'
  });
  await actor.get('/api/records/media-reports').expect(200);
  await actor.get('/api/records/video-projects').expect(403);
});
test('SIT identity updates retain ownership, reserve retired IDs and skip reserved numbers', async () => {
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'SIT Identity User',
    email: 'sit.identity@integration.test',
    role: 'Employee',
    password: 'SitIdentity@Test123'
  })).expect(201)).body;
  const actor = request.agent(app);
  await signIn(actor, {
    identifier: person.employeeCode,
    password: 'SitIdentity@Test123'
  });
  const before = await User.findById(person._id).select('+password');
  const task = await Record.create({
    module: 'tasks',
    code: 'SIT-IDENTITY-CHECK',
    title: 'Stable SIT assignment',
    assignedTo: person._id,
    createdBy: person._id,
    data: {
      status: 'pending'
    }
  });
  await admin.patch('/api/employees/' + person._id).send({
    confirmationPassword: adminPassword,
    employeeCode: 'SIT990001'
  }).expect(200);
  const after = await User.findById(person._id).select('+password');
  assert.equal(after.password, before.password);
  assert.ok(after.employeeCodeHistory.includes(person.employeeCode));
  assert.equal(String((await Record.findById(task._id)).assignedTo), person._id);
  assert.equal((await actor.get('/api/auth/me').expect(200)).body.employeeCode, 'SIT990001');
  await admin.patch('/api/employees/' + employee._id).send({
    confirmationPassword: adminPassword,
    employeeCode: person.employeeCode
  }).expect(409);
  await mongoose.model('Counter').updateOne({
    _id: 'employee'
  }, {
    $addToSet: {
      reservedCodes: 'SIT990002'
    }
  });
  await admin.patch('/api/employees/' + person._id).send({
    confirmationPassword: adminPassword,
    employeeCode: 'SIT990002'
  }).expect(409);
  const next = (await admin.post('/api/employees').send(employeeInput({
    name: 'Next Unreserved SIT',
    email: 'next.unreserved.sit@integration.test',
    role: 'Employee',
    password: 'SitIdentity@Test123'
  })).expect(201)).body;
  assert.equal(next.employeeCode, 'SIT990003');
});
test('Employee creation requires a department, address, a ten-digit phone and an explicit nonnegative salary', async () => {
  const make = tag => ({
    name: 'Required ' + tag,
    email: 'required.' + tag + '@integration.test',
    role: 'Employee',
    password: 'Required@Test123',
    phone: '9876543210',
    address: 'Patna office address',
    department: 'Operations',
    status: 'probation',
    salary: 0
  });
  for (const field of ['phone', 'address', 'salary', 'department']) {
    const body = make('missing.' + field);
    delete body[field];
    await admin.post('/api/employees').send(body).expect(400);
  }
  for (const [tag, changes] of [['short', {
    phone: '987654321'
  }], ['long', {
    phone: '98765432101'
  }], ['letters', {
    phone: '98765abc10'
  }], ['empty.address', {
    address: '   '
  }], ['negative.salary', {
    salary: -1
  }], ['blank.salary', {
    salary: ''
  }]]) await admin.post('/api/employees').send({
    ...make(tag),
    ...changes
  }).expect(400);
  const created = (await admin.post('/api/employees').send(make('valid')).expect(201)).body;
  assert.equal(created.phone, '+919876543210');
  assert.equal(created.salary, 0);
  const full = (await admin.post('/api/employees').send({
    ...make('country.prefix'),
    phone: '+919876543210'
  }).expect(201)).body;
  assert.equal(full.phone, '+919876543210');
  await admin.patch('/api/employees/' + created._id).send({
    confirmationPassword: adminPassword,
    phone: '12345'
  }).expect(400);
  await admin.patch('/api/employees/' + created._id).send({
    confirmationPassword: adminPassword,
    address: ''
  }).expect(400);
  const updated = (await admin.patch('/api/employees/' + created._id).send({
    confirmationPassword: adminPassword,
    name: 'Required Details Preserved'
  }).expect(200)).body;
  assert.equal(updated.phone, created.phone);
  assert.equal(updated.address, created.address);
  assert.equal(updated.department, 'Operations');
  assert.equal(updated.designation, created.designation);
  assert.equal(updated.status, 'probation');
  await admin.post('/api/employees/bulk').send({
    employees: [{
      ...make('batch.invalid'),
      phone: ''
    }]
  }).expect(400);
});
test('Manual attendance identifies the person and role that recorded it without accepting spoofed attribution', async () => {
  const person = (await admin.post('/api/employees').send(employeeInput({
    name: 'Manual Attribution Employee',
    email: 'manual.attribution@integration.test',
    role: 'Employee',
    password: 'ManualActor@Test123'
  })).expect(201)).body;
  const administrator = (await admin.get('/api/auth/me').expect(200)).body;
  const entry = {
    employee: person._id,
    date: today(),
    status: 'present',
    hours: 8,
    lateMinutes: 0,
    notes: 'Checked by the Super Admin'
  };
  const row = (await admin.post('/api/attendance/manual').send(entry).expect(200)).body;
  assert.equal(row.recordedByName, administrator.name);
  assert.equal(row.recordedByRole, 'Super Admin');
  assert.equal(row.correctedBy, administrator._id);
  const list = (await admin.get('/api/attendance?month=' + today().slice(0, 7)).expect(200)).body;
  const item = list.find(record => record._id === row._id);
  assert.equal(item.correctedBy.name, administrator.name);
  assert.equal(item.correctedBy.role, 'Super Admin');
  await admin.post('/api/attendance/manual').send({
    ...entry,
    recordedByName: 'Fake administrator'
  }).expect(400);
  const hrProfile = await User.findOne({
      email: 'hr.operator@integration.test'
    }),
    hr = request.agent(app);
  await signIn(hr, {
    identifier: hrProfile.employeeCode,
    password: 'BatchPassword@Test123'
  });
  const corrected = (await hr.post('/api/attendance/manual').send({
    ...entry,
    notes: 'HR corrected the work hours',
    hours: 7
  }).expect(200)).body;
  assert.equal(corrected.recordedByName, hrProfile.name);
  assert.equal(corrected.recordedByRole, 'HR Manager');
});

 test('Daily attendance filters and exports select only one day and preserve employee scope', async () => {
  const { Attendance } = await import('../src/models/index.js');
  const own = await Attendance.create({employee: employee._id, date: '2026-11-21', status: 'present', hours: 8, manual: true});
  const adjacent = await Attendance.create({employee: employee._id, date: '2026-11-22', status: 'present', hours: 8, manual: true});
  const another = await Attendance.create({employee: peer._id, date: '2026-11-21', status: 'present', hours: 8, manual: true});
  try {
    const daily = (await admin.get('/api/attendance?date=2026-11-21').expect(200)).body;
    assert.ok(daily.some(row => row._id === String(own._id)));
    assert.ok(daily.some(row => row._id === String(another._id)));
    assert.ok(daily.every(row => row.date === '2026-11-21'));
    const scoped = (await worker.get('/api/attendance?date=2026-11-21').expect(200)).body;
    assert.ok(scoped.every(row => row.employee._id === String(employee._id)));
    await admin.get('/api/attendance?date=2026-02-30').expect(400);
    await admin.get('/api/attendance/report/pdf?date=invalid').expect(400);
    const pdf = await admin.get('/api/attendance/report/pdf?date=2026-11-21').expect(200);
    assert.match(pdf.headers['content-disposition'], /daily-attendance-report/);
    const monthly = (await admin.get('/api/attendance?month=2026-11').expect(200)).body;
    assert.ok(monthly.some(row => row._id === String(adjacent._id)));
    const defaults = (await admin.get('/api/attendance').expect(200)).body;
    assert.ok(defaults.every(row => row.date === today()));
  } finally { await Attendance.deleteMany({_id: {$in: [own._id, adjacent._id, another._id]}}); }
});

test('Attendance analytics scopes employees, infers absences and replaces them after check-in', async () => {
  const { Attendance } = await import('../src/models/index.js');
  const make = async suffix => (await admin.post('/api/employees').send(employeeInput({name: 'Attendance Chart ' + suffix, email: 'chart.' + suffix + '@integration.test', role: 'Employee', password: 'ChartCheck@Test123', joiningDate: '2020-03-01', attendanceMode: 'anywhere'})).expect(201)).body;
  const one = await make('one'), two = await make('two'), actor = request.agent(app);
  await signIn(actor, {identifier: one.employeeCode, password: 'ChartCheck@Test123'});
  const entries = await Attendance.create([
    {employee: one._id, date: '2020-03-01', status: 'present'},
    {employee: one._id, date: '2020-03-02', status: 'late'},
    {employee: one._id, date: '2020-03-03', status: 'half_day'},
    {employee: two._id, date: '2020-03-01', status: 'absent'}
  ]);
  try {
    const selected = (await admin.get('/api/attendance/stats?month=2020-03&employee=' + one._id).expect(200)).body;
    assert.equal(selected.total, 31); assert.equal(selected.counts.absent, 28); assert.equal(selected.presentTotal, 3);
    const own = (await actor.get('/api/attendance/stats?month=2020-03').expect(200)).body;
    assert.equal(own.total, 31); assert.equal(own.employees.length, 1); assert.equal(own.presentTotal, 3);
    const late = (await admin.get('/api/attendance/stats?date=2020-03-02&employee=' + one._id).expect(200)).body;
    assert.equal(late.presentTotal, 1); assert.equal(late.counts.late, 1); assert.equal(late.total, 1);
    const half = (await admin.get('/api/attendance/stats?date=2020-03-03&employee=' + one._id).expect(200)).body;
    assert.equal(half.presentTotal, 1); assert.equal(half.counts.half_day, 1); assert.equal(half.total, 1);
    const missing = (await admin.get('/api/attendance/stats?date=2020-03-04&employee=' + one._id).expect(200)).body;
    assert.equal(missing.absentTotal, 1); assert.equal(missing.presentTotal, 0);
    assert.equal((await admin.get('/api/attendance/stats').expect(200)).body.date, today());
    const before = (await actor.get('/api/attendance/stats').expect(200)).body;
    assert.equal(before.month, today().slice(0, 7)); assert.equal(before.presentTotal, 0);
    await actor.post('/api/attendance/check-in').field('gps', JSON.stringify(gps())).attach('selfie', attendanceTestPhoto, 'selfie.png').expect(201);
    const after = (await actor.get('/api/attendance/stats').expect(200)).body;
    assert.equal(after.presentTotal, 1); assert.equal(after.absentTotal, before.absentTotal - 1); assert.equal(after.total, before.total);
    const future = (await admin.get('/api/attendance/stats?date=2099-01-01&employee=' + one._id).expect(200)).body;
    assert.equal(future.total, 0); assert.equal(future.absentTotal, 0);
    await actor.get('/api/attendance/stats?month=2020-03&employee=' + two._id).expect(403);
    await admin.get('/api/attendance/stats?date=2020-02-30').expect(400);
    await admin.get('/api/attendance/stats?date=2020-03-01&month=2020-03').expect(400);
    await admin.get('/api/attendance/stats?month=2020-99').expect(400);
    await admin.get('/api/attendance/stats?employee=invalid').expect(400);
  } finally { await Attendance.deleteMany({employee: {$in: [one._id, two._id]}}); }
});
test('Office names are removed from existing data without changing attendance coordinates', async () => {
  const { Attendance } = await import('../src/models/index.js');
  const { OfficeLocation, removeOfficeNames } = await import('../src/utils/geofence.js');
  await OfficeLocation.collection.updateOne({_id: 'office'}, {$set: {name: 'Old office label'}});
  const gps = {latitude: 25.61, longitude: 85.11, accuracy: 15, office: {name: 'Old office label', latitude: 25.6, longitude: 85.1}};
  const row = await Attendance.create({employee: employee._id, date: '2040-03-03', status: 'present', gpsCheckIn: gps, gpsCheckOut: gps});
  try {
    await removeOfficeNames();
    const result = await Attendance.findById(row._id).lean();
    assert.equal(result.gpsCheckIn.office.name, undefined); assert.equal(result.gpsCheckOut.office.name, undefined);
    assert.equal(result.gpsCheckIn.latitude, gps.latitude); assert.equal(result.gpsCheckOut.longitude, gps.longitude);
    assert.equal(result.gpsCheckIn.office.latitude, gps.office.latitude);
    assert.equal((await OfficeLocation.collection.findOne({_id: 'office'})).name, undefined);
    assert.deepEqual(await removeOfficeNames(), {office: 0, attendance: 0});
    await admin.put('/api/attendance/office-location').send({latitude: 25.6, longitude: 85.1}).expect(200);
    await admin.put('/api/attendance/office-location').send({latitude: 25.6, longitude: 85.1, name: 'Not accepted'}).expect(400);
  } finally { await Attendance.deleteOne({_id: row._id}); }
});

test('Social employees cannot access other Facebook owners even with broad role grants', async () => {
  const { inflateRawSync } = await import('node:zlib');
  const spreadsheetText = buffer => {
    const pieces = [];
    for (let at = buffer.indexOf(Buffer.from([80,75,1,2])); at >= 0; at = buffer.indexOf(Buffer.from([80,75,1,2]), at + 46)) {
      const method = buffer.readUInt16LE(at + 10), size = buffer.readUInt32LE(at + 20), local = buffer.readUInt32LE(at + 42);
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const bytes = buffer.subarray(start, start + size);
      pieces.push((method === 8 ? inflateRawSync(bytes) : bytes).toString('utf8'));
    }
    return pieces.join('');
  };
  const Roles = mongoose.model('Role');
  for (const role of ['Social Media Handler', 'Media Person']) {
    const previous = await Roles.findOne({name: role}).lean();
    const tag = role === 'Media Person' ? 'media' : 'handler';
    const person = (await admin.post('/api/employees').send(employeeInput({name: 'Private Page ' + tag, email: 'private.page.' + tag + '@integration.test', role, password: 'PrivatePage@Test123'})).expect(201)).body;
    const actor = request.agent(app);
    await signIn(actor, {identifier: person.employeeCode, password: 'PrivatePage@Test123'});
    const pages = await Record.create([
      {module: 'facebook-pages', code: 'PRIVATE-' + tag + '-OWN', title: 'OwnedFacebookPage-' + tag, assignedTo: person._id, createdBy: peer._id, data: {status: 'active'}},
      {module: 'facebook-pages', code: 'PRIVATE-' + tag + '-FOREIGN', title: 'ForeignFacebookPage-' + tag, assignedTo: peer._id, createdBy: person._id, data: {status: 'active', team: [person._id]}},
      {module: 'facebook-pages', code: 'PRIVATE-' + tag + '-FREE', title: 'UnassignedFacebookPage-' + tag, createdBy: peer._id, data: {status: 'active'}}
    ]);
    try {
      await Roles.updateOne({name: role}, {$addToSet: {read: {$each: ['facebook-pages','social-metrics']}, write: {$each: ['facebook-pages','social-metrics']}, manage: {$each: ['facebook-pages','social-metrics']}}});
      const list = (await actor.get('/api/records/facebook-pages').expect(200)).body;
      assert.equal(list.total, 1); assert.equal(list.rows[0]._id, String(pages[0]._id));
      await actor.get('/api/records/facebook-pages/' + pages[0]._id).expect(200);
      await actor.get('/api/records/facebook-pages/' + pages[1]._id).expect(404);
      await actor.patch('/api/records/facebook-pages/' + pages[1]._id).send({status:'inactive'}).expect(404);
      await actor.post('/api/records/facebook-pages/' + pages[1]._id + '/comments').send({text: 'Access attempt'}).expect(404);
      const filtered = (await actor.get('/api/records/facebook-pages?employee=' + peer._id + '&search=FacebookPage').expect(200)).body;
      assert.equal(filtered.total, 0);
      assert.equal((await actor.get('/api/records/facebook-pages/summary').expect(200)).body.total, 1);
      const options = (await actor.get('/api/records/social-metrics/accounts?employee=' + peer._id).expect(200)).body;
      assert.ok(options.some(row => row._id === String(pages[0]._id)));
      assert.ok(!options.some(row => row._id === String(pages[1]._id)));
      await actor.post('/api/records/social-metrics').send({postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'], page: String(pages[1]._id), entryDate: today(), posts: 3}).expect(403);
      const excel = await actor.get('/api/records/facebook-pages/export/excel').buffer(true).parse((response, done) => {
        const chunks = [];
        response.on('data', chunk => chunks.push(Buffer.from(chunk)));
        response.on('end', () => done(null, Buffer.concat(chunks)));
        response.on('error', done);
      }).expect(200);
      const contents = spreadsheetText(excel.body);
      assert.ok(contents.includes(pages[0].code)); assert.ok(!contents.includes(pages[1].code)); assert.ok(!contents.includes(pages[2].code));
      await admin.get('/api/records/facebook-pages/' + pages[1]._id).expect(200);
      await Record.updateOne({_id: pages[0]._id}, {$set: {assignedTo: peer._id, createdBy: person._id}});
      await actor.get('/api/records/facebook-pages/' + pages[0]._id).expect(404);
    } finally {
      await Roles.updateOne({name: role}, {$set: {read: previous.read, write: previous.write, manage: previous.manage}});
      await Record.deleteMany({_id: {$in: pages.map(page => page._id)}});
    }
  }
});

test('Super Admin personal employee updates require the acting administrator password before any changes', async () => {
  const target = (await admin.post('/api/employees').send(employeeInput({name: 'Confirmed Update Target', email: 'confirmed.target@integration.test', role: 'Media Person', password: 'TargetOnly@Test123'})).expect(201)).body;
  const before = await User.findById(target._id).select('+password').lean();
  const Counter = mongoose.model('Counter'), Audit = mongoose.model('Audit');
  const counterBefore = (await Counter.findById('employee')).value;
  const auditBefore = await Audit.countDocuments({module:'employees',recordId:target._id,action:'Updated employee'});
  const changes = {employeeCode: 'SIT888888', name: 'Should Not Save', email: 'should.not.save@integration.test', salary: 9999, socialAccounts: [{platform:'Instagram',username:'no_mutation',url:'https://instagram.com/no_mutation'}]};
  await admin.patch('/api/employees/' + target._id).send(changes).expect(403);
  await admin.patch('/api/employees/' + target._id).send({...changes, confirmationPassword:'TargetOnly@Test123'}).expect(403);
  await admin.patch('/api/employees/' + target._id).send({...changes, confirmationPassword:'WrongAdmin@Test123'}).expect(403);
  const unchanged = await User.findById(target._id).select('+password').lean();
  for (const key of ['employeeCode','name','email','salary','password']) assert.equal(unchanged[key], before[key]);
  assert.equal((await Counter.findById('employee')).value, counterBefore);
  assert.equal(await Record.countDocuments({module:'social-accounts',assignedTo:target._id}),0);
  assert.equal(await Audit.countDocuments({module:'employees',recordId:target._id,action:'Updated employee'}),auditBefore);
  const saved = (await admin.patch('/api/employees/' + target._id).send({name:'Confirmed Update Saved',address:'Confirmed address',confirmationPassword:adminPassword}).expect(200)).body;
  assert.equal(saved.name,'Confirmed Update Saved'); assert.equal(saved.address,'Confirmed address');
  assert.equal(saved.confirmationPassword,undefined); assert.equal(saved.password,undefined);
  assert.equal((await User.collection.findOne({_id:before._id})).confirmationPassword,undefined);
  const audits = await Audit.find({module:'employees',recordId:target._id}).lean();
  assert.ok(!JSON.stringify(audits).includes(adminPassword));
});
test('Super Admin must confirm their own employee edits and failed confirmations are rate limited', async () => {
  const me = (await admin.get('/api/auth/me').expect(200)).body;
  await admin.patch('/api/employees/' + me._id).send({name:me.name}).expect(403);
  await admin.patch('/api/employees/' + me._id).send({name:me.name,confirmationPassword:adminPassword}).expect(200);
  await employeeUpdateLimit.resetKey('::ffff:127.0.0.1');
  await employeeUpdateLimit.resetKey('127.0.0.1');
  await employeeUpdateLimit.resetKey('::1');
  for(let i=0;i<5;i++) await admin.patch('/api/employees/' + me._id).send({name:'Blocked attempt',confirmationPassword:'WrongPassword@Test123'}).expect(403);
  await admin.patch('/api/employees/' + me._id).send({name:'Blocked attempt',confirmationPassword:adminPassword}).expect(429);
  assert.equal((await User.findById(me._id)).name,me.name);
});

test('Full employee profiles preserve directory privacy and work-history access', async () => {
  const person = (await admin.post('/api/employees').send(employeeInput({name:'Profile Page Employee',email:'profile.page@integration.test',role:'Employee',password:'ProfilePage@Test123'})).expect(201)).body;
  const detail = (await admin.get('/api/employees/' + person._id).expect(200)).body;
  assert.equal(detail.employeeCode, person.employeeCode); assert.equal(detail.email, person.email); assert.equal(detail.password, undefined);
  await worker.get('/api/employees/' + person._id).expect(403);
  const monitored = (await monitor.get('/api/employees/' + person._id).expect(200)).body;
  for (const key of ['email','phone','address','salary','leaveBalance','password']) assert.equal(monitored[key],undefined);
  await admin.get('/api/employees/invalid').expect(400);
  await admin.get('/api/employees/' + new mongoose.Types.ObjectId()).expect(404);
  const task = (await admin.post('/api/records/tasks').send({title:'Profile work history task',assignedTo:person._id,priority:'medium',status:'in_progress',progress:35}).expect(201)).body;
  const work = (await admin.get('/api/work-monitoring/employees/' + person._id).expect(200)).body;
  assert.ok(work.find(group => group.module === 'tasks').rows.some(row => row._id === task._id && row.data.progress === 35 && row.updatedAt));
});
test('YouTube account metrics support decimal watch time, split comments and ownership in single and bulk entry', async () => {
  const { socialProfileUrl, socialFieldsForPlatform } = await import('../../shared/modules.js');
  assert.equal(socialProfileUrl('YouTube','@test.channel',''), 'https://www.youtube.com/@test.channel');
  const fields = socialFieldsForPlatform('YouTube').map(([key])=>key);
  assert.ok(fields.includes('watchTimeHours')); assert.ok(!fields.includes('reposts')); assert.ok(!fields.includes('quotes')); assert.ok(!fields.includes('comments'));
  const person = (await admin.post('/api/employees').send(employeeInput({name:'YouTube Creator',email:'youtube.creator@integration.test',role:'Social Media Handler',password:'YouTubeCreator@Test123',socialAccounts:[{platform:'YouTube',username:'shreesarv_test',url:'https://www.youtube.com/@shreesarv_test'}]})).expect(201)).body;
  assert.equal(person.socialAccounts[0].platform,'YouTube');
  const account = person.socialAccounts[0]._id, actor = request.agent(app);
  await signIn(actor,{identifier:person.employeeCode,password:'YouTubeCreator@Test123'});
  assert.ok((await actor.get('/api/records/social-metrics/accounts').expect(200)).body.some(row=>row._id===account&&row.platform==='YouTube'));
  const input={account,postLinks:['https://example.com/posts/first','https://example.com/posts/second'],commentLinks:['https://example.com/comments/first','https://example.com/comments/second'],entryDate:today(),posts:2,followers:500,followersGained:15,subscribersLost:2,views:1000,watchTimeHours:12.75,averageViewDurationSeconds:82.5,uniqueViewers:300,likes:90,positiveComments:11,negativeComments:3,shares:6};
  const created=(await actor.post('/api/records/social-metrics').send(input).expect(201)).body;
  assert.deepEqual(created.data.commentLinks, input.commentLinks);
  assert.deepEqual(created.data.postLinks, input.postLinks);
  assert.deepEqual((await Record.findById(created._id).lean()).data.postLinks, input.postLinks);
  const withoutPostLinks = {...input};
  delete withoutPostLinks.postLinks;
  await actor.post('/api/records/social-metrics').send(withoutPostLinks).expect(400);
  await actor.post('/api/records/social-metrics').send({...input, postLinks: []}).expect(400);
  await actor.post('/api/records/social-metrics').send({...input, postLinks: ['ftp://example.com/post']}).expect(400);
  await actor.post('/api/records/social-metrics').send({...input, commentLinks: []}).expect(400);
  await actor.post('/api/records/social-metrics').send({...input, commentLinks: ['https://example.com/ok', 'ftp://example.com/invalid']}).expect(400);
  const updatedLinks = (await actor.patch('/api/records/social-metrics/' + created._id).send({commentLinks: [input.commentLinks[1]]}).expect(200)).body;
  assert.deepEqual(updatedLinks.data.commentLinks, [input.commentLinks[1]]);
  const positiveCommentLinks = ['https://example.com/comments/positive/1', 'https://example.com/comments/positive/2'];
  const negativeCommentLinks = ['https://example.com/comments/negative/1'];
  const categorized = (await actor.patch('/api/records/social-metrics/' + created._id).send({
    positiveCommentLinks, negativeCommentLinks
  }).expect(200)).body;
  assert.deepEqual(categorized.data.positiveCommentLinks, positiveCommentLinks);
  assert.deepEqual(categorized.data.negativeCommentLinks, negativeCommentLinks);
  assert.deepEqual(categorized.data.commentLinks, [input.commentLinks[1]]);
  const storedLinks = (await Record.findById(created._id).lean()).data;
  assert.deepEqual(storedLinks.positiveCommentLinks, positiveCommentLinks);
  assert.deepEqual(storedLinks.negativeCommentLinks, negativeCommentLinks);
  await actor.patch('/api/records/social-metrics/' + created._id).send({negativeCommentLinks: ['ftp://example.com/comment']}).expect(400);
  assert.equal(created.data.comments,14);assert.equal(created.data.watchTimeHours,12.75);assert.equal(created.assignedTo,person._id);
  const summary=(await actor.get('/api/records/social-metrics/summary?platform=YouTube').expect(200)).body;
  const platform=summary.platforms.find(row=>row._id==='YouTube');
  assert.equal(platform.views,1000);assert.equal(platform.positiveComments,11);assert.equal(platform.negativeComments,3);assert.equal(platform.watchTimeHours,12.75);assert.equal(platform.followers,500);
  const patched=(await actor.patch('/api/records/social-metrics/'+created._id).send({positiveComments:5}).expect(200)).body;
  assert.equal(patched.data.negativeComments,3);assert.equal(patched.data.comments,8);
  await actor.patch('/api/records/social-metrics/'+created._id).send({positiveComments:1e12,negativeComments:1e12}).expect(400);
  const work=(await admin.get('/api/work-monitoring/employees/'+person._id).expect(200)).body;
  assert.ok(work.find(group=>group.module==='social-metrics').rows.some(row=>row._id===created._id&&row.data.views===1000));
  for(const key of ['reposts','quotes','reach','engagements']) await actor.post('/api/records/social-metrics').send({...input,[key]:0}).expect(400);
  await actor.post('/api/records/social-metrics').send({...input,positiveComments:-1}).expect(400);
  await actor.post('/api/records/social-metrics').send({...input,positiveComments:1.5}).expect(400);
  await actor.post('/api/records/social-metrics').send({...input,uniqueViewers:2.5}).expect(400);
  await actor.post('/api/records/social-metrics').send({...input,watchTimeHours:-1}).expect(400);
  await actor.post('/api/records/social-metrics').send({...input,comments:99}).expect(400);
  await worker.post('/api/records/social-metrics').send(input).expect(403);
  const bulk=(await actor.post('/api/records/social-metrics/bulk').send({entryDate:today(),entries:[{postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'], account,views:200,watchTimeHours:0.75,positiveComments:2,negativeComments:1}]}).expect(201)).body;
  assert.equal(bulk.rows[0].data.comments,3);assert.equal(bulk.rows[0].data.watchTimeHours,0.75);
  await actor.get('/api/records/social-metrics/export/pdf?platform=YouTube').expect(200).expect('Content-Type',/pdf/);
  await actor.get('/api/records/social-metrics/export/excel?platform=YouTube').expect(200).expect('Content-Type',/spreadsheetml/);
});
test('Legacy comment totals remain intact until classified and split comments work across existing platforms', async () => {
  const person=(await admin.post('/api/employees').send(employeeInput({name:'Comment Metrics Employee',email:'comment.metrics@integration.test',role:'Media Person',password:'CommentMetrics@Test123'})).expect(201)).body;
  const actor=request.agent(app); await signIn(actor,{identifier:person.employeeCode,password:'CommentMetrics@Test123'});
  for(const platform of ['Facebook','Instagram','X']) {
    const account=(await actor.post('/api/records/social-accounts').send({title:'Comment '+platform,platform,username:'comment_'+platform.toLowerCase(),status:'active'}).expect(201)).body;
    const legacy=(await actor.post('/api/records/social-metrics').send({postLinks: ['https://example.com/posts/reference'], commentLinks: ['https://example.com/comments/reference'], account:account._id,comments:12,entryDate:today()}).expect(201)).body;
    const unchanged=(await actor.patch('/api/records/social-metrics/'+legacy._id).send({likes:5}).expect(200)).body;
    assert.equal(unchanged.data.comments,12);assert.equal(unchanged.data.positiveComments,undefined);
    const split=(await actor.patch('/api/records/social-metrics/'+legacy._id).send({positiveComments:5,negativeComments:2}).expect(200)).body;
    assert.equal(split.data.comments,7);assert.equal(split.data.positiveComments,5);assert.equal(split.data.negativeComments,2);
    await actor.patch('/api/records/social-metrics/'+legacy._id).send({watchTimeHours:2.5}).expect(400);
  }
});

test('Only Super Admin can view or delete private attendance selfies', async () => {
  const Attendance = mongoose.model('Attendance');
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9X8AAAAASUVORK5CYII=', 'base64');
  const person = (await admin.post('/api/employees').send(employeeInput({name:'Media Selfie User',email:'media.selfie@integration.test',role:'Media Person',password:'MediaSelfie@Test123',attendanceMode:'anywhere'})).expect(201)).body;
  const actor = request.agent(app); await signIn(actor,{identifier:person.employeeCode,password:'MediaSelfie@Test123'});
  const filesBefore = fs.readdirSync(tmp).sort();
  await actor.post('/api/attendance/check-in').send(gps()).expect(400);
  await actor.post('/api/attendance/check-in').field('gps',JSON.stringify(gps())).attach('selfie',Buffer.from('not an image'),'bad.jpg').expect(400);
  await actor.post('/api/attendance/check-in').field('gps',JSON.stringify(gps({timestamp:1}))).attach('selfie',bytes,'selfie.png').expect(400);
  await actor.post('/api/attendance/check-in').field('gps',JSON.stringify(gps())).attach('selfie',Buffer.alloc(5*1024*1024+1),'large.png').expect(413).expect(response=>assert.match(response.body.message,/5 MB/));
  assert.deepEqual(fs.readdirSync(tmp).sort(),filesBefore);
  const posted=(await actor.post('/api/attendance/check-in').field('gps',JSON.stringify(gps())).attach('selfie',bytes,'selfie.png').expect(201)).body;
  assert.equal(posted.selfieCheckIn,undefined); assert.equal(posted.selfies,undefined);
  const first=await Attendance.findById(posted._id).select('+selfieCheckIn').lean();
  assert.ok(first.selfieCheckIn); assert.ok(fs.existsSync(path.join(tmp,first.selfieCheckIn)));
  const own=(await actor.get('/api/attendance?date='+today()).expect(200)).body.find(row=>row._id===posted._id);
  assert.equal(own.selfies,undefined); assert.equal(own.selfieCheckIn,undefined);
  const listed=(await admin.get('/api/attendance?date='+today()).expect(200)).body.find(row=>row._id===posted._id);
  assert.deepEqual(listed.selfies,{'check-in':true,'check-out':false}); assert.equal(listed.selfieCheckIn,undefined);
  const url='/api/attendance/'+posted._id+'/selfie/check-in';
  await request(app).get(url).expect(401);
  await actor.get(url).expect(403); await worker.get(url).expect(403);
  await actor.delete(url).expect(403);
  const hrProfile=await User.findOne({email:'hr.operator@integration.test'}),hrActor=request.agent(app);
  await signIn(hrActor,{identifier:hrProfile.employeeCode,password:'BatchPassword@Test123'});
  await hrActor.get(url).expect(403); await hrActor.delete(url).expect(403);
  const viewed=await admin.get(url).expect(200).expect('Content-Type','image/png');
  assert.match(viewed.headers['content-disposition'],/^inline/); assert.match(viewed.headers['cache-control'],/private.*no-store/); assert.ok(viewed.body.equals(bytes));
  await actor.post('/api/attendance/check-out').send(gps()).expect(400);
  await actor.post('/api/attendance/check-out').field('gps',JSON.stringify(gps())).attach('selfie',bytes,'out.png').expect(200);
  const both=await Attendance.findById(posted._id).select('+selfieCheckIn +selfieCheckOut').lean();
  assert.ok(both.selfieCheckOut); assert.notEqual(both.selfieCheckIn,both.selfieCheckOut);
  await admin.delete(url).expect(200); await admin.get(url).expect(404);
  const remains=await Attendance.findById(posted._id).select('+selfieCheckIn +selfieCheckOut').lean();
  assert.equal(remains.selfieCheckIn,undefined);assert.equal(remains.selfieCheckOut,both.selfieCheckOut);assert.deepEqual(remains.gpsCheckIn,both.gpsCheckIn);
  assert.equal(fs.existsSync(path.join(tmp,both.selfieCheckIn)),false);
  const outUrl='/api/attendance/'+posted._id+'/selfie/check-out';
  await admin.get(outUrl).expect(200); await admin.delete(outUrl).expect(200);
  const finished=(await admin.get('/api/attendance?date='+today()).expect(200)).body.find(row=>row._id===posted._id);
  assert.deepEqual(finished.selfies,{'check-in':false,'check-out':false});assert.ok(finished.checkOut);
  assert.deepEqual(fs.readdirSync(tmp).sort(),filesBefore);
});
test('Handlers save attendance selfies and failed saves and record deletions clean private files', async () => {
  const Attendance=mongoose.model('Attendance');
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9X8AAAAASUVORK5CYII=','base64');
  const make=async (tag,role)=>(await admin.post('/api/employees').send(employeeInput({name:'Selfie '+tag,email:'selfie.'+tag+'@integration.test',role,password:'SelfieRole@Test123',attendanceMode:'anywhere'})).expect(201)).body;
  const handler=await make('handler','Social Media Handler'),person=await make('cleanup','Media Person');
  const h=request.agent(app),m=request.agent(app);
  for(const [actor,user] of [[h,handler],[m,person]]) await signIn(actor,{identifier:user.employeeCode,password:'SelfieRole@Test123'});
  const before=fs.readdirSync(tmp).sort();
  await h.post('/api/attendance/check-in').send(gps()).expect(400);
  const handlerRow = (await h.post('/api/attendance/check-in').field('gps',JSON.stringify(gps())).attach('selfie',bytes,'selfie.png').expect(201)).body;
  const handlerPhoto = await Attendance.findById(handlerRow._id).select('+selfieCheckIn');
  assert.ok(handlerPhoto.selfieCheckIn);
  await admin.delete('/api/attendance/'+handlerRow._id+'/selfie/check-in').expect(200);
  assert.deepEqual(fs.readdirSync(tmp).sort(),before);
  const failure=mock.method(Attendance,'create',async()=>{throw new Error('Simulated attendance save failure');});
  try {await m.post('/api/attendance/check-in').field('gps',JSON.stringify(gps())).attach('selfie',bytes,'selfie.png').expect(500);} finally {failure.mock.restore();}
  assert.deepEqual(fs.readdirSync(tmp).sort(),before);
  const row=(await m.post('/api/attendance/check-in').field('gps',JSON.stringify(gps())).attach('selfie',bytes,'selfie.png').expect(201)).body;
  await m.post('/api/attendance/check-out').field('gps',JSON.stringify(gps())).attach('selfie',bytes,'selfie.png').expect(200);
  await admin.delete('/api/attendance/'+row._id).send({password:adminPassword}).expect(200);
  assert.equal(await Attendance.exists({_id:row._id}),null);assert.deepEqual(fs.readdirSync(tmp).sort(),before);
});


test('Browser tabs keep separate HttpOnly sessions, CAPTCHA challenges and private resources in one cookie jar', async () => {
  const password = 'TabSession@Test123';
  const first = (await admin.post('/api/employees').send(employeeInput({name:'Tab First',email:'tab.first@integration.test',role:'Super Admin',password})).expect(201)).body;
  const second = (await admin.post('/api/employees').send(employeeInput({name:'Tab Second',email:'tab.second@integration.test',role:'Employee',password})).expect(201)).body;
  const browser = request.agent(app), a = crypto.randomBytes(16).toString('hex'), b = crypto.randomBytes(16).toString('hex');
  const ca = await challenge(browser, {'X-MIS-Tab':a});
  const cb = await challenge(browser, {'X-MIS-Tab':b});
  assert.match(ca.setCookie, new RegExp('^mis_captcha_' + a + '='));
  assert.match(cb.setCookie, new RegExp('^mis_captcha_' + b + '='));
  const login = async (scope, user, captcha) => browser.post('/api/auth/login').set('X-MIS-Tab',scope).send({identifier:user.employeeCode,password,captchaId:captcha.id,captchaAnswer:captcha.answer}).expect(200);
  const ra = await login(a, first, ca);
  const rb = await login(b, second, cb);
  const cookie = ra.headers['set-cookie'].find(value => value.startsWith('mis_session_'));
  assert.match(cookie, new RegExp('^mis_session_' + a + '='));
  assert.match(cookie, /; HttpOnly(?:;|$)/i); assert.match(cookie, /; SameSite=Strict(?:;|$)/i);
  assert.equal(ra.body._id,first._id); assert.equal(rb.body._id,second._id);
  for (let i=0;i<2;i++) {
    assert.equal((await browser.get('/api/auth/me').set('X-MIS-Tab',a).expect(200)).body._id,first._id);
    assert.equal((await browser.get('/api/auth/me').set('X-MIS-Tab',b).expect(200)).body._id,second._id);
  }
  // Native image requests use a selector in the URL; never a JWT or bearer token.
  assert.equal((await browser.get('/api/auth/me?__misTab='+a).expect(200)).body._id,first._id);
  await browser.get('/api/employees').set('X-MIS-Tab',a).expect(200);
  await browser.get('/api/employees').set('X-MIS-Tab',b).expect(403);
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9X8AAAAASUVORK5CYII=','base64');
  await browser.post('/api/employees/'+first._id+'/photo').set('X-MIS-Tab',a).attach('file',bytes,'tab.png').expect(200);
  await browser.get('/api/employees/'+first._id+'/photo?__misTab='+a).expect(200).expect('Content-Type',/image\/png/);
  await browser.get('/api/attendance/report/pdf?date='+today()).set('X-MIS-Tab',a).expect(200).expect('Content-Type',/application\/pdf/);
  await browser.get('/api/auth/me').expect(401);
  await browser.get('/api/auth/me').set('X-MIS-Tab',crypto.randomBytes(16).toString('hex')).expect(401);
  await browser.get('/api/auth/me').set('X-MIS-Tab','invalid').expect(400);
  await browser.get('/api/auth/me?__misTab='+b).set('X-MIS-Tab',a).expect(400);
  await browser.get('/api/auth/me?__misTab[x]='+a).expect(400);
  await browser.post('/api/auth/logout?__misTab='+a).set('X-MIS-Tab',a).expect(400);
  // Neither renaming a cookie nor omitting its selector can impersonate another tab.
  const token=cookie.split(';')[0].split('=')[1];
  await request(app).get('/api/auth/me').set('X-MIS-Tab',b).set('Cookie','mis_session_'+b+'='+token).expect(401);
  await request(app).get('/api/auth/me').set('Cookie','mis_session='+token).expect(401);
  await browser.post('/api/auth/password').set('X-MIS-Tab',a).send({currentPassword:password,newPassword:'TabChanged@Test123'}).expect(200);
  assert.equal((await browser.get('/api/auth/me').set('X-MIS-Tab',a).expect(200)).body._id,first._id);
  assert.equal((await browser.get('/api/auth/me').set('X-MIS-Tab',b).expect(200)).body._id,second._id);
  const out=await browser.post('/api/auth/logout').set('X-MIS-Tab',b).expect(200);
  assert.ok(out.headers['set-cookie'].some(value=>value.startsWith('mis_session_'+b+'=;')));
  await browser.get('/api/auth/me').set('X-MIS-Tab',b).expect(401);
  assert.equal((await browser.get('/api/auth/me').set('X-MIS-Tab',a).expect(200)).body._id,first._id);
  await browser.delete('/api/employees/'+first._id+'/photo').set('X-MIS-Tab',a).expect(200);
});


test('Employee account drafts save Facebook without usernames, preserve notes and enforce password and ownership', async () => {
  const accounts=[
    {platform:'Facebook',title:'First Page',url:'https://facebook.com/profile.php?id=integration-first',followers:10,status:'active',description:'First page notes'},
    {platform:'Facebook',title:'Second Page',url:'https://facebook.com/profile.php?id=integration-second',followers:20,status:'active'},
    {platform:'YouTube',title:'Creator Channel',username:'@creator_channel',url:'https://youtube.com/@creator_channel',followers:30,status:'active',description:'Creator channel notes'}
  ];
  const owner=(await admin.post('/api/employees').send(employeeInput({name:'Draft Account Owner',email:'draft.owner@integration.test',role:'Media Person',password:'DraftOwner@Test123',socialAccounts:accounts})).expect(201)).body;
  assert.equal(owner.socialAccounts.length,3);
  assert.equal(owner.socialAccounts[0].username,'');
  assert.equal(owner.socialAccounts[2].username,'creator_channel');
  assert.equal(owner.socialAccounts[0].description,'First page notes');
  const updated=owner.socialAccounts.map(account=>({...account}));
  updated[0].title='Updated First Page';updated[0].description='Updated notes';
  updated.push({platform:'Facebook',title:'Third Page',url:'https://facebook.com/profile.php?id=integration-third',followers:0,status:'active'});
  await admin.patch('/api/employees/'+owner._id).send({confirmationPassword:'Incorrect@Test123',socialAccounts:updated}).expect(403);
  assert.equal((await admin.get('/api/employees/'+owner._id+'/social-accounts').expect(200)).body.length,3);
  const saved=(await admin.patch('/api/employees/'+owner._id).send({confirmationPassword:adminPassword,socialAccounts:updated}).expect(200)).body;
  assert.equal(saved.socialAccounts.length,4);assert.equal(saved.socialAccounts[0]._id,owner.socialAccounts[0]._id);
  assert.equal(saved.socialAccounts[0].description,'Updated notes');assert.equal(saved.socialAccounts[2].description,'Creator channel notes');
  const otherOwner=(await admin.post('/api/employees').send(employeeInput({name:'Different Page Owner',email:'draft.other@integration.test',role:'Social Media Handler',password:'DraftOther@Test123',socialAccounts:[{platform:'Facebook',title:'Different Page',url:'https://facebook.com/profile.php?id=integration-fourth'}]})).expect(201)).body;
  assert.equal(otherOwner.socialAccounts.length,1);
  await admin.post('/api/employees').send(employeeInput({name:'Forbidden Page Owner',email:'draft.forbidden@integration.test',role:'Media Person',password:'DraftOther@Test123',socialAccounts:[accounts[0]]})).expect(409);
  assert.equal(await User.exists({email:'draft.forbidden@integration.test'}),null);
  const duplicate=[...saved.socialAccounts,{platform:'Facebook',title:'Duplicate Page',url:accounts[0].url}];
  await admin.patch('/api/employees/'+owner._id).send({confirmationPassword:adminPassword,socialAccounts:duplicate}).expect(400);
  await admin.patch('/api/employees/'+owner._id).send({confirmationPassword:adminPassword,socialAccounts:[{platform:'Instagram',title:'Missing username',url:'https://instagram.com/missing'}]}).expect(400);
  const clear=saved.socialAccounts.map(account=>({...account}));clear[0].description='';
  assert.equal((await admin.patch('/api/employees/'+owner._id).send({confirmationPassword:adminPassword,socialAccounts:clear}).expect(200)).body.socialAccounts[0].description,'');
});


test('Social-account-only employee updates need no password; personal and mixed changes remain protected', async () => {
  const target=(await admin.post('/api/employees').send(employeeInput({name:'Social Only Target',email:'social.only@integration.test',role:'Media Person',password:'SocialOnly@Test123'})).expect(201)).body;
  const accounts=[{platform:'X',title:'Own X account',username:'@@own_x_account',url:'https://x.com/own_x_account',followers:10,status:'active'}];
  const saved=(await admin.patch('/api/employees/'+target._id).send({socialAccounts:accounts}).expect(200)).body;
  assert.equal(saved.socialAccounts.length,1);assert.equal(saved.socialAccounts[0].username,'own_x_account');assert.equal(saved.name,target.name);
  const edited=saved.socialAccounts.map(account=>({...account,followers:20}));
  const updated=(await admin.patch('/api/employees/'+target._id).send({socialAccounts:edited}).expect(200)).body;
  assert.equal(updated.socialAccounts[0].followers,20);
  for(const personal of [{name:'Unconfirmed Name'},{address:'Unconfirmed address'},{employeeCode:'SIT777777'},{email:'unconfirmed@integration.test'},{role:'Super Admin'}]) {
    await admin.patch('/api/employees/'+target._id).send({...personal,socialAccounts:edited.map(account=>({...account,followers:999}))}).expect(403);
  }
  const stable=(await admin.get('/api/employees/'+target._id).expect(200)).body;
  assert.equal(stable.name,target.name);assert.equal(stable.employeeCode,target.employeeCode);assert.equal(stable.socialAccounts[0].followers,20);
  await worker.patch('/api/employees/'+target._id).send({socialAccounts:edited}).expect(403);
  for (const key of ['::ffff:127.0.0.1', '127.0.0.1', '::1']) await employeeUpdateLimit.resetKey(key);
  await admin.patch('/api/employees/'+target._id).send({name:'Confirmed Personal Name',confirmationPassword:adminPassword}).expect(200);
  assert.equal((await admin.patch('/api/employees/'+target._id).send({socialAccounts:[]}).expect(200)).body.socialAccounts.length,0);
});

test('Employee-uploaded profile photos appear in the Super Admin directory and full profile while remaining private', async () => {
  const target=(await admin.post('/api/employees').send(employeeInput({name:'Self Photo Employee',email:'self.photo@integration.test',role:'Employee',password:'SelfPhoto@Test123'})).expect(201)).body;
  const actor=request.agent(app);await signIn(actor,{identifier:target.employeeCode,password:'SelfPhoto@Test123'});
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9X8AAAAASUVORK5CYII=','base64');
  const saved=(await actor.post('/api/employees/'+target._id+'/photo').attach('file',bytes,'profile.png').expect(200)).body;
  assert.ok(saved.photo);
  const directory=(await admin.get('/api/employees').expect(200)).body;
  assert.equal(directory.find(person=>person._id===target._id).photo,saved.photo);
  assert.equal((await admin.get('/api/employees/'+target._id).expect(200)).body.photo,saved.photo);
  const image=await admin.get('/api/employees/'+target._id+'/photo?v='+saved.photo).expect(200).expect('Content-Type',/image\/png/);
  assert.ok(Buffer.isBuffer(image.body));assert.deepEqual(image.body,bytes);assert.match(image.headers['cache-control'],/private.*no-store/);
  await request(app).get('/api/employees/'+target._id+'/photo').expect(401);
  await worker.get('/api/employees/'+target._id+'/photo').expect(403);
  const next=(await actor.post('/api/employees/'+target._id+'/photo').attach('file',bytes,'new-profile.png').expect(200)).body;
  assert.notEqual(next.photo,saved.photo);
  assert.equal((await admin.get('/api/employees/'+target._id).expect(200)).body.photo,next.photo);
  await actor.delete('/api/employees/'+target._id+'/photo').expect(200);
  assert.equal((await admin.get('/api/employees/'+target._id).expect(200)).body.photo,undefined);
  await admin.get('/api/employees/'+target._id+'/photo').expect(404);
});


test('Saving an individual employee social account persists immediately without changing personal details or other accounts', async () => {
  const owner=(await admin.post('/api/employees').send(employeeInput({name:'Immediate Save Owner',email:'immediate.owner@integration.test',role:'Media Person',password:'ImmediateSave@Test123'})).expect(201)).body;
  const legacy=await Record.create({module:'social-accounts',code:'SOC-IMMEDIATE-LEGACY',title:'Legacy X account',data:{title:'Legacy X account',platform:'X',username:'legacy username with spaces',url:'https://x.com/legacy',followers:5,status:'active'},assignedTo:owner._id,createdBy:owner._id});
  const created=(await admin.post('/api/records/social-accounts').send({title:'Immediate Facebook Page',platform:'Facebook',url:'https://facebook.com/profile.php?id=immediate-save',followers:10,status:'active',assignedTo:owner._id,description:'Original notes'}).expect(201)).body;
  const saved=(await admin.patch('/api/records/social-accounts/'+created._id).send({title:'Updated Page',platform:'Facebook',url:'https://facebook.com/profile.php?id=immediate-save',followers:5400,status:'active',description:'Saved immediately'}).expect(200)).body;
  assert.equal(saved.data.followers,5400);assert.equal(saved.title,'Updated Page');
  const reloaded=(await admin.get('/api/employees/'+owner._id).expect(200)).body;
  assert.equal(reloaded.name,owner.name);assert.equal(reloaded.employeeCode,owner.employeeCode);
  assert.equal(reloaded.socialAccounts.find(account=>account._id===created._id).followers,5400);
  assert.equal(reloaded.socialAccounts.find(account=>account._id===String(legacy._id)).username,'legacy username with spaces');
  await admin.patch('/api/records/social-accounts/'+created._id).send({description:''}).expect(200);
  assert.equal((await admin.get('/api/records/social-accounts/'+created._id).expect(200)).body.data.description,'');
  const viewer=request.agent(app);await signIn(viewer,{identifier:owner.employeeCode,password:'ImmediateSave@Test123'});
  assert.equal((await viewer.get('/api/records/social-accounts/'+created._id).expect(200)).body.data.followers,5400);
  await viewer.patch('/api/records/social-accounts/'+created._id).send({assignedTo:employee._id}).expect(400);
  await admin.patch('/api/employees/'+owner._id).send({name:'Unconfirmed Personal Change'}).expect(403);
  assert.equal((await admin.get('/api/employees/'+owner._id).expect(200)).body.name,owner.name);
});

test('Selfie cleanup waits for the scheduled run and deletes only expired selfies', async () => {
  const {attendanceSelfieExpiry, cleanupAttendanceSelfies, startAttendanceSelfieCleanup} = await import('../src/utils/attendanceSelfies.js');
  const {saveFile} = await import('../src/utils/files.js');
  const now = new Date('2026-12-31T03:30:00.000Z');
  assert.equal(attendanceSelfieExpiry(new Date('2026-12-30T18:29:59.999Z')).toISOString(),now.toISOString());
  const tomorrow = attendanceSelfieExpiry(new Date('2026-12-30T18:30:00.000Z'));
  assert.equal(tomorrow.toISOString(),'2027-01-01T03:30:00.000Z');
  const Attendance = mongoose.model('Attendance');
  const savePhoto = () => saveFile({buffer:attendanceTestPhoto, originalname:'test.png',size:attendanceTestPhoto.length},{photo:true}).file;
  const expired = savePhoto(), fresh = savePhoto(), legacy = savePhoto(), prePolicy = savePhoto(), unrelated = savePhoto();
  const previous = await Attendance.create({employee: new mongoose.Types.ObjectId(), date: '2026-12-29',
    status: 'present', hours: 8, gpsCheckIn: {latitude: 25.6}, selfieCheckIn: prePolicy});
  const find = mock.method(Attendance, 'find');
  try {
    const stop = startAttendanceSelfieCleanup();
    await stop();
    assert.equal(find.mock.callCount(), 0);
  } finally {find.mock.restore();}
  const row = await Attendance.create({employee:new mongoose.Types.ObjectId(),date:'2026-12-30',status:'present',hours:8,
    gpsCheckIn:{latitude:25.6, longitude:85.1}, inPhoto:legacy, selfieCheckIn:expired,selfieCheckInExpiresAt:now,
    selfieCheckOut:fresh,selfieCheckOutExpiresAt:tomorrow});
  await cleanupAttendanceSelfies(new Date(now.getTime()-1));
  assert.ok(fs.existsSync(path.join(tmp,expired)));
  assert.ok(fs.existsSync(path.join(tmp,legacy)));
  await cleanupAttendanceSelfies(now);
  await cleanupAttendanceSelfies(now);
  const saved = await Attendance.findById(row._id).select('+inPhoto +selfieCheckIn +selfieCheckOut +selfieCheckInExpiresAt');
  assert.equal(saved.inPhoto,legacy);assert.equal(saved.selfieCheckIn,undefined);assert.equal(saved.selfieCheckInExpiresAt,undefined);
  assert.equal(saved.selfieCheckOut,fresh);assert.equal(saved.hours,8);assert.equal(saved.gpsCheckIn.latitude,25.6);
  assert.ok(!fs.existsSync(path.join(tmp,expired)));assert.ok(fs.existsSync(path.join(tmp,fresh)));
  assert.ok(fs.existsSync(path.join(tmp,unrelated)));
  assert.ok(fs.existsSync(path.join(tmp,legacy)));
  assert.ok(fs.existsSync(path.join(tmp,prePolicy)));
  await admin.delete('/api/attendance/' + previous._id + '/selfie/check-in').expect(200);
  assert.ok(!fs.existsSync(path.join(tmp,prePolicy)));
  const preserved = await Attendance.findById(previous._id);
  assert.equal(preserved.hours, 8);
  assert.equal(preserved.gpsCheckIn.latitude, 25.6);
});
