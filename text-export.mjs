import yazl from 'yazl';
import {plainText} from './board-model.mjs';
const xml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function boardText(board,markdown=false) {
  const lines=[(markdown?'# ':'')+board.title,''];
  for(const i of [...board.items].sort((a,b)=>a.y-b.y||a.x-b.x)) {
    if(i.type==='text')lines.push(plainText(i.html));
    else if(i.type==='tasks') {lines.push((markdown?'## ':'')+i.title);for(const t of i.tasks||[])lines.push('  '.repeat(t.depth||0)+`- [${t.done?'x':' '}] ${t.text}${t.due?' (due '+t.due+')':''}`);}
    else if(i.type==='link')lines.push(markdown?`[${i.title}](${i.url})`:i.title+'\n'+i.url);
    else if(i.type==='column'||i.type==='board')lines.push((markdown?'## ':'')+i.title+(i.type==='board'?' (nested board)':''));
    else lines.push(`[${i.type}] ${i.caption||i.asset}`);
    if(i.caption&&!['image','video','audio'].includes(i.type))lines.push(i.caption);
    if(i.labels?.length)lines.push('Labels: '+i.labels.map(l=>l.name).join(', '));lines.push('');
  }
  for(const c of board.connections||[])if(c.label)lines.push('Connection: '+c.label);
  return lines.join('\n');
}
export function sendTextExport(req,res,board){
  const format=req.query.format, name=board.title.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,60)||'board';
  if(!['txt','md','docx'].includes(format))return res.status(400).json({error:'Choose plain text, Markdown or Word.'});
  res.set('Content-Disposition',`attachment; filename="${name}.${format}"`);
  if(format!=='docx')return res.type('text/plain').send(boardText(board,format==='md'));
  res.type('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const zip=new yazl.ZipFile();zip.on('error',e=>res.destroy(e));res.on('close',()=>zip.outputStream.destroy());zip.outputStream.pipe(res);
  zip.addBuffer(Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),'[Content_Types].xml');
  zip.addBuffer(Buffer.from('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),'_rels/.rels');
  zip.addBuffer(Buffer.from('<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+boardText(board).split('\n').map(l=>`<w:p><w:r><w:t xml:space="preserve">${xml(l)}</w:t></w:r></w:p>`).join('')+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>'),'word/document.xml');zip.end();
}
