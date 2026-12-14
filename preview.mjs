import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns/promises';
import ipaddr from 'ipaddr.js';
import { Parser } from 'htmlparser2';
import { normalizeLinkURL } from './public/links.js';
import { embedSpec, cleanPreview } from './public/embeds.js';

export function publicAddress(address) {
  try { const ip=ipaddr.process(address); return ip.range()==='unicast'; } catch { return false; }
}
export async function fetchPublic(value, { redirects=4, maxBytes=2*1024*1024, timeout=10000 }={}) {
  const url=new URL(normalizeLinkURL(value));
  if(url.port && !['80','443'].includes(url.port)) throw new Error('Only public web ports are supported.');
  const host=url.hostname.replace(/^\[|\]$/g,'');
  const addresses=ipaddr.isValid(host)?[{address:host,family:ipaddr.parse(host).kind()==='ipv6'?6:4}]:await dns.lookup(host,{all:true});
  if(!addresses.length||addresses.some(a=>!publicAddress(a.address))) throw new Error('Only public website addresses can be previewed.');
  const target=addresses[0];
  return new Promise((resolve,reject)=>{
    const req=(url.protocol==='https:'?https:http).get(url,{headers:{'User-Agent':'Openboard/1.3 link-preview','Accept':'text/html,application/json,image/*,video/*;q=0.5','Range':`bytes=0-${maxBytes-1}`},lookup:(_host,options,cb)=>options?.all?cb(null,[target]):cb(null,target.address,target.family)},res=>{
      if([301,302,303,307,308].includes(res.statusCode)) {
        res.destroy();if(!redirects||!res.headers.location)return reject(new Error('Too many redirects.'));
        fetchPublic(new URL(res.headers.location,url).href,{redirects:redirects-1,maxBytes,timeout}).then(resolve,reject);return;
      }
      if(res.statusCode<200||res.statusCode>=300){res.destroy();reject(new Error('The source did not allow a preview.'));return;}
      const type=String(res.headers['content-type']||'').toLowerCase();
      if(type.startsWith('image/')||type.startsWith('video/')){res.destroy();resolve({url:url.href,type,body:''});return;}
      let size=0;const chunks=[];
      res.on('data',chunk=>{size+=chunk.length;if(size>maxBytes){res.destroy(new Error('Preview page is too large.'));return;}chunks.push(chunk);});
      res.on('end',()=>resolve({url:url.href,type,body:Buffer.concat(chunks).toString('utf8')}));res.on('error',reject);
    });
    const timer=setTimeout(()=>req.destroy(new Error('The preview request timed out.')),timeout);req.on('close',()=>clearTimeout(timer));req.on('error',reject);
  });
}
export function parsePreview(html, base) {
  const tags={};let title='',inTitle=false;
  const parser=new Parser({onopentag(name,attrs){if(name==='meta'){const key=(attrs.property||attrs.name||'').toLowerCase();if(!tags[key])tags[key]=attrs.content||'';}if(name==='title')inTitle=true;},ontext(text){if(inTitle)title+=text;},onclosetag(name){if(name==='title')inTitle=false;}},{decodeEntities:true});parser.end(html);
  const absolute=value=>{try{return normalizeLinkURL(new URL(value,base).href);}catch{return undefined;}};
  const result={title:tags['og:title']||tags['twitter:title']||title.trim(),description:tags['og:description']||tags['twitter:description']||tags.description,image:absolute(tags['og:image:secure_url']||tags['og:image']||tags['twitter:image']||''),canonical:base};
  if(!tags['og:image:secure_url']&&!tags['og:image']&&!tags['twitter:image'])delete result.image;
  const video=absolute(tags['og:video:secure_url']||tags['og:video:url']||tags['og:video']||'');
  if(video && (/^video\/(mp4|webm|quicktime)/.test(tags['og:video:type']||'')||embedSpec(video)?.kind==='video'))Object.assign(result,{kind:'video',media:video});
  return cleanPreview(result);
}
export async function previewLink(value) {
  const url=normalizeLinkURL(value),spec=embedSpec(url);
  try {
    if(spec?.provider==='YouTube'){
      const response=await fetchPublic(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
      const meta=JSON.parse(response.body);return cleanPreview({title:meta.title,image:spec.image,canonical:url});
    }
    if(spec?.provider==='Vimeo'){
      const response=await fetchPublic(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`);
      const meta=JSON.parse(response.body);return cleanPreview({title:meta.title,description:meta.description,image:meta.thumbnail_url,canonical:url});
    }
    const response=await fetchPublic(url);
    if(response.type.startsWith('image/')||response.type.startsWith('video/'))return cleanPreview({kind:response.type.startsWith('image/')?'image':'video',media:response.url,canonical:response.url});
    return parsePreview(response.body,response.url);
  } catch {
    return cleanPreview({image:spec?.image,canonical:url,unavailable:true});
  }
}
