import test from 'node:test';
import assert from 'node:assert/strict';
import { embedSpec, cleanPreview } from '../public/embeds.js';
import { publicAddress, fetchPublic, parsePreview } from '../preview.mjs';

test('recognizes supported embeds and direct media without accepting lookalike hosts',()=>{
  for(const url of ['https://youtube.com/watch?v=M7lc1UVf-VE','https://youtu.be/M7lc1UVf-VE?t=1m2s','https://www.youtube.com/shorts/M7lc1UVf-VE'])assert.equal(embedSpec(url).provider,'YouTube');
  assert.match(embedSpec('https://youtu.be/M7lc1UVf-VE?t=1m2s').frame,/start=62/);
  assert.equal(embedSpec('https://www.instagram.com/reel/ABC_def123/').provider,'Instagram');
  assert.equal(embedSpec('https://x.com/example/status/1234567890123').provider,'X');
  assert.equal(embedSpec('https://www.pinterest.com/pin/1234567890123/').provider,'Pinterest');
  assert.equal(embedSpec('https://cdn.example.org/video.mp4?token=abc').kind,'video');
  assert.equal(embedSpec('https://cdn.example.org/image.webp').kind,'image');
  for(const url of ['https://youtube.com.evil.test/watch?v=M7lc1UVf-VE','javascript:alert(1)','https://instagram.com/reel/%22%3E%3Cscript','https://www.youtube.com/watch?v=bad'])assert.equal(embedSpec(url),null);
});
test('parses text and thumbnail metadata without retaining scripts or arbitrary frame HTML',()=>{
  const result=parsePreview('<title>Fallback</title><meta property="og:title" content="Ideas &amp; references"><meta property="og:image" content="/cover.jpg"><meta property="og:video" content="https://cdn.example.com/a.mp4"><meta property="og:video:type" content="video/mp4"><script>alert(1)</script>','https://example.com/post');
  assert.equal(result.title,'Ideas & references');assert.equal(result.image,'https://example.com/cover.jpg');assert.equal(result.kind,'video');assert.equal(result.html,undefined);
  assert.equal(cleanPreview({image:'file:///C:/secret.png',media:'javascript:alert(1)',frame:'https://evil.example'}).image,undefined);
});
test('preview fetching rejects local, private and reserved network addresses',async()=>{
  for(const ip of ['127.0.0.1','10.1.2.3','192.168.1.1','172.16.1.1','169.254.169.254','0.0.0.0','::1','fe80::1','fc00::1','::ffff:127.0.0.1'])assert.equal(publicAddress(ip),false,ip);
  assert.equal(publicAddress('8.8.8.8'),true);
  for(const url of ['http://127.0.0.1/','http://[::1]/','http://169.254.169.254/','http://localhost/','https://example.com:4444/'])await assert.rejects(fetchPublic(url));
});
