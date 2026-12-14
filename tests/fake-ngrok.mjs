import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

export async function forward({ authtoken, addr }) {
  const events = path.join(process.env.OPENBOARD_DATA, 'test-tunnel-events.jsonl');
  // Only a fingerprint of a synthetic token is recorded, never its value.
  await fs.appendFile(events, JSON.stringify({ event: 'start', tokenHash: createHash('sha256').update(authtoken).digest('hex'), addr }) + '\n');
  return {
    url: () => 'https://synthetic-ngrok.invalid',
    close: () => fs.appendFile(events, JSON.stringify({ event: 'close' }) + '\n'),
  };
}
