// Runs the game server (port 3000) and the Vite client dev server (port 5173) together.
import { spawn } from 'node:child_process';

const procs = [
  spawn('npm', ['run', 'dev', '-w', 'server'], { stdio: 'inherit', shell: true }),
  spawn('npm', ['run', 'dev', '-w', 'client'], { stdio: 'inherit', shell: true }),
];

const stop = () => {
  for (const p of procs) p.kill();
  process.exit();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) {
  p.on('exit', (code) => {
    if (code) console.log(`[dev] a process exited with code ${code}`);
  });
}
