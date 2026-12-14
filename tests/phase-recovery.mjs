// Isolated acceptance for group portability and conflict-safe board-trash recovery.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const root = process.cwd();
const run = path.join(root, '.cache', `test-phase-recovery-${Date.now()}`);
const packaged = !!process.env.OPENBOARD_TEST_PACKAGED;
const payload = packaged ? path.join(root, 'release/win-unpacked/resources/app') : root;
const runtime = packaged ? path.join(root, 'release/win-unpacked/resources/runtime/node.exe') : process.execPath;
const base = 'http://127.0.0.1:50981';
await fs.mkdir(run, { recursive: true });
const report = { packaged, checks: [] };
let server, key;
const check = message => { report.checks.push(message); console.log('PASS', message); };
const headers = () => ({ 'X-Openboard-Key': key });
async function api(route, method = 'GET', body) {
    const response = await fetch(base + route, { method, headers: { ...headers(), 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    assert.ok(response.ok, await response.clone().text());
    return response.json();
}
const note = (id, x, html, groupId) => ({ id, type: 'text', x, y: 40, w: 280, h: 180, html, groupId, color: '#ffffff', fontSize: 18 });

try {
    server = spawn(runtime, ['server.mjs'], { cwd: payload, windowsHide: true, stdio: 'ignore', env: { ...process.env, NGROK_AUTHTOKEN: '', OPENBOARD_PORT: '50981', OPENBOARD_VIEW_PORT: '50982', OPENBOARD_DATA: path.join(run, 'data'), OPENBOARD_CREDENTIAL_DIR: path.join(run, 'credentials') } });
    for (let i = 0; i < 100 && !key; i++) {
        try { key = (await (await fetch(base + '/api/bootstrap')).json()).key; } catch {}
        if (!key) await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(key);
    const bytes = await fs.readFile(path.join(root, 'tests/fixtures/playback-test.mp4'));
    const mediaForm = new FormData(); mediaForm.append('file', new Blob([bytes]), 'test.mp4');
    const imported = await fetch(base + '/api/media', { method: 'POST', headers: headers(), body: mediaForm });
    assert.ok(imported.ok); const asset = await imported.json();
    const source = await api('/api/boards', 'POST', { title: 'Portable group', items: [note('a', 40, '<b>Reference</b>', 'group-a'), { ...note('b', 360, '', 'group-a'), type: 'video', asset: asset.id, mediaFit: 'cover', playbackRange: { start: 500, end: 1500 } }], connections: [{ id: 'a-b', from: 'a', to: 'b', arrow: true }] });
    const backupResponse = await fetch(base + `/api/boards/${source.id}/backup`); assert.equal(backupResponse.status, 200);
    const backup = await backupResponse.arrayBuffer();
    await fs.writeFile(path.join(run, 'group.openboard.zip'), Buffer.from(backup));
    const restoreForm = new FormData(); restoreForm.append('file', new Blob([backup]), 'group.zip');
    const restoredResponse = await fetch(base + '/api/restore', { method: 'POST', headers: headers(), body: restoreForm });
    assert.equal(restoredResponse.status, 201); const restored = await restoredResponse.json();
    assert.notEqual(restored.id, source.id); assert.equal(restored.items.length, 2);
    assert.ok(restored.items[0].groupId); assert.equal(restored.items[0].groupId, restored.items[1].groupId);
    assert.equal(restored.connections[0].from, restored.items[0].id); assert.equal(restored.connections[0].to, restored.items[1].id);
    assert.deepEqual(restored.items[1].playbackRange, { start: 500, end: 1500 }); assert.equal(restored.items[1].mediaFit, 'cover');
    assert.equal(restored.items[0].html, source.items[0].html); assert.equal(restored.items[1].x, source.items[1].x);
    assert.equal((await fs.readdir(path.join(run, 'data/media'))).length, 1);
    check('Portable ZIP restores groups, connector geometry, non-destructive video settings and original media without an additional managed copy');

    const linker = await api('/api/boards', 'POST', { title: 'Linking board', items: [{ ...note('link', 0, ''), type: 'board', title: source.title, boardId: source.id }] });
    await api(`/api/boards/${source.id}`, 'DELETE', { revision: source.revision });
    const changed = await api(`/api/boards/${linker.id}`); assert.equal(changed.items.length, 0);
    changed.items.push(note('new-edit', 90, 'Independent edit'));
    const saved = await api(`/api/boards/${linker.id}`, 'PUT', changed);
    const recovery = await api(`/api/board-trash/${source.id}/restore`, 'POST', {});
    assert.equal(recovery.board.id, source.id); assert.equal(recovery.skippedLinks, 1); assert.equal(recovery.restoredLinks, 0);
    const current = await api(`/api/boards/${linker.id}`); assert.deepEqual(current.items, saved.items); assert.equal(current.revision, saved.revision);
    check('Restoring a trashed board preserves independent edits on a linking board and reports the skipped link');
    report.status = 'passed';
} catch (error) {
    report.status = 'failed'; report.error = error.stack; console.error(error); process.exitCode = 1;
} finally {
    if (server && server.exitCode === null) {
        const ended = once(server, 'exit'); await api('/api/shutdown', 'POST').catch(() => {});
        await Promise.race([ended, new Promise(resolve => setTimeout(resolve, 2000))]);
        if (server.exitCode === null) server.kill();
    }
    await fs.writeFile(path.join(run, 'report.json'), JSON.stringify(report, null, 2));
    console.log('Report:', path.join(run, 'report.json'));
}
