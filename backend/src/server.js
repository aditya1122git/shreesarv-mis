import { startAttendanceSelfieCleanup } from './utils/attendanceSelfies.js';
import { upgradeWorkflowAccess } from './utils/workflowAccess.js';
import { config, connectDatabase, disconnectDatabase } from './config/index.js';
import { createApp } from './app.js';
let server;
let stopSelfieCleanup;
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  if (server) await new Promise(resolve => server.close(resolve));
  await stopSelfieCleanup?.();
  await disconnectDatabase();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
try {
  console.log('\u{1F680} Starting Shreesarv MIS Server...');
  const app = createApp({
    onProgress: stage => {
      if (stage === 'middleware') console.log('\u2699\uFE0F Configuring middleware...');
      if (stage === 'routes') console.log('\u{1F6E3}\uFE0F Setting up routes...');
    }
  });
  console.log('\u{1F517} Connecting to MongoDB...');
  await connectDatabase();
  await upgradeWorkflowAccess();
  console.log('\u2705 MongoDB connected successfully');
  await new Promise((resolve, reject) => {
    server = app.listen(config.port, '0.0.0.0', resolve);
    server.once('error', reject);
  });
  stopSelfieCleanup = startAttendanceSelfieCleanup();
  console.log(`\u2705 Server running on port ${config.port}`);
} catch (error) {
  const message = String(error.message).replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[MongoDB URI hidden]');
  if(error.code==='EADDRINUSE'){
    console.error(`\u274C Port ${config.port} is already in use. Stop the existing backend before running npm start again.`);
    console.error('For the VPS, use docker compose up -d --build: host port 5003 maps to container port 5000.');
  }else{
    console.error('\u274C Server startup failed:', message);
  }
  await disconnectDatabase();
  process.exitCode = 1;
}
