import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const apiDirectory = fileURLToPath(new URL('../', import.meta.url));
const processes = [
  { name: 'API', args: ['dist/main.js'] },
  { name: 'Worker', args: ['dist/main.worker.js'] },
];

let shuttingDown = false;
let forcedShutdownTimer;

function stopAll(reason, exitCode = 1, signal = 'SIGTERM') {
  if (shuttingDown) return;

  shuttingDown = true;
  process.exitCode = exitCode;
  console.error('[supervisor] ' + reason + '; stopping both processes.');

  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      try {
        child.kill(signal);
      } catch (error) {
        console.error('[supervisor] Could not stop child process:', error);
      }
    }
  }

  forcedShutdownTimer = setTimeout(() => {
    console.error('[supervisor] Graceful shutdown timed out; forcing process termination.');
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // The process may already have exited.
        }
      }
    }
  }, 10_000);

  forcedShutdownTimer.unref();
}

const children = processes.map(({ name, args }) => {
  const child = spawn(process.execPath, args, {
    cwd: apiDirectory,
    env: process.env,
    stdio: 'inherit',
  });

  child.once('spawn', () => {
    console.log('[supervisor] ' + name + ' started (PID ' + child.pid + ').');
  });

  child.once('error', (error) => {
    console.error('[supervisor] Failed to start ' + name + ':', error);
    stopAll(name + ' failed to start');
  });

  child.once('exit', (code, signal) => {
    if (shuttingDown) return;

    const result = signal ? 'signal ' + signal : 'exit code ' + code;
    stopAll(name + ' stopped unexpectedly (' + result + ')');
  });

  return child;
});

process.once('SIGTERM', () => stopAll('Received SIGTERM from Railway', 0));
process.once('SIGINT', () => stopAll('Received SIGINT', 0));
