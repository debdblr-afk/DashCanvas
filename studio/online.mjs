import {LIMIT,bytes,checkOnline,sizeLabel,validatePresentation} from './model.mjs';
import {getFile,putFile,invalidateFileURL} from './storage.mjs';
import {button,download,esc} from './ui.mjs';
import {apiURL} from './routes.mjs';
const CHUNK=3_000_000,KEY='canvas-studio.online.v1';
const validKey=key=>typeof key==='string'&&/^[a-f0-9]{64}$/.test(key);
const makeKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
export class Online {
  total=null; items=[]; key=null; versions={}; pending=null; blockedFiles=[]; saving=false;
  constructor(ui){this.ui=ui;try{const saved=JSON.parse(localStorage.getItem(KEY)||'null');if(validKey(saved?.key)){this.key=saved.key;this.versions=saved.versions||{};}}catch{}}
  remember(){try{localStorage.setItem(KEY,JSON.stringify({key:this.key,versions:this.versions}));}catch{}}
  ensureKey(){if(!this.key){this.key=makeKey();this.remember();}}
  async req(op,{params={},body,method='GET',plan}={}){
    const url=apiURL('online');url.search=new URLSearchParams({op,...params});
    const headers={'X-Canvas-Key':this.key||''};if(plan)headers['X-Canvas-Upload']=plan;if(body)headers['Content-Type']=body instanceof Blob?'application/octet-stream':'application/json';
    let res;try{res=await fetch(url,{method,headers,body:body instanceof Blob?body:body?JSON.stringify(body):undefined,cache:'no-store',redirect:'error'});}catch{throw new Error('Online saving is unavailable. Your local work is unchanged.');}
    if(res.ok&&op==='chunk-read')return res.blob();
    const result=await res.json().catch(()=>({}));
    if(!res.ok)throw Object.assign(new Error(result.error||(res.status===413?'This file cannot be saved because of storage restrictions. Download it and keep it offline.':'Online saving is unavailable. Your local work is unchanged.')),{status:res.status,version:result.version});return result;
  }
  async refresh(){const result=await this.req('list');this.items=result.items;this.total=result.total;this.ui.updateMeter();}
  async open(){
    const p=this.ui.getCurrent();
    if(p){try{checkOnline(p);}catch(e){this.blockedFiles=[...new Map(p.topics.filter(t=>t.file).map(t=>[t.file.id,t.file])).values()];this.ui.show('Online storage limit',`<p>${esc(e.message)}</p>`,button('OK','check','online-limit-ok','primary'));return;}}
    let note='';if(this.key){try{await this.refresh();}catch(e){note=e.message;}}
    this.view(note);
  }
  view(note=''){
    const p=this.ui.getCurrent();
    this.ui.show('Save online',`<p>Nothing is uploaded until you choose Save online. Keep your access key to load these private copies on another device. There are no accounts.</p>${this.key?`<div class="row spread wrap"><b>${this.total===null?'Online usage unavailable':`${sizeLabel(this.total)} saved online`}</b>${button('Copy access key','copy','online-copy-key')}${button('Use another key',null,'online-use-key')}</div>${this.items.length?`<div class="file-list">${this.items.map(x=>`<div class="online-entry"><div><b>${esc(x.title)}</b><div class="muted" style="font-size:10px">${sizeLabel(x.bytes)}</div></div>${button('Load online copy','download','online-confirm-load','',`data-id="${esc(x.id)}"`)}</div>`).join('')}</div>`:'<p>No online presentations in this workspace yet.</p>'}`:`<p>${p?'Saving will create a private online workspace and an access key.':'Open a presentation to save online, or use an access key from another device.'}</p>${button('Use an access key','file','online-use-key')}`}${note?`<p class="dialog-error" role="status">${esc(note)}</p>`:''}`,`${button('Close',null,'dismiss')}${p?button('Save online','cloud','online-save','primary',this.saving?'disabled':''):''}`);
  }
  async save(override){
    const current=this.ui.getCurrent();if(!current||this.saving)return;
    const p=structuredClone(current),files=checkOnline(p);this.key??=makeKey();this.remember();this.saving=true;
    this.ui.show('Saving online','<p role="status">Uploading a copy. Your browser copy is kept.</p>');
    try{
      const version=override??this.versions[p.id]??0;
      const base=await this.req('prepare',{method:'POST',body:{p,version}});
      const receipts={};
      for(const [id,meta] of files){if(base.files.includes(id))continue;
        const file=await getFile(id);if(!file||file.blob.size!==meta.size)throw new Error(`“${meta.name}” is not on this device. Remove it or restore it before saving.`);
        receipts[id]=[];
        for(let i=0,offset=0;offset<meta.size;i++,offset+=CHUNK){const part=await this.req('chunk-write',{method:'POST',params:{id:p.id,file:id,index:i},plan:base.plan,body:file.blob.slice(offset,offset+CHUNK)});receipts[id].push(part.receipt);}
      }
      const result=await this.req('save',{method:'POST',body:{version,p,receipts}});
      this.versions[p.id]=result.version;this.remember();await this.refresh();this.ui.toast('Presentation saved online.');this.saving=false;this.view();
    }catch(e){
      if(e.status===409){this.pending={id:p.id,version:e.version};this.ui.show('Online copy changed','<p>Another device changed this presentation. Load the online copy or replace it and keep a backup of the previous online version.</p>',`${button('Cancel',null,'dismiss')}${button('Load online copy','download','online-confirm-load','',`data-id="${p.id}"`)}${button('Replace and keep backup','cloud','online-replace','primary')}`);}
      else if(e.status===413){this.blockedFiles=[...files.values()];this.ui.show('Online storage limit',`<p>${esc(e.message)}</p>`,button('OK','check','online-limit-ok','primary'));}
      else{this.saving=false;this.view(e.message);}
    }finally{this.saving=false;}
  }
  async load(id){
    this.ui.show('Loading online copy','<p role="status">Downloading the presentation and attachments.</p>');
    try{
      const {document:p,version}=await this.req('load',{params:{id}});validatePresentation(p);
      const attachments=checkOnline(p);
      for(const [file,meta] of attachments){const parts=[];for(let index=0;index<Math.ceil(meta.size/CHUNK);index++)parts.push(await this.req('chunk-read',{params:{id,file,index,version}}));const blob=new Blob(parts,{type:meta.type});if(blob.size!==meta.size)throw new Error('An online attachment is incomplete. Local work was not replaced.');await putFile(meta,blob);invalidateFileURL(file);}
      this.versions[id]=version;this.remember();this.ui.load(p,true);
    }catch(e){this.view(e.message);}
  }
  async remove(p,topic,file){
    if(!this.key||!this.versions[p.id])return;
    const result=await this.req('remove-file',{method:'POST',body:{id:p.id,topic,file,version:this.versions[p.id]}});
    this.versions[p.id]=result.version;this.remember();await this.refresh();
  }
  async action(action,b){
    if(action==='online-save')return this.save();
    if(action==='online-replace'){if(this.pending?.id===this.ui.getCurrent()?.id)return this.save(this.pending.version);}
    if(action==='online-use-key')return this.ui.show('Open an online workspace','<label class="field">Access key<input id="online-key" maxlength="64" autocomplete="off" spellcheck="false"></label><p>Treat this key like a password. Anyone with it can open or replace these online copies.</p>',button('Open workspace','cloud','online-apply-key','primary'));
    if(action==='online-apply-key'){const key=document.querySelector('#online-key').value.trim().toLowerCase();if(!validKey(key))throw new Error('Enter a valid 64-character access key.');const prior=this.key;this.key=key;try{await this.refresh();}catch(e){this.key=prior;throw e;}if(prior!==key)this.versions={};this.remember();return this.view();}
    if(action==='online-copy-key'){try{await navigator.clipboard.writeText(this.key);this.ui.toast('Access key copied. Keep it private.');}catch{this.ui.show('Online access key',`<p>Copy this key and keep it private.</p><code class="key-text">${esc(this.key)}</code>`);}return;}
    if(action==='online-confirm-load'){const id=b.dataset.id;return this.ui.show('Load online copy?','<p>This will replace the matching local presentation, including any unsaved local edits in it. Download those edits first if you need to keep them.</p>',`${button('Cancel',null,'dismiss')}${button('Load online copy','download','online-load','primary',`data-id="${esc(id)}"`)}`);}
    if(action==='online-load')return this.load(b.dataset.id);
    if(action==='online-limit-ok'){return this.ui.show('Keep your work offline','<p>Download your presentation or an attached file and keep it on this device.</p><div class="stack">'+this.blockedFiles.map(f=>button(`Download ${f.name}`,'download','online-download-file','',`data-id="${f.id}"`)).join('')+'</div>',button('Download file','download',this.blockedFiles.length?'online-download-file':'export','primary',this.blockedFiles.length?`data-id="${[...this.blockedFiles].sort((a,b)=>b.size-a.size)[0].id}"`:''));}
    if(action==='online-download-file'){const f=await getFile(b.dataset.id);if(!f)throw new Error('This file is not on this device.');download(f.blob,f.name);this.ui.toast('File downloaded.');}
  }
}
