import {LIMIT,bytes,uid,validateLibrary,validateFile,fileType} from './model.mjs';
import {samples} from './templates.mjs';
export const LOCAL_KEY='canvas-studio.library.v1';
export class LibraryStore extends EventTarget {
  current={version:1,revision:uid(),items:[]}; raw=null; dirty=false; blocked=''; incoming=null; timer; pending=false;
  constructor(){
    super();
    try {
      this.raw=localStorage.getItem(LOCAL_KEY);
      if(this.raw===null){this.current.items=samples();this.dirty=true;this.flush();}
      else this.current=this.parse(this.raw);
    } catch {this.blocked='damaged';}
    addEventListener('storage',e=>{if(e.key===LOCAL_KEY||e.key===null){let latest;try{latest=localStorage.getItem(LOCAL_KEY);}catch{return;}if(latest!==this.raw)this.pause(latest);}});
    addEventListener('beforeunload',e=>{if(this.dirty&&!this.flush()){e.preventDefault();e.returnValue=true;}});
    addEventListener('pagehide',()=>this.flush());
  }
  parse(raw){if(raw===null)return {version:1,revision:uid(),items:[]};if(bytes(raw)>LIMIT.library)throw new Error('Library exceeds 4 MB.');return validateLibrary(JSON.parse(raw));}
  notify(){this.dispatchEvent(new Event('status'));}
  pause(raw){clearTimeout(this.timer);this.incoming=raw;this.pending=true;this.blocked='conflict';this.notify();}
  change(){this.dirty=true;clearTimeout(this.timer);this.timer=setTimeout(()=>this.flush(),450);this.notify();}
  flush(){
    if(!this.dirty)return true;
    if(this.blocked==='conflict'||this.blocked==='damaged')return false;
    try {
      const raw=localStorage.getItem(LOCAL_KEY);
      if(raw!==this.raw){this.pause(raw);return false;}
      const candidate={...this.current,revision:uid()}; const json=JSON.stringify(candidate);
      if(bytes(json)>LIMIT.library)throw new Error('Storage full');
      localStorage.setItem(LOCAL_KEY,json);this.raw=json;this.current.revision=candidate.revision;this.dirty=false;this.blocked='';this.notify();return true;
    } catch {this.blocked='full';this.notify();return false;}
  }
  resolve(copies,makeCopy){
    const raw=localStorage.getItem(LOCAL_KEY), saved=this.parse(raw);
    if(copies){
      const online=new Map(saved.items.map(p=>[p.id,JSON.stringify(p)]));
      const changed=this.current.items.filter(p=>online.get(p.id)!==JSON.stringify(p));
      if(saved.items.length+changed.length>LIMIT.presentations)throw new Error('Not enough space to keep all copies. Download your work first.');
      saved.items.push(...changed.map(p=>makeCopy(p)));
      if(bytes(JSON.stringify(saved))>LIMIT.library)throw new Error('Not enough space to keep all copies. Download your work first.');
    }
    this.current=saved;this.raw=raw;this.blocked='';this.pending=false;this.dirty=!!copies;
    if(copies)this.flush();else this.notify();
  }
  status(){return this.blocked==='damaged'?'Saved data unreadable':this.blocked==='conflict'?'Saving paused':this.blocked==='full'?'Local storage full':this.dirty?'Saving…':'Saved locally';}
}
let dbPromise;
function database(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{const open=indexedDB.open('canvas-studio-files',1);open.onupgradeneeded=()=>open.result.createObjectStore('files',{keyPath:'id'});open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);}).catch(error=>{dbPromise=null;throw error;});
  return dbPromise;
}
async function request(mode,fn){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('files',mode);const r=fn(tx.objectStore('files'));tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
export const getFile=(id)=>request('readonly',s=>s.get(id));
export const putFile=(meta,blob)=>request('readwrite',s=>s.put({...meta,blob}));
export const removeFile=(id)=>request('readwrite',s=>s.delete(id));
export function fileMetadata(file){return validateFile({id:uid(),name:file.name,type:fileType(file.name),size:file.size});}
const urls=new Map();
export async function fileURL(id){
  if(!urls.has(id))urls.set(id,getFile(id).then(file=>file?URL.createObjectURL(file.blob):null).catch(()=>null));
  return urls.get(id);
}
export function invalidateFileURL(id){const value=urls.get(id);urls.delete(id);value?.then(url=>{if(url)URL.revokeObjectURL(url);});}
export const CUSTOM_TEMPLATES_KEY='canvas-studio.templates.v1';
export const BRAND_KIT_KEY='canvas-studio.brandkit.v1';
export const RELAY_KEY='canvas-studio.relay.v1';
export function loadJSON(key,fallback){try{const raw=localStorage.getItem(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
export function saveJSON(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
