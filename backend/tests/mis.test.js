import test,{before,after,mock} from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import crypto from 'node:crypto'
import {MongoMemoryReplSet} from 'mongodb-memory-server'
import request from 'supertest'
import mongoose from 'mongoose'
process.env.NODE_ENV='test'
process.env.JWT_SECRET_KEY=crypto.randomBytes(48).toString('hex')
const adminPassword='IntegrationAdmin@Test123'

process.env.MONGOMS_DOWNLOAD_DIR=path.resolve('../.cache/mongodb')
process.env.MONGOMS_DOWNLOAD_IGNORE_MISSING_HEADER='true'
const {config}=await import('../src/config/index.js')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'shreesarv-mis-'))
config.uploadDir=tmp
const {createApp}=await import('../src/app.js')
const {seed,referenceAccounts}=await import('../scripts/seed.js')
const {User,Record,Leave,Captcha}=await import('../src/models/index.js')
const {today}=await import('../src/utils/helpers.js')
let mongo,app,admin,worker,other,monitor,employee,peer
async function challenge(agent,headers={}){
  // Deterministic randomness in tests only; the real API never exposes its answer.
  const random=mock.method(crypto,'randomInt',(min,max)=>max===undefined?0:min)
  try{
    const response=await agent.get('/api/auth/captcha').set(headers).expect(200)
    const svg=Buffer.from(response.body.image.split(',')[1],'base64').toString('utf8')
    assert.ok(!svg.includes('<text'))
    return {id:response.body.id,answer:'AAAAA',cookie:response.headers['set-cookie'][0].split(';')[0],setCookie:response.headers['set-cookie'][0]}
  }finally{random.mock.restore()}
}
async function signIn(agent,credentials){const c=await challenge(agent);return agent.post('/api/auth/login').send({...credentials,captchaId:c.id,captchaAnswer:c.answer}).expect(200)}

before(async()=>{mongo=await MongoMemoryReplSet.create({replSet:{count:1},binary:{version:'7.0.31',downloadDir:process.env.MONGOMS_DOWNLOAD_DIR}});await mongoose.connect(mongo.getUri(),{dbName:'mis_test'});await seed({accounts:[{name:'Integration Admin',email:'admin@integration.test',role:'Super Admin',password:adminPassword}],credentialsFile:null});app=createApp();admin=request.agent(app);await signIn(admin,{identifier:'EMP001',password:adminPassword})}, {timeout:300000})
after(async()=>{await mongoose.disconnect();if(mongo)await mongo.stop();fs.rmSync(tmp,{recursive:true,force:true})})

test('Login CAPTCHA rejects missing, wrong, expired, replayed and cross-browser challenges',async()=>{
  const guest=request.agent(app),credentials={identifier:'EMP001',password:adminPassword}
  await guest.post('/api/auth/login').send(credentials).expect(400)
  let c=await challenge(guest)
  await guest.post('/api/auth/login').send({...credentials,captchaId:c.id,captchaAnswer:'WRONG'}).expect(400)
  await guest.post('/api/auth/login').set('Cookie',c.cookie).send({...credentials,captchaId:c.id,captchaAnswer:c.answer}).expect(400)
  c=await challenge(guest)
  await Captcha.updateOne({_id:c.id},{$set:{expiresAt:new Date(Date.now()-1000)}})
  await guest.post('/api/auth/login').send({...credentials,captchaId:c.id,captchaAnswer:c.answer}).expect(400)
  const old=await challenge(guest);c=await challenge(guest)
  assert.equal(await Captcha.exists({_id:old.id}),null)
  await request(app).post('/api/auth/login').send({...credentials,captchaId:c.id,captchaAnswer:c.answer}).expect(400)
  await guest.post('/api/auth/login').send({...credentials,captchaId:c.id,captchaAnswer:c.answer.toLowerCase()}).expect(400)
  c=await challenge(guest)
  await guest.post('/api/auth/login').send({...credentials,captchaId:c.id,captchaAnswer:c.answer}).expect(200)
  await guest.post('/api/auth/login').set('Cookie',c.cookie).send({...credentials,captchaId:c.id,captchaAnswer:c.answer}).expect(400)
})

test('Authentication, employee counter, role isolation and private attendance',async()=>{
  for (const endpoint of ['/health','/api/health']) {
    const health=await request(app).get(endpoint).expect(200)
    assert.equal(health.body.service,'Shreesarv MIS')
    assert.equal(health.body.database,'connected')
  }
  await request(app).get('/api/dashboard').expect(401)
  await request(app).post('/api/auth/login').set('Origin','https://untrusted.example').send({identifier:'EMP001',password:adminPassword}).expect(403)
  employee=(await admin.post('/api/employees').send({name:'Riya Worker',email:'riya@integration.test',role:'Employee',password:'WorkerPassword@Test123'}).expect(201)).body
  assert.equal(employee.employeeCode,'EMP002');assert.equal(employee.password,undefined)
  await admin.patch('/api/employees/'+employee._id).send({status:'archived'}).expect(200)
  peer=(await admin.post('/api/employees').send({name:'Karan Worker',email:'karan@integration.test',role:'Employee',password:'WorkerPassword@Test123'}).expect(201)).body
  assert.equal(peer.employeeCode,'EMP003')
  await admin.patch('/api/employees/'+employee._id).send({status:'active'}).expect(200)
  const observer=(await admin.post('/api/employees').send({name:'Read Only',email:'observer@integration.test',role:'Administration',password:'ObserverPassword@Test123'}).expect(201)).body
  worker=request.agent(app);other=request.agent(app);monitor=request.agent(app)
  await signIn(worker,{identifier:employee.employeeCode,password:'WorkerPassword@Test123'})
  await signIn(other,{identifier:peer.employeeCode,password:'WorkerPassword@Test123'})
  await signIn(monitor,{identifier:observer.employeeCode,password:'ObserverPassword@Test123'})
  const task=(await admin.post('/api/records/tasks').send({title:'Assigned only to Riya',assignedTo:employee._id,status:'pending',priority:'high'}).expect(201)).body
  assert.equal((await worker.get('/api/records/tasks').expect(200)).body.total,1)
  assert.equal((await other.get('/api/records/tasks').expect(200)).body.total,0)
  await other.get('/api/records/tasks/'+task._id).expect(404)
  await worker.patch('/api/records/tasks/'+task._id).send({assignedTo:peer._id}).expect(403)
  await worker.patch('/api/records/tasks/'+task._id).send({status:'completed',progress:100}).expect(200)
  await worker.get('/api/records/expenses').expect(403)
  await monitor.post('/api/records/work-reports').send({title:'Cannot write'}).expect(403)
  await monitor.get('/api/attendance').expect(403)
  await worker.post('/api/attendance/check-in').attach('file',Buffer.from('MZnotajpeg'),'fake.jpg').expect(400)
  const jpg=Buffer.from([255,216,255,224,0,16,74,70,73,70,255,217])
  const attendance=(await worker.post('/api/attendance/check-in').attach('file',jpg,'selfie.jpg').expect(201)).body
  await worker.post('/api/attendance/check-in').attach('file',jpg,'selfie.jpg').expect(409)
  await other.get(`/api/attendance/${attendance._id}/photo/in`).expect(404)
  await request(app).get(`/api/attendance/${attendance._id}/photo/in`).expect(401)
  await admin.get(`/api/attendance/${attendance._id}/photo/in`).expect(200)
  await worker.post('/api/attendance/check-out').attach('file',jpg,'selfie.jpg').expect(200)
  await worker.post('/api/attendance/check-out').attach('file',jpg,'selfie.jpg').expect(409)
})
test('Leave approvals deduct once and retain balance on replay',async()=>{
  const leave=(await worker.post('/api/attendance/leaves').send({type:'annual',startDate:today(),endDate:today(),reason:'Personal work'}).expect(201)).body
  const results=await Promise.all([admin.post(`/api/attendance/leaves/${leave._id}/review`).send({decision:'approved'}),admin.post(`/api/attendance/leaves/${leave._id}/review`).send({decision:'approved'})])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  assert.equal((await User.findById(employee._id)).leaveBalance.annual,17)
  assert.equal((await Leave.findById(leave._id)).status,'approved')
})
test('Validation, finance payments, payroll uniqueness and exports',async()=>{
  await admin.post('/api/records/social-accounts').send({title:'Unsupported',platform:'TikTok',status:'active'}).expect(400)
  await admin.post('/api/records/tasks').send({title:'Bad progress',status:'pending',priority:'low',progress:150}).expect(400)
  const invoice=(await admin.post('/api/records/invoices').send({title:'Client invoice',amount:1000,status:'sent'}).expect(201)).body
  const results=await Promise.all([admin.post(`/api/records/invoices/${invoice._id}/payments`).send({amount:700,reference:'PAY-1',date:today()}),admin.post(`/api/records/invoices/${invoice._id}/payments`).send({amount:700,reference:'PAY-2',date:today()})])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  const paid=await admin.post(`/api/records/invoices/${invoice._id}/payments`).send({amount:300,reference:'PAY-3',date:today()}).expect(200)
  assert.equal(paid.body.balance,0);assert.equal(paid.body.paymentStatus,'paid')
  await admin.patch(`/api/records/invoices/${invoice._id}`).send({amount:1500}).expect(409)
  await admin.delete(`/api/records/invoices/${invoice._id}`).expect(409)
  const salaryBody={title:'Salary',assignedTo:employee._id,month:today().slice(0,7),basic:30000,allowances:2000,deductions:1000}
  const salary=(await admin.post('/api/records/salaries').send(salaryBody).expect(201)).body
  assert.equal(salary.net,31000)
  await admin.post('/api/records/salaries').send(salaryBody).expect(409)
  await admin.post(`/api/records/salaries/${salary._id}/disburse`).expect(200)
  await admin.post(`/api/records/salaries/${salary._id}/disburse`).expect(409)
  const pdf=await admin.get('/api/records/invoices/export/pdf').expect(200)
  assert.equal(pdf.headers['content-type'],'application/pdf')
  const excel=await admin.get('/api/attendance/report/excel?month='+today().slice(0,7)).expect(200)
  assert.match(excel.headers['content-type'],/spreadsheetml/)
  const dash=await admin.get('/api/dashboard').expect(200);assert.equal(dash.body.finance.revenue,1000)
})
test('Role configuration and revoked sessions',async()=>{
  await admin.put('/api/roles/Administration').send({read:['tasks'],write:['tasks'],manage:[]}).expect(400)
  await worker.get('/api/audit').expect(403)
  await worker.post('/api/auth/logout').expect(200)
  await worker.get('/api/auth/me').expect(401)
  assert.ok(await Record.countDocuments()>0)
})
test('Cross-module codes, project milestones, report periods and broadcasts',async()=>{
  const social=(await admin.post('/api/records/social-accounts').send({title:'Company Instagram',platform:'Instagram',status:'active',assignedTo:peer._id}).expect(201)).body
  const post=(await admin.post('/api/records/social-posts').send({title:'Launch story',platform:'Instagram',status:'scheduled',account:social._id,scheduledDate:today(),assignedTo:peer._id}).expect(201)).body
  assert.notEqual(social.code,post.code)
  assert.equal((await other.get('/api/records/social-posts').expect(403)).status,403)
  const project=(await admin.post('/api/records/projects').send({title:'Website launch',status:'active',assignedTo:peer._id}).expect(201)).body
  await admin.post(`/api/records/projects/${project._id}/milestones`).send({title:'Design sign-off',deadline:today()}).expect(201)
  let detail=(await admin.get(`/api/records/projects/${project._id}`).expect(200)).body
  assert.equal(detail.milestones.length,1)
  await other.patch(`/api/records/projects/${project._id}/milestones/${detail.milestones[0]._id}`).send({completed:true}).expect(403)
  await admin.patch(`/api/records/projects/${project._id}/milestones/${detail.milestones[0]._id}`).send({completed:true}).expect(200)
  await admin.post('/api/records/announcements').send({title:'Company update',description:'A new internal announcement.'}).expect(201)
  assert.ok((await other.get('/api/notifications').expect(200)).body.some(n=>n.title==='Company update'))
  await other.post('/api/records/work-reports').send({title:'Today’s work',reportDate:today()}).expect(201)
  assert.equal((await other.get(`/api/records/work-reports?from=${today()}&to=${today()}`).expect(200)).body.total,1)
  await admin.get('/api/records/communications/export/excel').expect(200)
  const first=(await admin.post('/api/notifications/deadlines').expect(200)).body.message
  const second=(await admin.post('/api/notifications/deadlines').expect(200)).body.message
  assert.match(second,/^0 new/)
})

test('Reference account seeding is repeatable and never resets existing credentials',async()=>{
  const credentialsFile=path.join(tmp,'seed-credentials.json')
  const before=await User.findOne({employeeCode:'EMP001'}).select('+password')
  const first=await seed({credentialsFile})
  assert.equal(first.created.length,6)
  assert.equal(first.preserved.length,1)
  const firstReport=JSON.parse(fs.readFileSync(credentialsFile,'utf8'))
  assert.equal(firstReport.accounts.length,6)
  assert.ok(firstReport.accounts.every(a=>a.password.length>=12))
  assert.equal(new Set(firstReport.accounts.map(a=>a.password)).size,6)
  const second=await seed({credentialsFile})
  assert.equal(second.created.length,0)
  assert.equal(second.preserved.length,7)
  const after=await User.findOne({employeeCode:'EMP001'}).select('+password')
  assert.equal(after.password,before.password)
  for(const account of referenceAccounts.filter(a=>a.role!=='Super Admin'))assert.equal(await User.countDocuments({email:account.email}),1)
})

test('Production origin checks work behind the VPS reverse proxy',async()=>{
  const original=config.production
  config.production=true
  try{
    const sameSite=await request(app).post('/api/auth/login').set('Host','mis.example.com').set('X-Forwarded-Proto','https').set('Origin','https://mis.example.com').send({})
    assert.equal(sameSite.status,400)
    assert.equal(sameSite.headers['access-control-allow-origin'],'https://mis.example.com')
    await request(app).post('/api/auth/login').set('Host','mis.example.com').set('X-Forwarded-Proto','https').set('Origin','https://untrusted.example').send({}).expect(403)
  }finally{config.production=original}
})

test('Production CAPTCHA and session cookies support HTTP and stay Secure over HTTPS',async()=>{
  const original=config.production
  config.production=true
  try{
    const guest=request.agent(app),credentials={identifier:'EMP001',password:adminPassword}
    let c=await challenge(guest)
    assert.doesNotMatch(c.setCookie,/; Secure(?:;|$)/i)
    const login=await guest.post('/api/auth/login').send({...credentials,captchaId:c.id,captchaAnswer:c.answer}).expect(200)
    const httpSession=login.headers['set-cookie'].find(value=>value.startsWith('mis_session='))
    assert.doesNotMatch(httpSession,/; Secure(?:;|$)/i)
    assert.match(httpSession,/HttpOnly/)
    assert.match(httpSession,/SameSite=Strict/)
    await guest.get('/api/auth/me').expect(200)
    c=await challenge(request(app),{'X-Forwarded-Proto':'https'})
    assert.match(c.setCookie,/; Secure(?:;|$)/i)
    const secureLogin=await request(app).post('/api/auth/login').set('X-Forwarded-Proto','https').set('Cookie',c.cookie).send({...credentials,captchaId:c.id,captchaAnswer:c.answer}).expect(200)
    assert.match(secureLogin.headers['set-cookie'].find(value=>value.startsWith('mis_session=')),/; Secure(?:;|$)/i)
  }finally{config.production=original}
})
