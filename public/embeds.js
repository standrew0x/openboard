import { normalizeLinkURL } from './links.js';

export function embedSpec(value) {
  let url; try { url = new URL(normalizeLinkURL(value)); } catch { return null; }
  const host = url.hostname.toLowerCase().replace(/^www\./, ''), parts = url.pathname.split('/').filter(Boolean);
  let id;
  if (['vimeo.com','player.vimeo.com'].includes(host) && !url.port) {
    id = host === 'player.vimeo.com' && parts[0] === 'video' ? parts[1]
      : /^\d+$/.test(parts[0] || '') ? parts[0] : null;
    const hash = url.searchParams.get('h') || (host === 'vimeo.com' ? parts[1] : '');
    if (/^\d{1,18}$/.test(id || '') && (!hash || /^[a-zA-Z0-9]{6,64}$/.test(hash))) {
      const params = new URLSearchParams({ autoplay:'1', dnt:'1', playsinline:'1' });
      if (hash) params.set('h', hash);
      return { provider:'Vimeo',kind:'embed',id,frame:`https://player.vimeo.com/video/${id}?${params}` };
    }
  }
  if (['youtube.com','m.youtube.com','youtube-nocookie.com','youtu.be'].includes(host)) {
    id = host === 'youtu.be' ? parts[0] : ['shorts','embed','live'].includes(parts[0]) ? parts[1] : url.searchParams.get('v');
    if (/^[\w-]{11}$/.test(id || '')) {
      const raw = url.searchParams.get('t') || url.searchParams.get('start') || '0';
      const start = /^\d+$/.test(raw) ? Number(raw) : [...raw.matchAll(/(\d+)(h|m|s)/g)].reduce((n,m)=>n+Number(m[1])*({h:3600,m:60,s:1}[m[2]]),0);
      return { provider:'YouTube', kind:'embed', id, image:`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, frame:`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&start=${Math.min(start,86400)}` };
    }
  }
  if (host === 'instagram.com' && ['p','reel','tv'].includes(parts[0]) && /^[\w-]{3,80}$/.test(parts[1] || '')) return { provider:'Instagram', kind:'embed', id:parts[1], frame:`https://www.instagram.com/p/${parts[1]}/embed/` };
  if (['x.com','twitter.com','mobile.twitter.com'].includes(host)) {
    id = url.pathname.match(/\/(?:status|statuses)\/(\d{5,25})/)?.[1];
    if (id) return { provider:'X', kind:'embed', id, frame:`https://platform.twitter.com/embed/Tweet.html?id=${id}&dnt=true&theme=light` };
  }
  if (/^(?:[a-z]{2}\.)?pinterest\.(?:com|co\.uk|ca|de|fr|com\.au)$/.test(host) && parts[0] === 'pin' && /^\d{5,30}$/.test(parts[1] || '')) return { provider:'Pinterest', kind:'embed', id:parts[1], frame:`https://assets.pinterest.com/ext/embed.html?id=${parts[1]}` };
  if (/\.(png|jpe?g|gif|webp|avif)$/i.test(url.pathname) || (host === 'pbs.twimg.com' && url.searchParams.has('format'))) return { provider:host, kind:'image', media:url.href };
  if (/\.(mp4|m4v|webm|mov)$/i.test(url.pathname)) return { provider:host, kind:'video', media:url.href };
  return null;
}

export function cleanPreview(value) {
  if (!value || typeof value !== 'object') return undefined;
  const result = {};
  for (const key of ['image','media','canonical']) {
    try { if (value[key]) result[key] = normalizeLinkURL(value[key]); } catch {}
  }
  if (['image','video'].includes(value.kind)) result.kind = value.kind;
  for (const [key,max] of [['title',160],['description',500]]) if(typeof value[key] === 'string') result[key]=value[key].slice(0,max);
  if(value.unavailable) result.unavailable=true;
  return result;
}
