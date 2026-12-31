import { randomBytes, createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeLinkURL } from './public/links.js';
import { cleanPreview, embedSpec } from './public/embeds.js';
import { placeBurrow } from './public/production-model.js';
import { createBurrowLibrary } from './burrow-library.mjs';
const fail = (status, message) => Object.assign(Error(message), { status });
const digest = value => createHash('sha256').update(value).digest('hex');

/**
 * Native loopback integration. Burrow's capability cannot read cards or edit/delete boards.
 * In the other direction, Openboard's own window can browse the paired Burrow library, read-only.
 */
export function installBurrowBridge(owner, { db, getBoard, saveBoard, linkAsset, storeAsset, incoming, previewLink, ownerKey }) {
  db.exec('CREATE TABLE IF NOT EXISTS burrow_connections(id TEXT PRIMARY KEY,hash TEXT NOT NULL,created TEXT NOT NULL);');
  const library = createBurrowLibrary(db);
  let pairing = null;
  let pending = Promise.resolve();
  owner.post('/api/burrow/pairing', (_req, res) => {
    pairing = { code: randomBytes(12).toString('hex'), expires: Date.now() + 300000, attempts: 0 };
    res.json({ code: pairing.code, expires: pairing.expires });
  });
  owner.get('/api/burrow/connections', (_req, res) => res.json(db.prepare('SELECT id,created FROM burrow_connections ORDER BY created DESC').all()));
  owner.delete('/api/burrow/connections/:id', (req, res) => {
    db.prepare('DELETE FROM burrow_connections WHERE id=?').run(req.params.id);
    library.forget(req.params.id);
    res.json({ revoked: true });
  });
  const base = '/integrations/burrow/v1';
  owner.use(base, (req, _res, next) => {
    if (req.method !== 'POST' || req.headers.origin || req.headers['x-openboard-client'] !== 'burrow') return next(fail(403, 'Use the paired Burrow desktop app.'));
    if (req.path === '/pair') return next();
    const token = String(req.headers['x-openboard-capability'] || '');
    const connection = /^[a-f\d]{64}$/.test(token) && db.prepare('SELECT id FROM burrow_connections WHERE hash=?').get(digest(token));
    if (!connection) return next(fail(401, 'Connect Burrow to Openboard again.'));
    req.burrowConnection = connection.id;
    next();
  });
  owner.post(base + '/pair', (req, res) => {
    const code = String(req.body.code || '').trim().toLowerCase();
    if (!pairing || pairing.expires < Date.now() || ++pairing.attempts > 12 || !/^[a-f\d]{24}$/.test(code)
      || !timingSafeEqual(Buffer.from(code), Buffer.from(pairing.code))) throw fail(403, 'The connection code expired or is incorrect. Generate a new code in Openboard.');
    const token = randomBytes(32).toString('hex'), id = randomUUID();
    db.prepare('INSERT INTO burrow_connections VALUES(?,?,?)').run(id, digest(token), new Date().toISOString());
    pairing = null;
    res.json({ token });
  });
  owner.post(base + '/status', (_req, res) => res.json({ connected: true }));
  owner.post(base + '/boards', (_req, res) => res.json(db.prepare('SELECT id,title FROM boards ORDER BY updated DESC').all()));
  owner.post(base + '/disconnect', (req, res) => {
    db.prepare('DELETE FROM burrow_connections WHERE id=?').run(req.burrowConnection);
    library.forget(req.burrowConnection);
    res.json({ disconnected: true });
  });
  // Burrow says where its library is, so the owner's window can browse it. This
  // uses the pairing the owner already made; nothing is copied or uploaded.
  owner.post(base + '/library', (req, res) => { library.announce(req.burrowConnection, req.body); res.json({ linked: true }); });

  // Reads need the owner key too, unlike the app's other GET routes, because
  // this is another app's library.
  const browse = '/api/burrow/library';
  owner.use(browse, (req, res, next) => {
    if (req.headers['x-openboard-key'] !== ownerKey) return next(fail(403, 'Open the local app to browse Burrow.'));
    res.set('Cross-Origin-Resource-Policy', 'same-origin');
    next();
  });
  owner.get(browse, (_req, res) => res.json(library.status()));
  owner.get(browse + '/references', (req, res) => {
    const whole = value => /^\d{1,15}$/.test(value || '') ? Number(value) : 0;
    res.json(library.references({ query: typeof req.query.q === 'string' ? req.query.q : '', board: whole(req.query.board), offset: whole(req.query.offset) }));
  });
  owner.get(browse + '/thumbs/:hash', async (req, res) => res.type('image/webp').send(await library.thumbnail(req.params.hash)));
  owner.post(browse + '/resolve', async (req, res) => {
    const mode = req.body.mode === 'copy' ? 'copy' : 'reference', cards = [];
    // The window loads link previews itself after the card is placed.
    for (const { raw, width, height } of library.resolve(req.body.ids)) cards.push({ card: await prepare(raw, mode, false), width, height });
    res.json({ cards });
  });
  owner.post('/api/burrow/open', (req, res) => res.json(library.launch(req.body.key)));

  async function prepare(raw, mode, withPreview = true) {
    if (!raw || !/^[a-zA-Z0-9-]{1,100}$/.test(raw.key || '')) throw fail(400, 'Invalid Burrow reference.');
    const title = String(raw.title || 'Burrow reference').slice(0, 160);
    const caption = String(raw.note || '').slice(0, 430);
    const range = raw.range;
    if (range && (!Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end) || range.start < 0 || range.end <= range.start || range.end > 86400000)) throw fail(400, 'Invalid video clip range.');
    const origin = { app: 'burrow', key: raw.key };
    let card;
    if (raw.path) {
      const asset = await linkAsset(raw.path);
      let stored = asset;
      if (mode === 'copy') {
        const temp = path.join(incoming, randomUUID());
        try {
          const before = await fs.stat(raw.path);
          await fs.copyFile(raw.path, temp, 1);
          const after = await fs.stat(raw.path);
          if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) throw fail(409, 'The source changed while it was being copied. Try again.');
          stored = await storeAsset(temp, title + path.extname(raw.path));
        } finally { await fs.rm(temp, { force: true }); }
      }
      card = { type: stored.mime.startsWith('video/') ? 'video' : stored.mime.startsWith('audio/') ? 'audio' : 'image', asset: stored.id, caption: [title, caption].filter(Boolean).join('\n') };
    } else {
      let url; try { url = normalizeLinkURL(raw.url); } catch { throw fail(400, 'This reference needs a source URL.'); }
      const spec = embedSpec(url);
      const suffix = range ? `Clip ${(range.start / 1000).toFixed(3)}–${(range.end / 1000).toFixed(3)} s` : '';
      const direct = spec?.kind === 'video' ? { kind: 'video', media: url } : null;
      card = { type: 'link', url, title, caption: [caption, suffix].filter(Boolean).join('\n') };
      if (withPreview) card.preview = cleanPreview({ ...await previewLink(url), canonical: url, ...direct });
      else if (direct) card.preview = cleanPreview({ canonical: url, ...direct });
    }
    if (range) card.playbackRange = { start: range.start, end: range.end };
    return { ...card, origin };
  }
  owner.post(base + '/send', async (req, res) => {
    // Serialise async file imports so incoming batches append to the latest
    // saved revision instead of overwriting another sender's batch.
    const work = pending.then(async () => {
      const connected = () => Boolean(db.prepare('SELECT id FROM burrow_connections WHERE id=?').get(req.burrowConnection));
      if (!connected()) throw fail(401, 'This Burrow connection has been revoked.');
      const { boardId, items, mode } = req.body;
      if (!Array.isArray(items) || items.length < 1 || items.length > 100 || !['reference', 'copy'].includes(mode)) throw fail(400, 'Send between 1 and 100 references, using reference or copy mode.');
      getBoard(String(boardId));
      const prepared = [];
      for (const raw of items) prepared.push(await prepare(raw, mode));
      if (!connected()) throw fail(401, 'This Burrow connection has been revoked.');
      const board = getBoard(String(boardId));
      const fresh = prepared.filter((item, index) => !board.items.some((old) => old.origin?.app === 'burrow' && old.origin.key === item.origin.key)
        && prepared.findIndex((other) => other.origin.key === item.origin.key) === index);
      if (board.items.length + fresh.length > 2000) throw fail(400, 'This board does not have enough room. Choose another board.');
      placeBurrow(board, fresh, randomUUID);
      const saved = fresh.length ? saveBoard(board.id, board) : board;
      return { boardId: saved.id, boardTitle: saved.title, added: fresh.length, duplicates: prepared.length - fresh.length };
    });
    pending = work.catch(() => {});
    res.status(201).json(await work);
  });
}
