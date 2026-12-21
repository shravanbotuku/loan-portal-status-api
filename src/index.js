'use strict';

const { loadConfig } = require('./config');
const { createApp } = require('./app');

const config = loadConfig();
const server = createApp(config);

server.listen(config.port, () => {
  console.log(JSON.stringify({ time: new Date().toISOString(), level: 'info', msg: 'listening', port: config.port }));
});

// Kubernetes sends SIGTERM when it replaces a pod: finish open requests, then exit.
process.on('SIGTERM', () => {
  server.markShuttingDown();
  server.close(() => process.exit(0));
});
