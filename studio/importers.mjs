import {LIMIT,addTopic,createPresentation} from './model.mjs';
import {readZip} from './zip.mjs';

const dec=new TextDecoder();
const unxml=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&#x([0-9a-fA-F]+);/g,(_,n)=>String.fromCodePoint(parseInt(n,16)));
const cleanTitle=(s,fallback='Slide')=>(s||'').replace(/\s+/g,' ').trim().slice(0,LIMIT.title)||fallback;
const cleanDetails=(s)=>(s||'').replace(/\r\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim().slice(0,LIMIT.details);
const cleanNotes=(s)=>(s||'').replace(/\r\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim().slice(0,LIMIT.notes);

function extractXmlTextBlocks(xml,tag='a:p'){
  const blocks=[];
  const re=new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`,'g');
  let m;
  while((m=re.exec(xml))){
    const runs=[];
    const tr=/<(?:a:t|w:t|w:delText)\b[^>]*>([\s\S]*?)<\/(?:a:t|w:t|w:delText)>/g;
    let rm;
    while((rm=tr.exec(m[1])))runs.push(unxml(rm[1]));
    const text=runs.join('').trim();
    if(text)blocks.push(text);
  }
  return blocks;
}

function parseRels(xml){
  const map=new Map();
  if(!xml)return map;
  const re=/<Relationship\b[^>]*>/g;
  let m;
  while((m=re.exec(xml))){
    const id=m[0].match(/Id="([^"]+)"/)?.[1];
    const target=m[0].match(/Target="([^"]+)"/)?.[1];
    const type=m[0].match(/Type="([^"]+)"/)?.[1]||'';
    if(id&&target)map.set(id,{target,type});
  }
  return map;
}

function resolveRelPath(baseDir,target){
  if(target.startsWith('/'))return target.slice(1);
  const parts=baseDir.split('/').filter(Boolean);
  for(const seg of target.split('/')){
    if(seg==='..')parts.pop();
    else if(seg&&seg!=='.')parts.push(seg);
  }
  return parts.join('/');
}

function toDataUrl(bytes,ext){
  const mime={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml'}[ext];
  if(!mime||bytes.length>1_200_000)return null;
  let bin='';
  for(let i=0;i<bytes.length;i++)bin+=String.fromCharCode(bytes[i]);
  return `data:${mime};base64,${btoa(bin)}`;
}

export async function importPPTX(buffer,name='Imported presentation'){
  const zip=await readZip(buffer);
  const presXml=zip.has('ppt/presentation.xml')?dec.decode(zip.get('ppt/presentation.xml')):'';
  const presRels=parseRels(zip.has('ppt/_rels/presentation.xml.rels')?dec.decode(zip.get('ppt/_rels/presentation.xml.rels')):'');
  let slidePaths=[];
  const sldIds=[...presXml.matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"/g)].map(m=>m[1]);
  for(const rid of sldIds){
    const rel=presRels.get(rid);
    if(rel)slidePaths.push(resolveRelPath('ppt',rel.target));
  }
  if(!slidePaths.length){
    slidePaths=[...zip.keys()].filter(k=>/^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a,b)=>parseInt(a.match(/\d+/)[0],10)-parseInt(b.match(/\d+/)[0],10));
  }
  if(!slidePaths.length)throw new Error('No slides found in this PowerPoint (.pptx) file.');
  const baseName=name.replace(/\.pptx$/i,'').slice(0,LIMIT.title)||'Imported PowerPoint';
  const doc=createPresentation(baseName,'Forest',`Imported from ${name} (${slidePaths.length} slides)`);
  const limited=slidePaths.slice(0,LIMIT.topics);
  for(let i=0;i<limited.length;i++){
    const sp=limited[i];
    const xml=dec.decode(zip.get(sp)||new Uint8Array());
    const paras=extractXmlTextBlocks(xml,'a:p');
    const title=cleanTitle(paras[0],`Slide ${i+1}`);
    const details=cleanDetails(paras.slice(1).join('\n'));
    const relsPath=sp.replace('ppt/slides/','ppt/slides/_rels/')+'.rels';
    const rels=parseRels(zip.has(relsPath)?dec.decode(zip.get(relsPath)):'');
    let notes='';
    let visual=null;
    for(const {target,type} of rels.values()){
      const resolved=resolveRelPath('ppt/slides',target);
      if(type.includes('notesSlide')&&zip.has(resolved)){
        notes=cleanNotes(extractXmlTextBlocks(dec.decode(zip.get(resolved)),'a:p').join('\n'));
      }else if(!visual&&type.includes('/image')&&zip.has(resolved)){
        const ext=resolved.split('.').pop().toLowerCase();
        const dataUrl=toDataUrl(zip.get(resolved),ext);
        if(dataUrl)visual={kind:'image',name:resolved.split('/').pop(),dataUrl,alt:title};
      }
    }
    const topic=addTopic(doc,null,title,details,notes);
    if(visual)topic.visual=visual;
  }
  return {doc,summary:`Imported ${limited.length} of ${slidePaths.length} slides from ${name}.`};
}

export async function importDOCX(buffer,name='Imported document'){
  const zip=await readZip(buffer);
  const raw=zip.get('word/document.xml');
  if(!raw)throw new Error('No document body found in this Word (.docx) file.');
  const xml=dec.decode(raw);
  const paras=[];
  const pRe=/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let m;
  while((m=pRe.exec(xml))){
    const style=m[1].match(/<w:pStyle\b[^>]*w:val="([^"]+)"/)?.[1]||'';
    const runs=[...m[1].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map(r=>unxml(r[1])).join('').trim();
    if(runs)paras.push({text:runs,heading:/^(Title|Heading[123]|Subtitle)$/i.test(style)});
  }
  if(!paras.length)throw new Error('This Word document has no readable text.');
  const sections=[];
  for(const p of paras){
    if(p.heading||!sections.length)sections.push({title:p.text,lines:[]});
    else sections[sections.length-1].lines.push(p.text);
  }
  const baseName=name.replace(/\.docx$/i,'').slice(0,LIMIT.title)||'Imported Word Document';
  const doc=createPresentation(baseName,'Ocean',`Imported from ${name}`);
  const limited=sections.slice(0,LIMIT.topics);
  for(let i=0;i<limited.length;i++){
    const sec=limited[i];
    const body=sec.lines.join('\n');
    const details=cleanDetails(body);
    const notes=body.length>LIMIT.details?cleanNotes(body):'';
    addTopic(doc,null,cleanTitle(sec.title,`Section ${i+1}`),details,notes);
  }
  return {doc,summary:`Imported ${limited.length} sections from ${name}.`};
}

async function inflateZlib(bytes){
  if(typeof DecompressionStream==='undefined')return null;
  for(const fmt of ['deflate','deflate-raw']){
    try{
      const ds=new DecompressionStream(fmt);
      const w=ds.writable.getWriter();w.write(bytes);w.close();
      const r=ds.readable.getReader(),chunks=[];
      while(true){const {done,value}=await r.read();if(done)break;chunks.push(value);}
      const total=chunks.reduce((n,c)=>n+c.length,0),out=new Uint8Array(total);
      let off=0;for(const c of chunks){out.set(c,off);off+=c.length;}
      return out;
    }catch{}
  }
  return null;
}

function parsePdfText(streamText){
  const lines=[];
  const btRe=/BT([\s\S]*?)ET/g;
  let m;
  while((m=btRe.exec(streamText))){
    const block=m[1];
    const parts=[];
    const lit=/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
    let lm;
    while((lm=lit.exec(block)))parts.push(lm[1].replace(/\\([()\\])/g,'$1').replace(/\\n/g,'\n'));
    const arr=/\[([\s\S]*?)\]\s*TJ/g;
    let am;
    while((am=arr.exec(block))){
      const inner=[...am[1].matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)].map(x=>x[1].replace(/\\([()\\])/g,'$1'));
      if(inner.length)parts.push(inner.join(''));
    }
    const text=parts.join(' ').replace(/\s+/g,' ').trim();
    if(text)lines.push(text);
  }
  return lines;
}

export async function importPDF(buffer,name='Imported PDF'){
  const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
  const latin=new TextDecoder('latin1').decode(bytes);
  if(!latin.startsWith('%PDF'))throw new Error('This file is not a valid PDF.');
  const streams=[];
  const sRe=/stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while((m=sRe.exec(latin))){
    const start=m.index+m[0].indexOf(m[1]);
    const slice=bytes.subarray(start,start+m[1].length);
    const header=latin.slice(Math.max(0,m.index-220),m.index);
    let text='';
    if(/\/FlateDecode/.test(header)){
      const inf=await inflateZlib(slice);
      if(inf)text=new TextDecoder('latin1').decode(inf);
    }else text=m[1];
    const extracted=parsePdfText(text);
    if(extracted.length)streams.push(extracted);
  }
  const baseName=name.replace(/\.pdf$/i,'').slice(0,LIMIT.title)||'Imported PDF';
  const doc=createPresentation(baseName,'Apricot',`Imported from ${name}`);
  if(streams.length){
    const limited=streams.slice(0,LIMIT.topics);
    for(let i=0;i<limited.length;i++){
      const lines=limited[i];
      addTopic(doc,null,cleanTitle(lines[0],`Page ${i+1}`),cleanDetails(lines.slice(1).join('\n')),lines.length>4?cleanNotes(lines.join('\n')):'');
    }
    return {doc,summary:`Extracted ${limited.length} editable page frames from ${name}.`};
  }
  addTopic(doc,null,baseName,'PDF pages are preserved as an attached document. Open Presentation Files to view or download the original PDF.','');
  return {doc,summary:`Created a preserved frame for ${name} (scanned/vector PDF without embedded text streams).`,attachOriginal:true};
}

export async function importDocumentFile(file){
  const ext=file.name.split('.').pop().toLowerCase();
  const buf=await file.arrayBuffer();
  if(ext==='pptx')return importPPTX(buf,file.name);
  if(ext==='docx')return importDOCX(buf,file.name);
  if(ext==='pdf')return importPDF(buf,file.name);
  throw new Error('Choose a .pptx, .docx, .pdf, or .canvas.json file.');
}
