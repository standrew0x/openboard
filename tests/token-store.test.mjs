import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { TokenStore, resolveToken } from '../token-store.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(os.tmpdir(), `test-token-${Date.now()}`, 'credentials');
const synthetic = () => `synthetic_only_${randomBytes(24).toString('hex')}_$();'\"`;

test('Windows credential encryption, restart, replacement and removal', { skip: process.platform !== 'win32' }, async t => {
  const store = new TokenStore({ directory });
  const first = synthetic(), second = synthetic();
  await t.test('writes encrypted bytes with private Windows permissions', async () => {
    assert.deepEqual(await store.status(), { supported: true, saved: false });
    await store.save(first);
    const encrypted = await fs.readFile(store.file);
    assert.ok(encrypted.length > first.length);
    assert.equal(encrypted.includes(Buffer.from(first)), false);
    assert.equal(encrypted.includes(Buffer.from(first, 'utf16le')), false);
    assert.equal(await store.read(), first);
    const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$acl=[IO.Directory]::GetAccessControl($env:OPENBOARD_TEST_CREDENTIAL_DIR); $acl.AreAccessRulesProtected; $acl.Access.IdentityReference.Value'], { windowsHide: true, env: { ...process.env, OPENBOARD_TEST_CREDENTIAL_DIR: directory } });
    assert.match(stdout, /True/); assert.doesNotMatch(stdout, /Everyone|BUILTIN\\Users|Authenticated Users/i);
  });
  await t.test('loads after a fresh process and resolves explicit, saved, then environment tokens', async () => {
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', "import {TokenStore} from './token-store.mjs';import{createHash}from'node:crypto';const token=await new TokenStore().read();console.log(createHash('sha256').update(token).digest('hex'));"], { cwd: root, env: { ...process.env, OPENBOARD_CREDENTIAL_DIR: directory }, windowsHide: true });
    const { createHash } = await import('node:crypto');
    assert.equal(stdout.trim(), createHash('sha256').update(first).digest('hex'));
    assert.equal(await resolveToken(second, store, 'synthetic_environment_token'), second);
    assert.equal(await resolveToken('', store, 'synthetic_environment_token'), first);
  });
  await t.test('replaces atomically and leaves the saved value intact after invalid input', async () => {
    await store.save(second);
    assert.equal(await store.read(), second);
    assert.throws(() => store.save('bad token'), /Paste a valid/);
    assert.equal(await store.read(), second);
    assert.deepEqual(await fs.readdir(directory), ['ngrok-token.dpapi']);
  });
  await t.test('damaged ciphertext fails closed and can be replaced', async () => {
    const encrypted = await fs.readFile(store.file); encrypted[encrypted.length - 1] ^= 1;
    await fs.writeFile(store.file, encrypted);
    await assert.rejects(store.read(), /could not unlock/);
    await assert.rejects(resolveToken('', store, 'synthetic_environment_token'), /could not unlock/);
    await store.save(first); assert.equal(await store.read(), first);
  });
  await t.test('forget removes the persistent copy and permits environment fallback', async () => {
    await store.forget(); await store.forget();
    assert.equal((await store.status()).saved, false); assert.equal(await store.read(), null);
    assert.equal(await resolveToken('', store, 'synthetic_environment_token'), 'synthetic_environment_token');
    assert.equal(await resolveToken('', store, ''), null);
    assert.deepEqual(await fs.readdir(directory), []);
  });
});

test('unsupported platforms never fall back to plaintext storage', async () => {
  const store = new TokenStore({ directory: path.join(directory, 'unsupported'), platform: 'linux' });
  await assert.rejects(store.save(synthetic()), /requires Windows/);
  assert.deepEqual(await store.status(), { supported: false, saved: false });
  assert.equal(await store.read(), null);
  await assert.rejects(fs.access(store.file), { code: 'ENOENT' });
});
