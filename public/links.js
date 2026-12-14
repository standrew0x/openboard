// Shared by the editor and server. Never fetch a linked page automatically.
export function normalizeLinkURL(value, allowBare = false) {
  if (typeof value !== 'string') throw new Error('Enter a website address.');
  let text = value.trim();
  if (!text || text.length > 4096 || /[\s\u0000-\u001f\u007f\\]/.test(text)) throw new Error('Enter a valid website address without spaces.');
  if (allowBare && /^(?:localhost|(?:[a-z0-9-]+\.)+[a-z0-9-]+)(?::\d+)?(?:[/?#]|$)/i.test(text)) text = 'https://' + text;
  let url;
  try { url = new URL(text); } catch { throw new Error('Enter a website address, such as https://example.com.'); }
  if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password || url.href.length > 4096) {
    throw new Error('Use an http:// or https:// website link without a username or password.');
  }
  return url.href;
}
