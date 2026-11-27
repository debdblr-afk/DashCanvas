import {createHash,createHmac,timingSafeEqual,randomUUID} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';
import pg from 'pg';
import QRCode from 'qrcode';
import {drizzle} from 'drizzle-orm/node-postgres';
import {pgTable,text,integer,jsonb,bigint,primaryKey} from 'drizzle-orm/pg-core';
import {and,eq} from 'drizzle-orm';
import {put,get,del} from '@vercel/blob';
import {LIMIT,bytes,validId,validatePresentation,checkOnline} from './public/studio/model.mjs';
const copies=pgTable('canvas_studio_copies',{workspace:text('workspace_hash').notNull(),id:text('presentation_id').notNull(),version:integer('version').notNull(),document:jsonb('document').notNull(),files:jsonb('files').notNull(),backup:jsonb('backup'),size:bigint('stored_bytes',{mode:'number'}).notNull()},t=>[primaryKey({columns:[t.workspace,t.id]})]);
const CHUNK=3_000_000;
let db;
const connect=()=>db??=drizzle(new pg.Pool({connectionString:process.env.DATABASE_URL,max:4}));
const fail=(status,message,extra={})=>{throw Object.assign(new Error(message),{status,...extra});};
const limited='This file cannot be saved because of storage restrictions. Download it and keep it offline.';
const signed=(data)=>{const payload=Buffer.from(JSON.stringify(data)).toString('base64url');return `${payload}.${mac(payload).toString('base64url')}`;};
const mac=(text)=>createHmac('sha256',process.env.STUDIO_SIGNING_SECRET||process.env.DATABASE_URL).update('canvas-v1\0').update(text).digest();
function readSigned(token){
  if(typeof token!=='string'||token.length>50000||!/^[-\w]+\.[-\w]+$/.test(token))fail(400,'Invalid upload authorization.');
  const [payload,sig]=token.split('.'), h=Buffer.from(sig,'base64url'),expected=mac(payload);
  if(h.length!==expected.length||!timingSafeEqual(h,expected))fail(400,'Invalid upload authorization.');
  return JSON.parse(Buffer.from(payload,'base64url').toString());
}
function verify(token,kind){
  const data=readSigned(token);
  if(data.kind!==kind||data.expires<Date.now())fail(400,'Upload authorization expired. Save again.');
  return data;
}
function endpoint(req){return new URL(req.url,'http://localhost');}
function reply(res,status,data){res.setHeader('Content-Type','application/json; charset=utf-8');res.statusCode=status;res.end(JSON.stringify(data));}
function methods(req,expected){if(req.method!==expected)fail(405,'Method not allowed.');}
const isRecord=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const ids=(...values)=>{if(!values.every(validId))fail(400,'Invalid identifier.');};
const integerParam=(value)=>{if(!/^\d{1,10}$/.test(String(value)))fail(400,'Invalid numeric field.');return Number(value);};
async function readBody(req,max,asJson=false){
  const declared=Number(req.headers['content-length']||0);if(declared>max)fail(413,limited);
  if(req.body!==undefined){
    const b=Buffer.isBuffer(req.body)?req.body:typeof req.body==='string'?Buffer.from(req.body):Buffer.from(JSON.stringify(req.body));
    if(b.length>max)fail(413,limited);if(!asJson)return b;
    try{return JSON.parse(b.toString());}catch{fail(400,'Invalid JSON.');}
  }
  let total=0,parts=[];
  for await (const part of req){total+=part.length;if(total>max)fail(413,limited);parts.push(part);}
  const b=Buffer.concat(parts);if(!asJson)return b;
  try{return JSON.parse(b.toString());}catch{fail(400,'Invalid JSON.');}
}
function inspectDoc(doc){
  try{validatePresentation(doc);}catch(e){fail(400,e.message);}
  try{return checkOnline(doc);}catch{fail(413,limited);}
}
const keysUsed=m=>Object.values(m||{}).flatMap(f=>f.parts);
const versionCheck=(row,version)=>{if((row?.version||0)!==version)fail(409,'Online copy changed.',{version:row?.version||0});};
const measure=(doc,files)=>bytes(JSON.stringify(doc))+Object.values(files).reduce((a,f)=>a+f.meta.size,0);
const strip=(doc,excluded)=>({...doc,topics:doc.topics.map(t=>t.file&&excluded.has(t.file.id)?{...t,file:null}:t)});
const removePaths=async paths=>{if(paths.length)await del(paths);};
const notShared=()=>fail(404,'Shared presentation not found.');
async function sharedSnapshot(token){
  if(typeof token!=='string'||token.length>512)notShared();
  let data;
  try{data=readSigned(token);}catch{notShared();}
  if(data?.kind!=='share'||!validId(data.id)||!/^share:[a-f0-9]{64}$/.test(data.workspace))notShared();
  const [row]=await connect().select({document:copies.document}).from(copies).where(and(eq(copies.workspace,data.workspace),eq(copies.id,data.id))).limit(1);
  if(!row)notShared();
  return {...row,id:data.id};
}
function shareAddress(base,req){
  let url;
  try{if(typeof base!=='string'||base.length>512)throw new Error();url=new URL(base);}catch{fail(400,'Invalid share link address.');}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||!/(?:^|\/)(?:dashboard)?$/.test(url.pathname)||(req.headers.origin&&req.headers.origin!==url.origin))fail(400,'Invalid share link address.');
  return url;
}
async function shareQR(url,token){
  url.search='?view=1';url.hash=new URLSearchParams({shared:token});
  return QRCode.toDataURL(url.href,{errorCorrectionLevel:'M',width:400});
}
async function readSharedDeck(req,res){
  methods(req,'GET');
  const token=req.headers['x-canvas-share'],base=endpoint(req).searchParams.get('base');
  const {document}=await sharedSnapshot(token);
  const qr=base?await shareQR(shareAddress(base,req),token):null;
  return reply(res,200,{document,qr});
}
async function recordViewEvent(req,res){
  methods(req,'POST');
  if(req.headers['sec-fetch-site']==='cross-site')fail(403,'Invalid event origin.');
  const {event,frame}=await readBody(req,256,true)||{};
  if(!['opened','frame_reached','completed'].includes(event)||(event==='frame_reached'?!Number.isInteger(frame)||frame<1:frame!==undefined))fail(400,'Invalid view event.');
  const {document,id}=await sharedSnapshot(req.headers['x-canvas-share']);
  const total=document.order.length;
  if(event==='frame_reached'&&frame>total||event==='completed'&&!total)fail(400,'Invalid view event.');
  const snapshot=createHash('sha256').update(id).digest('hex').slice(0,24);
  console.info(JSON.stringify({source:'canvas-viewer',event,snapshot,...(event==='frame_reached'?{frame}:{})}));
  res.statusCode=204;res.end();
}
async function publishSharedDeck(req,res,workspace){
  methods(req,'POST');
  const {p,base}=await readBody(req,LIMIT.import,true)||{};
  try{validatePresentation(p);}catch(e){fail(400,e.message);}
  const url=shareAddress(base,req);
  const document={...p,starred:false,topics:p.topics.map(t=>({...t,notes:'',file:null}))};
  const json=JSON.stringify(document);
  // Keep link snapshots outside every private workspace, without changing the existing storage schema.
  const shared=`share:${workspace}`,id=mac(`share\0${workspace}\0${json}`).toString('base64url');
  const db=connect();
  const [existing]=await db.select({id:copies.id}).from(copies).where(and(eq(copies.workspace,shared),eq(copies.id,id))).limit(1);
  if(!existing){
    const owned=await db.select({id:copies.id}).from(copies).where(eq(copies.workspace,shared)).limit(LIMIT.presentations);
    if(owned.length>=LIMIT.presentations)fail(413,'This workspace has reached its 100 share-link limit.');
  }
  const qr=await shareQR(url,signed({kind:'share',workspace:shared,id}));
  if(!existing)await db.insert(copies).values({workspace:shared,id,version:1,document,files:{},backup:null,size:bytes(json)}).onConflictDoNothing();
  return reply(res,200,{url:url.href,qr});
}
export default async function online(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  try{
    const {searchParams:q}=endpoint(req),op=q.get('op'), id=q.get('id'),file=q.get('file');
    if(!process.env.DATABASE_URL)fail(503,'Online saving is not configured on this host. Your local work is unchanged.');
    if(op==='share-load'){await readSharedDeck(req,res);return;}
    if(op==='view-event'){await recordViewEvent(req,res);return;}
    if(process.env.STUDIO_HOST_SECRET&&req.headers['x-canvas-host']!==process.env.STUDIO_HOST_SECRET)fail(403,'Your host has not authorized online access.');
    const key=req.headers['x-canvas-key'];if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))fail(403,'An online workspace access key is required.');
    const workspace=createHash('sha256').update(key).digest('hex');
    if(op==='share-create'){await publishSharedDeck(req,res,workspace);return;}
    const db=connect();
    const scope=pid=>and(eq(copies.workspace,workspace),eq(copies.id,pid));
    const lookup=async pid=>(await db.select().from(copies).where(scope(pid)).limit(1))[0];
    if(op==='list'){
      methods(req,'GET'); const result=await db.select({id:copies.id,document:copies.document,size:copies.size,backup:copies.backup}).from(copies).where(eq(copies.workspace,workspace)).limit(100);
      return reply(res,200,{total:result.reduce((a,r)=>a+r.size+(r.backup?bytes(JSON.stringify(r.backup)):0),0),items:result.map(r=>({id:r.id,title:r.document.title,bytes:r.size}))});
    }
    if(op==='prepare'){
      methods(req,'POST');const {p,version}=await readBody(req,LIMIT.onlineDocument,true)||{};const attachments=inspectDoc(p),row=await lookup(p.id);versionCheck(row,integerParam(version));
      const existing=[],allow={};for(const [id,meta] of attachments){const saved=row?.files[id]?.meta;if(saved&&saved.size===meta.size&&saved.name===meta.name&&saved.type===meta.type)existing.push(id);else allow[id]=meta.size;}
      if(Object.keys(allow).length&&!process.env.BLOB_READ_WRITE_TOKEN)fail(503,'Private file storage is unavailable on this host. Your local file has not changed.');
      return reply(res,200,{files:existing,plan:signed({kind:'plan',workspace,id:p.id,version,allow,nonce:randomUUID(),expires:Date.now()+30*60*1000})});
    }
    if(op==='chunk-write'){
      methods(req,'POST');ids(id,file);if(!process.env.BLOB_READ_WRITE_TOKEN)fail(503,'Private file storage is unavailable.');
      const plan=verify(req.headers['x-canvas-upload'],'plan');if(plan.workspace!==workspace||plan.id!==id||!Object.hasOwn(plan.allow,file))fail(403,'This upload is not authorized.');
      const total=plan.allow[file],index=integerParam(q.get('index'));if(total>LIMIT.online||index>=Math.ceil(total/CHUNK))fail(413,limited);
      const expected=Math.min(CHUNK,total-index*CHUNK),b=await readBody(req,expected);if(b.length!==expected)fail(400,'Incorrect attachment chunk size.');
      const path=`canvas/${workspace}/${id}/${plan.nonce}/${file}/${index}`;
      await put(path,b,{access:'private',contentType:'application/octet-stream',allowOverwrite:true,addRandomSuffix:false});
      return reply(res,200,{receipt:signed({kind:'part',workspace,id,file,index,total,size:b.length,path,version:plan.version,expires:plan.expires})});
    }
    if(op==='save'){
      methods(req,'POST');const body=await readBody(req,LIMIT.onlineDocument+220000,true);const {p,version,receipts}=body||{};const attachments=inspectDoc(p),prev=await lookup(p.id);versionCheck(prev,integerParam(version));
      if(!isRecord(receipts)||Object.keys(receipts).some(id=>!attachments.has(id)))fail(400,'Invalid attachment manifest.');
      if(!prev){const owned=await db.select({id:copies.id}).from(copies).where(eq(copies.workspace,workspace)).limit(LIMIT.presentations);if(owned.length>=LIMIT.presentations)fail(413,'Online workspaces can store up to 100 presentations.');}
      const files={};
      for(const [id,meta] of attachments){
        const current=prev?.files[id];if(!Object.hasOwn(receipts,id)&&current?.meta.size===meta.size&&current.meta.name===meta.name&&current.meta.type===meta.type){files[id]=current;continue;}
        const parts=receipts[id];if(!Array.isArray(parts)||parts.length!==Math.ceil(meta.size/CHUNK))fail(400,'Attachment data is missing.');
        files[id]={meta,parts:parts.map((token,index)=>{const entry=verify(token,'part');if(entry.workspace!==workspace||entry.id!==p.id||entry.file!==id||entry.index!==index||entry.version!==version||entry.total!==meta.size||entry.size!==Math.min(CHUNK,meta.size-index*CHUNK))fail(400,'Attachment data does not match the presentation.');return entry.path;})};
      }
      const excluded=new Set(Object.keys(prev?.files||{}).filter(id=>!Object.hasOwn(files,id)));
      const next={workspace,id:p.id,version:version+1,document:p,files,backup:prev?strip(prev.document,excluded):null,size:measure(p,files)};
      const result=prev?await db.update(copies).set(next).where(and(scope(p.id),eq(copies.version,version))).returning({version:copies.version}):await db.insert(copies).values(next).onConflictDoNothing().returning({version:copies.version});
      if(!result.length)fail(409,'Online copy changed.',{version:(await lookup(p.id))?.version||0});
      const keep=new Set(keysUsed(files));await removePaths(keysUsed(prev?.files).filter(path=>!keep.has(path))).catch(()=>console.error('Attachment cleanup needs retry'));
      return reply(res,200,result[0]);
    }
    if(op==='remove-file'){
      methods(req,'POST');const data=await readBody(req,2048,true);ids(data.id,data.file,data.topic);const prev=await lookup(data.id);versionCheck(prev,integerParam(data.version));
      const current=prev?.document.topics.find(t=>t.id===data.topic)?.file;
      if(current?.id!==data.file)return reply(res,200,{version:prev?.version||0});
      const document={...prev.document,topics:prev.document.topics.map(t=>t.id===data.topic?{...t,file:null}:t)};
      const files={...prev.files},old=files[data.file],last=!document.topics.some(t=>t.file?.id===data.file);
      if(last)delete files[data.file];
      const backup=prev.backup?{...prev.backup,topics:prev.backup.topics.map(t=>(last?t.file?.id===data.file:t.id===data.topic&&t.file?.id===data.file)?{...t,file:null}:t)}:null;
      const result=await db.update(copies).set({document,files,backup,version:prev.version+1,size:measure(document,files)}).where(and(scope(data.id),eq(copies.version,prev.version))).returning({version:copies.version});
      if(!result.length)fail(409,'Online copy changed.',{version:(await lookup(data.id))?.version||0});
      if(last&&old)await removePaths(old.parts).catch(()=>console.error('Attachment cleanup needs retry'));
      return reply(res,200,result[0]);
    }
    if(op==='load'||op==='chunk-read'){
      methods(req,'GET');ids(id);const r=await lookup(id);if(!r)fail(404,'Online copy not found.');
      if(op==='load')return reply(res,200,{document:r.document,version:r.version});
      ids(file);versionCheck(r,integerParam(q.get('version')));const index=integerParam(q.get('index')),path=r.files[file]?.parts[index];if(!path)fail(404,'Attachment not found.');
      const data=await get(path,{access:'private'});if(!data?.stream)fail(404,'Attachment not found.');
      res.setHeader('Content-Type','application/octet-stream');res.statusCode=200;await pipeline(Readable.fromWeb(data.stream),res);return;
    }
    fail(404,'Online action not found.');
  }catch(e){
    if(res.headersSent){res.destroy();return;}
    if(!e.status)console.error('Canvas online operation failed:',e.code||e.name);
    reply(res,e.status||503,{error:e.status?e.message:'Online saving is unavailable. Your local work is unchanged.',...(e.version!==undefined?{version:e.version}:{})});
  }
}
