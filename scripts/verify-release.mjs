import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {getPath7za} from 'app-builder-lib/out/toolsets/7zip.js';
const root=process.cwd(),release=path.join(root,'release'),app=path.join(release,'win-unpacked','resources','app');
const version=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8')).version;
const sha=async file=>crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');
async function files(folder){const out=[];for(const e of await fs.readdir(folder,{withFileTypes:true})){const p=path.join(folder,e.name);if(e.isDirectory())out.push(...await files(p));else out.push(p);}return out;}
const shipped=await files(app),sourceFiles=shipped.filter(f=>!path.relative(app,f).startsWith('node_modules'+path.sep));
const matches=[];
for(const file of sourceFiles){const rel=path.relative(app,file);if(rel==='package.json')continue;const equal=await sha(file)===await sha(path.join(root,rel));assert.ok(equal,'Source mismatch: '+rel);matches.push(rel);}
const packaged=JSON.parse(await fs.readFile(path.join(app,'package.json'),'utf8'));assert.equal(packaged.version,version);
const unexpected=shipped.map(f=>path.relative(app,f)).filter(f=>/(^|[\\/])(data|\.cache|tests|credentials|playwright|electron-builder)([\\/]|$)/.test(f)||/\.dpapi$|openboard\.sqlite|\.log$/i.test(f));assert.deepEqual(unexpected,[]);
const nodeMatches=await sha(process.execPath)===await sha(path.join(release,'win-unpacked','resources','runtime','node.exe'));assert.ok(nodeMatches);
const seven=await getPath7za(),archives=[];
for(const name of [`Openboard-Setup-${version}.exe`,`Openboard-Clipper-${version}.zip`]){
 let result;try{result=await promisify(execFile)(seven,['t',path.join(release,name)],{windowsHide:true,maxBuffer:2e6});}catch(e){if(e.code!==1||!e.stdout?.includes('Everything is Ok')||!e.stdout.includes('There are data after the end of archive'))throw e;result=e;}
 assert.ok(result.stdout.includes('Everything is Ok'));await fs.writeFile(path.join(release,name+'.integrity.txt'),result.stdout);
 archives.push({name,bytes:(await fs.stat(path.join(release,name))).size,sha256:await sha(path.join(release,name)),crc:'passed',expectedTrailerWarning:result.stdout.includes('There are data after the end of archive')});
}
const report={version,checkedAt:new Date().toISOString(),sourceMatches:true,matchedFiles:matches,nodeMatches,excludedDataCredentialsAndBuildTools:true,archives,installerWizardInstalledDuringTests:false};
await fs.writeFile(path.join(release,`payload-verification-${version}.json`),JSON.stringify(report,null,2));
const sums=path.join(release,'SHA256SUMS.txt'),existing=await fs.readFile(sums,'utf8').catch(()=>''),lines=existing.split(/\r?\n/).filter(line=>line&&!archives.some(a=>line.endsWith('  '+a.name)));lines.push(...archives.map(a=>a.sha256+'  '+a.name));await fs.writeFile(sums,lines.join('\n')+'\n');
console.log(JSON.stringify({sourceFiles:matches.length,nodeMatches,excluded:true,archives},null,2));
