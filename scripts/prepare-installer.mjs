import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import yazl from 'yazl';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
const root=process.cwd(),build=path.join(root,'build');
await fs.mkdir(path.join(build,'runtime'),{recursive:true});
await fs.copyFile(process.execPath,path.join(build,'runtime','node.exe'));
const license=await fetch(`https://raw.githubusercontent.com/nodejs/node/${process.version}/LICENSE`,{signal:AbortSignal.timeout(20000)});
if(!license.ok)throw Error('Could not obtain the matching Node.js license notices.');
await fs.writeFile(path.join(build,'runtime','LICENSE-node.txt'),await license.text());
const svg=await fs.readFile(path.join(root,'public','icon.svg'),'utf8');
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage({viewport:{width:256,height:256},deviceScaleFactor:1});
 await page.setContent('<style>html,body{margin:0;background:transparent}svg{width:256px;height:256px;display:block}</style>'+svg);
 const png=await page.screenshot({omitBackground:true});await fs.writeFile(path.join(build,'icon.png'),png);
 const header=Buffer.alloc(22);header.writeUInt16LE(1,2);header.writeUInt16LE(1,4);header.writeUInt16LE(1,10);header.writeUInt16LE(32,12);header.writeUInt32LE(png.length,14);header.writeUInt32LE(22,18);
 await fs.writeFile(path.join(build,'icon.ico'),Buffer.concat([header,png]));
}finally{await browser.close();}
await fs.mkdir(path.join(root,'release'),{recursive:true});
const clipper=new yazl.ZipFile();
const packageInfo=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
const clipped=pipeline(clipper.outputStream,createWriteStream(path.join(root,'release',`Openboard-Clipper-${packageInfo.version}.zip`)));
for(const name of ['manifest.json','popup.html','popup.js','popup.css','worker.js','README.txt'])clipper.addFile(path.join(root,'clipper',name),name);
clipper.end();await clipped;
console.log('Prepared icon, bundled Node runtime and clipper ZIP. No board data or credentials are included.');
