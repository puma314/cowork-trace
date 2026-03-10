#!/usr/bin/env node

const { spawn, exec } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

const PORT = process.env.PORT || 3456;
const serverPath = path.join(__dirname, '..', 'server.js');

// Check sessions directory exists
const sessionsDir = path.join(
  os.homedir(),
  'Library',
  'Application Support',
  'Claude',
  'local-agent-mode-sessions'
);

if (!fs.existsSync(sessionsDir)) {
  console.error('No cowork sessions found at:');
  console.error(`  ${sessionsDir}`);
  console.error('');
  console.error('Make sure you have Claude Desktop with cowork mode enabled.');
  process.exit(1);
}

// Start server
process.env.PORT = PORT;
const server = spawn(process.execPath, [serverPath], {
  stdio: 'pipe',
  env: { ...process.env, PORT: String(PORT) },
});

server.stdout.on('data', (data) => {
  const msg = data.toString().trim();
  if (msg) console.log(msg);
});

server.stderr.on('data', (data) => {
  const msg = data.toString().trim();
  if (msg) console.error(msg);
});

server.on('error', (err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});

server.on('close', (code) => {
  if (code !== 0 && code !== null) {
    console.error(`Server exited with code ${code}`);
  }
  process.exit(code || 0);
});

// Open browser after a short delay
setTimeout(() => {
  const url = `http://localhost:${PORT}`;
  const platform = os.platform();
  const cmd = platform === 'darwin' ? 'open'
    : platform === 'win32' ? 'start'
    : 'xdg-open';

  exec(`${cmd} ${url}`, (err) => {
    // Silently ignore if browser can't be opened
  });
}, 800);

// Graceful shutdown
process.on('SIGINT', () => {
  server.kill('SIGINT');
  process.exit(0);
});

process.on('SIGTERM', () => {
  server.kill('SIGTERM');
  process.exit(0);
});
