/** Headless Chrome with one page; ev(expression) evaluates in it. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** files: url path → Buffer or file path */
export async function chrome(files) {
  const srv = http.createServer((q, r) => {
    const f = files[q.url];
    if (!f) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': q.url === '/' ? 'text/html' : 'application/octet-stream' });
    r.end(typeof f === 'string' ? fs.readFileSync(f) : f);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'figures-'));
  const exe = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((x) => x && fs.existsSync(x));
  if (!exe) throw new Error('Chrome not found: set CHROME to its path');
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const ch = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--enable-unsafe-swiftshader', url], { stdio: 'ignore' });
  process.on('exit', () => ch.kill());
  let port;
  for (let i = 0; i < 150 && !port; i++) {
    await sleep(100);
    try { port = fs.readFileSync(dir + '/DevToolsActivePort', 'utf8').split('\n')[0]; } catch {}
  }
  let t;
  for (let i = 0; i < 80 && !t; i++) {
    await sleep(100);
    try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.url === url); } catch {}
  }
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const wait = {};
  ws.onmessage = (e) => { const m = JSON.parse(e.data); wait[m.id]?.(m); };
  const ev = (x) => new Promise((ok, no) => {
    wait[++id] = (m) => {
      const x = m.result?.exceptionDetails;
      if (x || m.error) no(new Error(x?.exception?.description ?? JSON.stringify(m.error ?? x)));
      else ok(m.result.result.value);
    };
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: x, returnByValue: true, awaitPromise: true } }));
  });
  for (let i = 0; i < 100 && !(await ev('!!window.rig')); i++) await sleep(100);
  return { ev, close: async () => { ch.kill(); srv.close(); await sleep(400); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} } };
}
