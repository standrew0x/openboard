import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('./scripts/protect-token.ps1', import.meta.url));
const safeError = message => Object.assign(new Error(message), { status: 400 });
export function validateToken(value) {
  if (typeof value !== 'string' || !/^[\x21-\x7e]{16,512}$/.test(value.trim())) {
    throw safeError('Paste a valid ngrok access token (16–512 characters, with no spaces).');
  }
  return value.trim();
}

export class TokenStore {
  constructor({ directory = process.env.OPENBOARD_CREDENTIAL_DIR || (process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Openboard', 'credentials')), platform = process.platform } = {}) {
    this.supported = platform === 'win32' && !!directory;
    this.file = directory ? path.join(path.resolve(directory), 'ngrok-token.dpapi') : null;
    this.pending = Promise.resolve();
  }
  queue(operation) {
    const result = this.pending.then(operation);
    this.pending = result.catch(() => {});
    return result;
  }
  async status() {
    await this.pending;
    let saved = false;
    if (this.supported) {
      try { await fs.access(this.file); saved = true; }
      catch (error) { if (error.code !== 'ENOENT') throw safeError('The saved token could not be accessed. Check your Windows folder permissions.'); }
    }
    return { supported: this.supported, saved };
  }
  run(operation, token = '') {
    if (!this.supported) throw safeError('Secure token storage requires Windows. You can still paste a token for each connection.');
    return new Promise((resolve, reject) => {
      const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const child = spawn(executable, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', helper, '-Operation', operation, '-TargetPath', this.file], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      let output = '', failed = false;
      const failure = () => safeError(operation === 'save' ? 'Windows could not securely save the token. Your previous saved token was kept. Try again or use it for this connection only.' : 'Windows could not unlock the saved token. Paste it again to replace it, or choose Forget token.');
      const timer = setTimeout(() => { failed = true; child.kill(); }, 15000);
      child.stdout.on('data', bytes => { output += bytes.toString('utf8'); if (output.length > 2048) { failed = true; child.kill(); } });
      // Never forward PowerShell errors or token output to application logs.
      child.stderr.on('data', () => {});
      child.stdin.on('error', () => { failed = true; });
      child.on('error', () => { clearTimeout(timer); reject(failure()); });
      child.on('close', code => { clearTimeout(timer); if (code !== 0 || failed) reject(failure()); else resolve(output); });
      child.stdin.end(token, 'utf8');
    });
  }
  save(value) {
    const token = validateToken(value);
    return this.queue(async () => { await this.run('save', token); return { supported: true, saved: true }; });
  }
  read() {
    return this.queue(async () => {
      if (!this.supported) return null;
      try { await fs.access(this.file); } catch (error) { if (error.code === 'ENOENT') return null; throw safeError('The saved token could not be accessed. Check your Windows folder permissions.'); }
      return validateToken(await this.run('read'));
    });
  }
  forget() {
    return this.queue(async () => {
      if (this.supported) {
        try { await fs.rm(this.file, { force: true }); }
        catch { throw safeError('Windows could not remove the saved token. Check your folder permissions and try again.'); }
      }
      return { supported: this.supported, saved: false };
    });
  }
}

export async function resolveToken(explicit, store, environment = process.env.NGROK_AUTHTOKEN) {
  if (typeof explicit === 'string' && explicit.trim()) return validateToken(explicit);
  const saved = await store.read();
  return saved || (environment ? validateToken(environment) : null);
}
