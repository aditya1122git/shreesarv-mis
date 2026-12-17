import fs from 'node:fs';
import { passwordIsStrong, PASSWORD_HELP } from '../../shared/password.js';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { config, connectDatabase, disconnectDatabase } from '../src/config/index.js';
import { User, Role, Counter, Record, Attendance, Leave, Notification, Audit, Captcha, nextCode } from '../src/models/index.js';
import { roleNames, defaultAccess } from '../../shared/modules.js';
export const referenceAccounts = [{
  name: 'Shreesarv Admin',
  email: 'admin@shreesarvintelligencetech.com',
  role: 'Super Admin',
  department: 'Administration',
  designation: 'System Administrator'
}, {
  name: 'Aditi Sharma',
  email: 'aditi.sharma@demo.test',
  role: 'HR Manager',
  department: 'People & Culture',
  designation: 'HR Manager'
}, {
  name: 'Rahul Verma',
  email: 'rahul.verma@demo.test',
  role: 'Project Manager',
  department: 'Engineering',
  designation: 'Project Lead'
}, {
  name: 'Priya Singh',
  email: 'priya.singh@demo.test',
  role: 'Social Media Handler',
  department: 'Digital Media',
  designation: 'Social Media Strategist'
}, {
  name: 'Arjun Kumar',
  email: 'arjun.kumar@demo.test',
  role: 'Video Editor',
  department: 'Creative Studio',
  designation: 'Senior Video Editor'
}, {
  name: 'Neha Patel',
  email: 'neha.patel@demo.test',
  role: 'Employee',
  department: 'Engineering',
  designation: 'Frontend Developer'
}, {
  name: 'Rohan Das',
  email: 'rohan.das@demo.test',
  role: 'Media Person',
  department: 'Editorial',
  designation: 'Media Reporter'
}];
export async function seed({
  accounts = referenceAccounts,
  credentialsFile = config.credentialsFile
} = {}) {
  for (const name of roleNames) await Role.updateOne({
    name
  }, {
    $setOnInsert: {
      name,
      ...defaultAccess[name]
    }
  }, {
    upsert: true
  });
  for (const model of [User, Role, Record, Attendance, Leave, Notification, Audit, Captcha]) await model.init();
  const users = await User.find().select('employeeCode');
  const lastNumber = Math.max(0, ...users.map(u => Number(u.employeeCode.slice(3)) || 0));
  await Counter.updateOne({
    _id: 'employee'
  }, {
    $max: {
      value: lastNumber
    }
  }, {
    upsert: true
  });
  const report = credentialsFile && fs.existsSync(credentialsFile) ? JSON.parse(fs.readFileSync(credentialsFile, 'utf8')) : {
    accounts: []
  };
  if (!Array.isArray(report.accounts)) throw new Error('The private seed credential file is invalid.');
  const saveReport = () => {
    if (!credentialsFile) return;
    fs.mkdirSync(path.dirname(credentialsFile), {
      recursive: true,
      mode: 0o700
    });
    const temporary = credentialsFile + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(report, null, 2) + '\n', {
      mode: 0o600
    });
    fs.renameSync(temporary, credentialsFile);
  };
  const result = {
    created: [],
    preserved: []
  };
  for (const account of accounts) {
    if (!roleNames.includes(account.role)) throw new Error('Invalid role in account seed.');
    let credential = report.accounts.find(a => a.name === account.name && a.role === account.role);
    const email = (credential?.email || account.email).toLowerCase();
    let existing = await User.findOne({
      $or: [{
        email
      }, {
        name: account.name,
        role: account.role
      }]
    }).select('+password');
    if (!existing && account.role === 'Super Admin') existing = await User.findOne({
      employeeCode: 'SIT001',
      role: 'Super Admin'
    }).select('+password');
    if (existing) {
      result.preserved.push({
        employeeCode: existing.employeeCode,
        name: existing.name,
        role: existing.role
      });
      if (credential) {
        credential.employeeCode = existing.employeeCode;
        credential.email = existing.email;
        credential.status = 'existing account; password preserved';
        if (credential.password && !(await bcrypt.compare(credential.password, existing.password))) delete credential.password;
        saveReport();
      }
      continue;
    }
    if (!credential) {
      credential = {
        name: account.name,
        email,
        role: account.role
      };
      report.accounts.push(credential);
    }
    credential.password = account.password || (passwordIsStrong(credential.password) ? credential.password : null) || crypto.randomBytes(15).toString('base64url') + 'Aa1!';
    if (!passwordIsStrong(credential.password)) throw new Error(PASSWORD_HELP);
    credential.status = 'pending creation';
    saveReport();
    try {
      const {
        password: unusedPassword,
        ...profile
      } = account;
      const created = await User.create({
        ...profile,
        email,
        password: await bcrypt.hash(credential.password, 12),
        employeeCode: await nextCode('employee', 'SIT'),
        joiningDate: '2026-10-05'
      });
      credential.employeeCode = created.employeeCode;
      credential.status = 'created';
      result.created.push({
        employeeCode: created.employeeCode,
        name: created.name,
        role: created.role
      });
      saveReport();
    } catch (error) {
      if (error.code !== 11000) throw error;
      const concurrent = await User.findOne({
        email
      });
      if (!concurrent) throw error;
      delete credential.password;
      credential.employeeCode = concurrent.employeeCode;
      credential.status = 'existing account; password preserved';
      result.preserved.push({
        employeeCode: concurrent.employeeCode,
        name: concurrent.name,
        role: concurrent.role
      });
      saveReport();
    }
  }
  return result;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await connectDatabase();
    const result = await seed();
    console.log(`Accounts seeded: ${result.created.length} created, ${result.preserved.length} preserved.`);
    for (const account of [...result.created, ...result.preserved]) console.log(`${account.employeeCode} | ${account.name} | ${account.role}`);
    if (result.created.length) console.log('New login credentials: backend/private/seed-credentials.json (private; never publish).');
  } catch (error) {
    console.error('Account seed failed:', error.name, error.code || '', String(error.message).replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[MongoDB URI hidden]'));
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}
