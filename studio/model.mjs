export const APP_NAME = 'Canvas Studio';
export const MB = 1_000_000;
export const LIMIT = Object.freeze({ presentations:100, topics:60, children:2, title:100, subtitle:300, details:500, notes:2000, position:5000, library:4*MB, import:2*MB, file:100*MB, online:30*MB, onlineDocument:4*MB, history:60 });
export const THEMES = Object.freeze({ Forest:['#eff3e9','#183e32','#245c48','#d8eea3'], Apricot:['#fff0e6','#643e31','#a84d2f','#ffcba7'], Ocean:['#eaf1f4','#243f51','#365c76','#bfdde7'], Lavender:['#f0edf8','#49375f','#725292','#d8c9ee'], 'Dark circles':['#101f35','#f5f9ff','#9ce0e0','#234c63'] });
export const MOTION_STYLES = Object.freeze({ glide:'cubic-bezier(.24,.8,.27,1)', zoom:'cubic-bezier(.16,1,.3,1)', gentle:'cubic-bezier(.4,0,.2,1)', linear:'linear', instant:'steps(1)' });
export const FONT_PAIRINGS = Object.freeze({
  'Editorial Serif': { heading:"Georgia, 'Times New Roman', serif", body:'Inter, Arial, sans-serif' },
  'Modern Sans': { heading:"system-ui, -apple-system, 'Segoe UI', sans-serif", body:"system-ui, -apple-system, 'Segoe UI', sans-serif" },
  'Technical Mono': { heading:"ui-monospace, 'SFMono-Regular', Menlo, monospace", body:'Inter, Arial, sans-serif' },
  'Classic Humanist': { heading:"'Palatino Linotype', 'Book Antiqua', Palatino, serif", body:"'Trebuchet MS', sans-serif" }
});
export const MEDIA = Object.freeze({ jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp', gif:'image/gif', mp3:'audio/mpeg', wav:'audio/wav', ogg:'audio/ogg', mp4:'video/mp4', webm:'video/webm', pdf:'application/pdf' });
export const bytes = (text) => new TextEncoder().encode(text).length;
export const uid = () => crypto.randomUUID();
export const clamp = (n,min,max) => Math.max(min,Math.min(n,max));
export const sizeLabel = (size) => size >= MB ? `${+(size/MB).toFixed(1)} MB` : size >= 1000 ? `${+(size/1000).toFixed(1)} KB` : `${size} B`;
export const fileType = (name) => Object.hasOwn(MEDIA,name.split('.').pop().toLowerCase()) ? MEDIA[name.split('.').pop().toLowerCase()] : undefined;
export const validId = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(s) && !Object.hasOwn(Object.prototype,s);
const object = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const exact = (o, fields) => object(o) && Object.keys(o).every(k=>fields.includes(k));
const txt = (s,n) => typeof s==='string' && s.length<=n;
const titleOK = (s) => txt(s,LIMIT.title) && Boolean(s.trim());
const dateOK = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString()===s;
const check = (yes,reason) => { if(!yes) throw new Error(reason); };
export function validateFile(f){
  check(exact(f,['id','name','type','size']) && validId(f.id) && txt(f.name,255) && f.name.trim() && !/[\x00-\x1f\x7f]/.test(f.name) && !!fileType(f.name) && fileType(f.name)===f.type && Number.isInteger(f.size) && f.size>0 && f.size<=LIMIT.file,'Invalid attachment or file size.');
  return f;
}
export function validatePresentation(p){
  check(exact(p,['id','title','subtitle','theme','starred','created','updated','topics','order','brand','motion','access','comments','activities','analytics']) && validId(p.id) && titleOK(p.title) && txt(p.subtitle,LIMIT.subtitle) && Object.hasOwn(THEMES,p.theme) && typeof p.starred==='boolean' && dateOK(p.created) && dateOK(p.updated) && p.updated>=p.created,'Invalid presentation information.');
  if(p.brand!==undefined && p.brand!==null){
    check(object(p.brand),'Invalid brand kit.');
    if(p.brand.palette!==undefined) check(Array.isArray(p.brand.palette)&&p.brand.palette.length===4&&p.brand.palette.every(c=>typeof c==='string'&&/^#[0-9a-fA-F]{6}$/.test(c)),'Invalid brand palette.');
  }
  if(p.motion!==undefined && p.motion!==null){
    check(object(p.motion),'Invalid motion settings.');
  }
  if(p.access!==undefined && p.access!==null){
    check(object(p.access)&&(!p.access.mode||['private','view','edit'].includes(p.access.mode)),'Invalid access settings.');
  }
  if(p.comments!==undefined) check(Array.isArray(p.comments),'Invalid comments.');
  if(p.activities!==undefined) check(Array.isArray(p.activities),'Invalid activities.');
  if(p.analytics!==undefined && p.analytics!==null) check(object(p.analytics),'Invalid analytics.');
  check(Array.isArray(p.topics) && p.topics.length<=LIMIT.topics && Array.isArray(p.order) && p.order.length===p.topics.length,'Invalid topic or order count.');
  const index=new Map(), children=new Map(), fileIds=new Map();
  for (const t of p.topics){
    check(exact(t,['id','title','details','notes','x','y','width','height','parentId','colour','file','aiGenerated','visual','transition']) && (!Object.hasOwn(t,'aiGenerated')||t.aiGenerated===true) && validId(t.id) && !index.has(t.id) && titleOK(t.title) && txt(t.details,LIMIT.details) && txt(t.notes,LIMIT.notes) && [t.x,t.y].every(v=>Number.isInteger(v)&&v>=0&&v<=LIMIT.position) && (t.parentId===null || validId(t.parentId)) && t.width===(t.parentId===null?400:145) && t.height===(t.parentId===null?280:95) && (t.colour===null || (typeof t.colour==='string' && /^#[0-9a-fA-F]{6}$/.test(t.colour))),'Invalid topic field.');
    if(t.visual!==undefined && t.visual!==null) check(object(t.visual),'Invalid visual element.');
    if(t.transition!==undefined && t.transition!==null) check(object(t.transition),'Invalid topic transition.');
    if(t.file!==undefined && t.file!==null){
      const f=validateFile(t.file),prev=fileIds.get(f.id);
      check(!prev||prev.name===f.name&&prev.type===f.type&&prev.size===f.size,'Attachment metadata must match for the same file ID.');fileIds.set(f.id,f);
    }
    index.set(t.id,t);
  }
  for (const t of p.topics) if(t.parentId!==null){
    const parent=index.get(t.parentId);
    check(parent?.parentId===null && parent.id!==t.id,'Subtopics must belong to a main topic.');
    const count=(children.get(parent.id)||0)+1; children.set(parent.id,count);
    check(count<=LIMIT.children,'A topic can have up to two subtopics.');
  }
  check(new Set(p.order).size===p.order.length && p.order.every(id=>index.has(id)),'Order must contain each topic exactly once.');
  return p;
}
export function validateLibrary(data){
  check(exact(data,['version','revision','items']) && data.version===1 && validId(data.revision) && Array.isArray(data.items) && data.items.length<=LIMIT.presentations,'Invalid or unsupported library.');
  data.items.forEach(validatePresentation);
  check(new Set(data.items.map(p=>p.id)).size===data.items.length,'Duplicate presentation IDs.');
  return data;
}
export function encodePresentation(p){ return JSON.stringify({format:'canvas-presentation',version:1,presentation:validatePresentation(p)},null,2); }
export function decodePresentation(text){
  check(typeof text==='string' && bytes(text)<=LIMIT.import,'Presentation files must be 2 MB or smaller.');
  let data; try { data=JSON.parse(text); } catch { throw new Error('This file is not readable JSON.'); }
  check(exact(data,['format','version','presentation']) && data.format==='canvas-presentation' && data.version===1,'Unsupported presentation file format.');
  return validatePresentation(data.presentation);
}
export function createPresentation(title='Untitled presentation',theme='Forest',subtitle=''){
  const date=new Date().toISOString();
  return {id:uid(),title,subtitle,theme,starred:false,created:date,updated:date,topics:[],order:[]};
}
export function addTopic(p,parentId=null,title=parentId?'New subtopic':'New topic',details='',notes=''){
  check(p.topics.length<LIMIT.topics,'A presentation can have up to 60 topics.');
  const parent=parentId===null?null:p.topics.find(t=>t.id===parentId);
  check(parentId===null || parent?.parentId===null,'Select a main topic to add a subtopic.');
  const siblings=p.topics.filter(t=>t.parentId===parentId);
  check(!parent || siblings.length<LIMIT.children,'A topic can have up to two subtopics.');
  let i=0;
  const gridX=i=>95+(i%3)*480,gridY=i=>275+Math.floor(i/3)*248;
  if(!parent) while (siblings.some(t=>t.x===gridX(i) && t.y===gridY(i))) i++;
  const t={id:uid(),title,details,notes,x:parent?clamp(parent.x+(siblings.some(c=>c.x>=parent.x+180)?34:siblings.length?204:34),0,5000):gridX(i),y:parent?clamp(parent.y+158,0,5000):gridY(i),width:parent?145:400,height:parent?95:280,parentId,colour:null,file:null};
  p.topics.push(t); p.order.push(t.id); return t;
}
export function clonePresentation(p,{ title=p.title, files=true }={}){
  const copy=structuredClone(p), ids=new Map(copy.topics.map(t=>[t.id,uid()]));
  copy.id=uid(); copy.title=title.slice(0,LIMIT.title); copy.starred=false;
  copy.created=copy.updated=new Date().toISOString();
  copy.topics=copy.topics.map(t=>({...t,id:ids.get(t.id),parentId:t.parentId===null?null:ids.get(t.parentId),file:files?t.file:null}));
  copy.order=copy.order.map(id=>ids.get(id));
  if(Array.isArray(copy.comments))copy.comments=copy.comments.map(c=>({...c,id:uid(),topicId:c.topicId?ids.get(c.topicId)||null:null}));
  if(Array.isArray(copy.activities))copy.activities=copy.activities.map(a=>({...a,id:uid(),topicId:a.topicId?ids.get(a.topicId)||null:null,responses:[]}));
  return copy;
}
export function moveTopic(p,id,x,y){
  const node=p.topics.find(t=>t.id===id); if(!node) return;
  const group=[node,...p.topics.filter(t=>t.parentId===id)];
  const parent=p.topics.find(t=>t.id===node.parentId);
  const minX=parent?Math.min(5000,parent.x+8)-node.x:-Math.min(...group.map(t=>t.x));
  const minY=parent?Math.min(5000,parent.y+140)-node.y:-Math.min(...group.map(t=>t.y));
  const maxX=parent?Math.min(5000,parent.x+parent.width-node.width-8)-node.x:5000-Math.max(...group.map(t=>t.x));
  const maxY=parent?Math.min(5000,parent.y+parent.height-node.height-8)-node.y:5000-Math.max(...group.map(t=>t.y));
  const dx=clamp(Math.round(x)-node.x,minX,maxX),dy=clamp(Math.round(y)-node.y,minY,maxY);
  for(const t of group){t.x+=dx;t.y+=dy;}
}
export function duplicateTopic(p,id){
  const original=p.topics.find(t=>t.id===id); if(!original)return;
  const children=p.topics.filter(t=>t.parentId===id);
  check(p.topics.length+children.length+1<=LIMIT.topics,'A presentation can have up to 60 topics.');
  const copy=addTopic(p,original.parentId,`${original.title.slice(0,93)} (copy)`,original.details,original.notes);
  copy.colour=original.colour; copy.file=original.file;if(original.aiGenerated)copy.aiGenerated=true;if(original.visual)copy.visual=structuredClone(original.visual);if(original.transition)copy.transition=structuredClone(original.transition);
  for(const t of children){const child=addTopic(p,copy.id,t.title,t.details,t.notes);child.colour=t.colour;child.file=t.file;if(t.aiGenerated)child.aiGenerated=true;if(t.visual)child.visual=structuredClone(t.visual);if(t.transition)child.transition=structuredClone(t.transition);}
  return copy;
}
export function deleteTopic(p,id){
  const gone=new Set([id,...p.topics.filter(t=>t.parentId===id).map(t=>t.id)]);
  p.topics=p.topics.filter(t=>!gone.has(t.id));p.order=p.order.filter(x=>!gone.has(x));
}
export function checkOnline(p){
  check(bytes(JSON.stringify(p))<=LIMIT.onlineDocument,'Presentation data exceeds the 4 MB online limit.');
  const attachments=new Map(p.topics.filter(t=>t.file).map(t=>[t.file.id,t.file]));
  check([...attachments.values()].reduce((total,f)=>total+f.size,bytes(JSON.stringify(p)))<=LIMIT.online,'This file cannot be saved because of online storage restrictions. Download it and keep it offline.');
  return attachments;
}
export class History {
  past=[]; future=[];
  record(before){ this.past.push(structuredClone(before)); if(this.past.length>LIMIT.history)this.past.shift(); this.future=[]; }
  undo(current){ if(!this.past.length)return null; this.future.push(structuredClone(current));return this.past.pop(); }
  redo(current){ if(!this.future.length)return null; this.past.push(structuredClone(current));return this.future.pop(); }
}
