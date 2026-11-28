import {APP_NAME,LIMIT,History,createPresentation,clonePresentation,addTopic,duplicateTopic,deleteTopic,moveTopic,encodePresentation,decodePresentation,sizeLabel,uid,validatePresentation} from './model.mjs';
import {GALLERY_TEMPLATES,fromTemplate,loadCustomTemplates,saveCustomTemplate,deleteCustomTemplate,exportTeamTemplates,importTeamTemplates} from './templates.mjs';
import {LibraryStore,fileMetadata,putFile,getFile,removeFile,invalidateFileURL} from './storage.mjs';
import {showLibrary,libraryResults,meter} from './library.mjs';
import {Canvas} from './canvas.mjs';
import {editorShell,editorPanels,presentShell,themes} from './editor.mjs';
import {button,download,esc,filename,icon} from './ui.mjs';
import {Online} from './online.mjs';
import {FullscreenPresentation,renderFrameDetails} from './presentation.mjs';
import {PresenterSession,mountPresenter} from './presenter.mjs';
import {createShareLink,createStaticShareLink,loadSharedDeck,shareDialog,viewEvents} from './share.mjs';
import {dashboardURL,openSharedURL} from './routes.mjs';
import {printPresentation} from './print.mjs';
import {AICreation,applyAIFrame,createAIPresentation} from './ai.mjs';
import {importDocumentFile} from './importers.mjs';
import {exportPPTX} from './pptx-export.mjs';
import {brandKitDialog,loadBrandKit,saveBrandKit} from './brand.mjs';
import {MEDIA_ITEMS,imageEditorDialog,mediaLibraryDialog,renderEditedCanvas} from './media.mjs';
import {chartEditorDialog,mapEditorDialog} from './charts.mjs';
import {activityCreateDialog,mountParticipantView,qrJoinDialog,renderActivityCard,saveRelay} from './activities.mjs';
import {VideoStudio} from './video.mjs';
import {accessDialog,analyticsDialog,commentsDialog,recordViewSession} from './collab.mjs';
const root=document.querySelector('#app'), dialog=document.querySelector('#dialog'), importInput=document.querySelector('#import-file'), fileInput=document.querySelector('#attach-file'), toasts=document.querySelector('#toasts');
const mobile=matchMedia('(max-width:760px)'),params=new URLSearchParams(location.search);
const presenterId=params.get('presenter'),remoteId=params.get('remote'),joinId=params.get('join'),sharedToken=new URLSearchParams(location.hash.slice(1)).get('shared');
const openingShared=sharedToken!==null&&params.get('open')==='1'&&!params.has('view');
const readOnly=!openingShared&&(params.has('view')||sharedToken!==null||location.hash.startsWith('#view='));
let sharedQR=null,trackFrame=null,pendingShared=null,videoStudio=null,viewTracker=null,liveChannel=null,collabChannel=null,paceTimer=null,mediaState={q:'',kind:'all'},imgEditState=null;
const store=readOnly||presenterId!==null||remoteId!==null||joinId!==null?null:new LibraryStore();
const lib={view:'all',search:'',sort:'updated',layout:'grid',category:'All',menu:null};
let p=null,canvas=null,selected=null,history=new History(),left=!mobile.matches,right=!mobile.matches,stage='library',step=-1,fullscreen,presenter,sharedDeck,attachTarget=null,toastTimer,lastFocus=null;
const online=store?new Online({show,toast,updateMeter,exportFile,getCurrent:()=>p,load:loadOnline,fileDialog:showFiles}):null;
const ai=store?new AICreation(dialog,show,({outline,frames})=>{
  addDocument(createAIPresentation(outline.title,frames));dialog.close();actionFocus('add');toast('AI frames added. You can edit them on the canvas.');
},({doc,topic,frame})=>{
  if(stage!=='editor'||p!==doc||!p.topics.includes(topic))throw new Error('This frame has changed. Open the inspector and try again.');
  change(()=>applyAIFrame(topic,frame));dialog.close();actionFocus('ai-regenerate');toast('Frame regenerated. You can undo this change.');
}):null;
const items=()=>store?.current.items||[];
const label=()=>online?.total==null?null:sizeLabel(online.total);
const now=()=>new Date().toISOString();
document.title=APP_NAME;
function toast(text){clearTimeout(toastTimer);toasts.innerHTML=`<div class="toast">${icon('info')}<span>${esc(text)}</span></div>`;toastTimer=setTimeout(()=>toasts.replaceChildren(),3300);}
function show(title,body,foot=''){
  if(!dialog.open)lastFocus=document.activeElement;
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>${button('Close','close','dismiss','icon-only ghost')}</div><div class="dialog-body">${body}</div>${foot?`<div class="dialog-foot">${foot}</div>`:''}`;
  if(!dialog.open)dialog.showModal();
}
dialog.addEventListener('close',()=>{if(lastFocus?.isConnected)lastFocus.focus();lastFocus=null;});
function updateMeter(){const el=root.querySelector('.online-meter');if(el)el.outerHTML=meter(label());}
function status(){
  if(!store)return;
  const context=store.status(),el=root.querySelector('.save-status');
  if(el){el.innerHTML=`${icon(store.blocked?'info':'check')}<span>${esc(context)}</span>${store.blocked==='conflict'?button('Resolve','info','conflict','icon-only ghost'):''}`;el.toggleAttribute('data-alert',!!store.blocked);}
  const note=root.querySelector('#library-notice');if(note)note.innerHTML=store.blocked?`<div class="notice" role="status">${store.blocked==='full'?'Local storage is full. Export your work before closing this page.':store.blocked==='damaged'?'Saved data is unreadable and has not been overwritten. New edits can only be downloaded.':'Another tab updated this library. Saving is paused.'} ${store.blocked==='conflict'?button('Resolve','info','conflict'):''}</div>`:'';
  if(store.blocked==='conflict'&&store.pending){store.pending=false;conflict();}
  if(store.blocked==='full'&&!status.warned){status.warned=true;toast('Local storage is full. Download your work before closing.');}else if(store.blocked!=='full')status.warned=false;
}
store?.addEventListener('status',status);
function resetCanvas(){canvas?.destroy();canvas=null;fullscreen?.destroy();fullscreen=null;presenter?.close();presenter=null;videoStudio?.destroy();videoStudio=null;clearInterval(paceTimer);paceTimer=null;viewTracker?.finish();viewTracker=null;liveChannel?.close();liveChannel=null;collabChannel?.close();collabChannel=null;}
addEventListener('pagehide',()=>{presenter?.close();videoStudio?.destroy();viewTracker?.finish();});
function library(){resetCanvas();stage='library';p=null;selected=null;lib.menu=null;showLibrary(root,items(),lib,label());status();}
function editor(doc,{fresh=true}={}){
  resetCanvas();stage='editor';p=doc;
  if(fresh){selected=null;history=new History();left=!mobile.matches;right=!mobile.matches;}
  if('BroadcastChannel' in window){
    collabChannel=new BroadcastChannel(`canvas-studio:collab:${doc.id}`);
    collabChannel.onmessage=({data})=>{if(data?.type==='sync'&&data.doc?.id===p?.id&&data.sender!==tabId){Object.assign(p,data.doc);renderEditor();toast('Synced update from another tab.');}};
  }
  editorShell(root,p,{left,right,onlineSize:label()});canvas=new Canvas(root.querySelector('.canvas'),p,{select:selectTopic,commit:recordDrag});renderEditor();status();
}
const tabId=uid();
function renderEditor(redraw=true){
  if(stage!=='editor')return;
  const active=document.activeElement,focusAction=active?.closest('.editor-panel')?active.dataset.action:null,id=active?.dataset.id,field=active?.closest('.editor-panel')?active.dataset.field:null;
  editorPanels(root,p,selected,history,{left,right});
  const title=root.querySelector('.editor-title');if(title!==active)title.value=p.title;
  canvas.p=p;if(redraw)canvas.draw(selected);
  if(focusAction){const sibling=[...root.querySelectorAll('.editor-panel [data-action]')].find(x=>x.dataset.action===focusAction&&x.dataset.id===id&&!x.disabled);(sibling||(id&&root.querySelector(`.order-select[data-id="${id}"]`)))?.focus({preventScroll:true});}
  else if(field)root.querySelector(`.editor-panel [data-field="${field}"]`)?.focus({preventScroll:true});
}
function togglePanel(side){
  const isLeft=side==='left';
  if(isLeft){left=!left;if(left&&mobile.matches)right=false;}
  else{right=!right;if(right&&mobile.matches)left=false;}
  renderEditor(false);
  if(!mobile.matches)return;
  if(isLeft?left:right)root.querySelector(`${isLeft?'#outline-panel':'#inspector-panel'} .panel-dismiss`)?.focus();
  else actionFocus(`toggle:${side}`);
}
function selectTopic(id){if(selected===id)return;selected=id;renderEditor(false);for(const card of canvas.world.querySelectorAll('.topic'))card.classList.toggle('selected',card.dataset.topic===id);}
function change(fn){
  if(!p||readOnly)return;
  const before=structuredClone(p);try{fn(p);validatePresentation(p);}catch(e){Object.assign(p,before);toast(e.message);return;}
  if(JSON.stringify(before)===JSON.stringify(p))return;
  history.record(before);touch(p);renderEditor();
}
function recordDrag(before){if(!p||JSON.stringify(before)===JSON.stringify(p))return;history.record(before);touch(p);renderEditor();}
function touch(doc){doc.updated=now();store?.change();collabChannel?.postMessage({type:'sync',sender:tabId,doc});}
function replaceHistory(redo){const doc=redo?history.redo(p):history.undo(p);if(!doc)return;Object.assign(p,doc);if(!p.topics.some(t=>t.id===selected))selected=null;touch(p);renderEditor();}
function addDocument(doc,open=true){
  if(items().length>=LIMIT.presentations)throw new Error('Your library can hold up to 100 presentations.');
  items().unshift(doc);store.change();if(open)editor(doc);else library();
}
function exportFile(doc){if(!doc)return;download(new Blob([encodePresentation(doc)],{type:'application/json'}),`${filename(doc.title)}.canvas.json`);toast('Presentation downloaded.');}
function exportLibrary(){download(new Blob([JSON.stringify(store.current,null,2)],{type:'application/json'}),'canvas-library-backup.json');toast('Library backup downloaded.');}
function startPresent(doc){
  if(!doc)return;
  if(readOnly&&doc.access?.mode==='private'){viewerLanding('This presentation is marked private by its owner.');return;}
  if(readOnly&&doc.access?.passcode){
    const entered=prompt('Enter the presenter passcode to view this presentation:');
    if(entered!==doc.access.passcode){viewerLanding('Incorrect passcode.');return;}
  }
  resetCanvas();stage='present';step=-1;p=doc;presentShell(root,p,readOnly,{openURL:sharedToken!==null?openSharedURL(sharedToken).href:dashboardURL().href,qr:sharedQR});
  viewTracker=recordViewSession(p,readOnly?'Shared viewer':'Local presenter');
  const mode=root.querySelector('.presentation-mode'),presenterButton=mode.querySelector('[data-action="presenter"]');
  fullscreen=new FullscreenPresentation(mode);
  videoStudio=new VideoStudio(mode,msg=>{const s=mode.querySelector('.video-status');if(s)s.textContent=msg;});
  if('BroadcastChannel' in window){
    liveChannel=new BroadcastChannel(`canvas-studio:live:${p.id}`);
    const publishLive=()=>{const active=(p.activities||[]).find(a=>a.status==='live');liveChannel.postMessage({type:'live-state',title:p.title,activity:active||null});};
    liveChannel.onmessage=({data})=>{
      if(data?.type==='join-ping')publishLive();
      if(data?.type==='response'&&data.payload){
        const act=(p.activities||[]).find(a=>a.id===data.payload.actId);if(!act)return;
        if(data.payload.kind==='choice')act.responses.push({choice:data.payload.choice,at:now()});
        else if(data.payload.kind==='word')act.responses.push({text:data.payload.text,at:now()});
        else if(data.payload.kind==='qa')act.responses.push({...data.payload,at:now()});
        else if(data.payload.kind==='upvote'){const q=act.responses.find(x=>x.id===data.payload.qId);if(q)q.votes=(q.votes||0)+1;}
        store?.change();presentAt(step,false);publishLive();
      }
    };
  }
  if(presenterButton)presenter=new PresenterSession(()=>{
    const current=frameAt(step),upcoming=frameAt(step+1);
    return {title:p.title,theme:p.theme,step,total:p.order.length,current:current&&{title:current.title,notes:current.notes},upcoming:upcoming&&{title:upcoming.title,details:upcoming.details}};
  },(delta,exactStep)=>presentAt(exactStep!==undefined?exactStep:step+delta),()=>presenterButton.setAttribute('aria-pressed','false'));
  canvas=new Canvas(mode.querySelector('.canvas'),p,{jump:id=>{if(frameAt(step)?.id!==id)presentAt(p.order.indexOf(id));}},true,readOnly);
  if(p.motion?.paceSeconds>0){paceTimer=setInterval(()=>{if(step<p.order.length-1)presentAt(step+1);else clearInterval(paceTimer);},p.motion.paceSeconds*1000);}
  presentAt(-1,false);actionFocus(p.order.length?'next':'overview');
}
function frameAt(index){return p.topics.find(t=>t.id===p.order[index]);}
function presentAt(index,fly=true){
  step=Math.max(-1,Math.min(index,p.order.length-1));const topic=frameAt(step);
  const panel=root.querySelector('.present-details');
  if(panel.contains(document.activeElement))canvas.el.focus({preventScroll:true});
  renderFrameDetails(panel,topic,readOnly,p.activities||[]);
  canvas.draw(null,topic?.id??null);topic?canvas.toTopic(topic.id,fly):canvas.fit(fly);
  root.querySelector('.present-counter').innerHTML=`${step+1} / ${p.order.length}<span class="sr-only">: ${esc(topic?.title||'Overview')}</span>`;
  const prev=root.querySelector('[data-action="previous"]'),next=root.querySelector('[data-action="next"]'),active=document.activeElement;
  prev.disabled=step<0;next.disabled=step>=p.order.length-1;
  if(active===prev&&prev.disabled)actionFocus(next.disabled?'overview':'next');
  if(active===next&&next.disabled)actionFocus(prev.disabled?'overview':'previous');
  presenter?.publish();
  viewTracker?.visit(step);
  if(readOnly)trackFrame?.(step);
}
function togglePresenter(){
  if(!presenter)return;
  try{root.querySelector('[data-action="presenter"]').setAttribute('aria-pressed',String(presenter.toggle()));}
  catch(e){root.querySelector('[data-present-status]').textContent=e.message;toast(e.message);}
}
async function toggleFullscreen(){if(fullscreen&&!await fullscreen.toggle())toast('Fullscreen is unavailable in this window. Open the presentation in its own tab and try again.');}
function exitPresent(){readOnly?viewerLanding():editor(p,{fresh:false});if(!readOnly)actionFocus('present');}
function viewerLanding(message=''){
  resetCanvas();stage='viewer';p=null;
  const title=sharedDeck?.title||(sharedToken!==null?'Shared presentation':'Open a presentation');
  const body=sharedDeck?`<p>This is a read-only presentation.</p><br>${button('Play again','play','replay-shared','primary')}`:sharedToken!==null?`<p role="status">${esc(message||'Loading the shared presentation…')}</p>`:`<p>Choose a presentation file to start viewing. It won’t be added to your library.</p><br>${button('Open presentation file','file','import','primary')}`;
  root.innerHTML=`<main class="library-main"><section class="hero"><div><p class="eyebrow">Read-only viewer</p><h1>${esc(title)}</h1>${body}</div></section></main>`;
  if(sharedDeck)actionFocus('replay-shared');
}
function conflict(){
  show('Another tab changed your library','<p>Autosave is paused. Keep your edits as separate presentations, download your work, or load what is already saved in this browser.</p>',`${button('Download my work','download','conflict-download')}${button('Load saved version',null,'resolve:load')}${button('Keep my edits as copies','copy','resolve:copy','primary')}`);
}
function confirmAction(title,body,action,attrs=''){show(title,`<p>${esc(body)}</p>`,`${button('Cancel',null,'dismiss')}${button('Delete','trash',action,'danger',attrs)}`);}
function rename(doc){show('Rename presentation',`<form id="rename-form" data-id="${doc.id}"><label class="field">Presentation title<input name="title" required maxlength="100" value="${esc(doc.title)}" autofocus></label></form>`,`${button('Cancel',null,'dismiss')}<button class="btn primary" type="submit" form="rename-form">Save title</button>`);}
function share(){
  const {body,foot}=shareDialog();show('Share this presentation',body,foot);
}
async function publishLink(control){
  control.disabled=true;
  const status=dialog.querySelector('[data-share-status]');status.textContent='Creating link…';
  try{
    const result=await createShareLink(online,p);
    if(!dialog.open||!status.isConnected||!control.isConnected)return;
    const {body,foot}=shareDialog(result);show('Share this presentation',body,foot);
    dialog.querySelector('#share-url').focus();
  }catch(e){if(status.isConnected)status.textContent=e.message;}
  finally{control.disabled=false;}
}
async function copyLink(){
  const input=dialog.querySelector('#share-url'),status=dialog.querySelector('[data-share-status]');
  if(!input)return;
  try{await navigator.clipboard.writeText(input.value);status.textContent='Link copied.';}
  catch{input.focus();input.select();status.textContent='Link selected. Use your browser’s copy command to copy it.';}
}
async function showFiles(id=selected){
  const doc=p;if(!doc)return;
  const all=doc.topics.filter(t=>t.file),total=[...new Map(all.map(t=>[t.file.id,t.file.size])).values()].reduce((v,n)=>v+n,0);
  const line=t=>`<div class="file-line"><div><strong>${esc(t.title)}</strong><small>${t.file?`${esc(t.file.name)} · ${sizeLabel(t.file.size)}`:'No attachment'}</small></div><div class="row">${t.file?`${button('Download attachment','download','download-attachment','icon-only',`data-id="${t.id}"`)}${button('Remove attachment','trash','confirm-attachment','icon-only danger',`data-id="${t.id}"`)}`:''}${button(t.file?'Replace file':'Add file','upload','pick-attachment','',`data-id="${t.id}"`)}</div></div>`;
  const order=[doc.topics.find(t=>t.id===id),...doc.order.map(v=>doc.topics.find(t=>t.id===v)&&v!==id?doc.topics.find(t=>t.id===v):null)].filter(Boolean);
  show('Presentation files',`<p><b>${sizeLabel(total)} stored for this presentation.</b> Files live on this device. Add one image, audio clip, video or PDF per topic, up to 100 MB.</p><div class="file-list">${order.map(line).join('')||'<p>Add a topic before attaching a file.</p>'}</div>`,button('Done','check','dismiss','primary'));
}
async function getAttachment(t){const f=t?.file?await getFile(t.file.id):null;if(!f)throw new Error('This attachment is not on this device.');return f;}
async function downloadAttachment(t){const f=await getAttachment(t);download(f.blob,f.name);}
async function dropAttachment(t){
  if(!t?.file)return;
  const doc=p,old=t.file;
  change(()=>{t.file=null;});
  if(!items().some(d=>d.topics.some(x=>x.file?.id===old.id))){await removeFile(old.id);invalidateFileURL(old.id);if(p===doc)canvas?.draw(selected);}
  try{await online.remove(doc,t.id,old.id);}catch{toast('Removed locally. Online removal failed; save online again to retry.');showFiles(t.id);return;}
  toast('Attachment removed.');showFiles(t.id);
}
function loadOnline(doc,replacing){
  validatePresentation(doc);
  const local=items().find(x=>x.id===doc.id);
  if(local&&!replacing)throw new Error('Confirm before replacing the local presentation.');
  if(local){items()[items().indexOf(local)]=doc;store.change();editor(doc);}
  else addDocument(doc);
  dialog.close();toast('Online copy loaded.');
}
function deleteSelection(){if(selected){const t=p.topics.find(x=>x.id===selected);confirmAction('Delete topic?',`“${t.title}” and its subtopics will be removed. You can undo this change.`, 'do-delete-topic');}}
function actionFocus(action){root.querySelector(`[data-action="${action}"]`)?.focus({preventScroll:true});}
async function handle(action,b){
  const id=b.dataset.id,doc=id?items().find(x=>x.id===id):p;
  if(action.startsWith('online-'))return online?.action(action,b);
  if(action==='dismiss'){dialog.close();return;}
  if(action==='ai-create'){ai?.open();return;}
  if(action==='ai-back'){ai?.back();return;}
  if(action==='import'){importInput.click();return;}
  if(action==='import-hub'){
    show('Import presentations & documents',`<div class="stack"><p>Choose a <b>PowerPoint (.pptx)</b>, <b>Word (.docx)</b>, <b>PDF (.pdf)</b>, or <b>DashCanvas (.canvas.json)</b> file to import as editable topics.</p><div class="notice"><b>Google Slides, Canva, Keynote &amp; Gamma:</b> Export your deck as <b>.pptx</b> (recommended for full editable text &amp; speaker notes) or <b>.pdf</b>, then select it below. Direct Google Slides API OAuth requires a Google Cloud OAuth Client ID and is not bundled in this static site.</div></div>`,`${button('Cancel',null,'dismiss')}${button('Choose file to import','upload','import','primary')}`);
    return;
  }
  if(action==='export-team-pack'){download(new Blob([exportTeamTemplates()],{type:'application/json'}),'dashcanvas-team-templates.json');toast('Team template pack downloaded.');return;}
  if(action==='import-team-pack'){
    const inp=document.createElement('input');inp.type='file';inp.accept='.json,application/json';
    inp.onchange=async()=>{const f=inp.files[0];if(!f)return;try{const n=importTeamTemplates(await f.text());library();toast(`Imported ${n} team template(s).`);}catch(e){toast(e.message);}};
    inp.click();return;
  }
  if(action==='delete-custom-template'){deleteCustomTemplate(id);library();toast('Saved template deleted.');return;}
  if(action.startsWith('custom-template:')){const tpl=loadCustomTemplates().find(t=>t.id===action.slice(16));if(tpl)addDocument(fromTemplate(tpl));return;}
  if(action==='viewer'){const url=dashboardURL();url.searchParams.set('view','1');window.open(url,'_blank','noopener');return;}
  if(action==='replay-shared'){startPresent(sharedDeck);return;}
  if(action==='confirm-open-shared'&&pendingShared){addDocument(clonePresentation(pendingShared,{files:false}));pendingShared=null;dialog.close();actionFocus('add');return;}
  if(action==='view'||action==='all'){lib.view=b.dataset.view||'all';library();root.querySelector('.nav-button[aria-current]')?.focus();return;}
  if(action.startsWith('category:')){lib.category=action.slice(9);library();actionFocus(action);return;}
  if(action.startsWith('layout:')){lib.layout=action.slice(7);library();actionFocus(action);return;}
  if(action==='clear-search'){lib.search='';library();root.querySelector('#library-search')?.focus();return;}
  if(action==='new'){addDocument(createPresentation());root.querySelector('.editor-title')?.select();return;}
  if(action.startsWith('template:')){addDocument(fromTemplate(GALLERY_TEMPLATES[+action.split(':')[1]]));return;}
  if(action==='open'){editor(doc);actionFocus('add');return;}
  if(action==='back'){store.flush();library();return;}
  if(action==='star'){doc.starred=!doc.starred;store.change();library();root.querySelector(`[data-action="star"][data-id="${id}"]`)?.focus();toast(doc.starred?'Starred presentation.':'Star removed.');return;}
  if(action==='menu'){lib.menu=lib.menu===id?null:id;libraryResults(root,items(),lib);const next=lib.menu?root.querySelector('.card-menu button'):root.querySelector(`[data-action="menu"][data-id="${id}"]`);next?.focus();return;}
  if(action==='rename'){rename(doc);return;}
  if(action==='duplicate'){addDocument(clonePresentation(doc,{title:`${doc.title.slice(0,93)} (copy)`}),false);toast('Presentation duplicated.');return;}
  if(action==='delete'){confirmAction('Delete presentation?',`“${doc.title}” will be removed from this library. Download a copy first if you want to keep it.`, 'do-delete',`data-id="${id}"`);return;}
  if(action==='do-delete'){items().splice(items().indexOf(doc),1);store.change();dialog.close();library();toast('Presentation deleted.');return;}
  if(action==='conflict'){conflict();return;}
  if(action==='conflict-download'){p?exportFile(p):exportLibrary();return;}
  if(action.startsWith('resolve:')){const old=p?.id;store.resolve(action==='resolve:copy',d=>clonePresentation(d,{title:`${d.title.slice(0,93)} (copy)`}));dialog.close();const match=action==='resolve:load'&&items().find(x=>x.id===old);match?editor(match):library();toast(action==='resolve:copy'?'Kept edits as copies.':'Loaded saved library.');return;}
  if(action==='online'){await online.open();return;}
  if(!p)return;
  if(action==='export'){show('Export presentation','<p>Download as editable DashCanvas JSON, editable PowerPoint (.pptx), or print one landscape page per frame (PDF).</p>',`${button('Download JSON','download','export-json')}${button('Export PowerPoint (.pptx)','file','export-pptx')}${button('Print / Save PDF','file','export-pdf','primary',p.order.length?'':'disabled')}`);return;}
  if(action==='export-json'){exportFile(p);return;}
  if(action==='export-pptx'){dialog.close();const blob=await exportPPTX(p);download(blob,`${filename(p.title)}.pptx`);toast('PowerPoint (.pptx) downloaded.');return;}
  if(action==='export-pdf'){dialog.close();await printPresentation(p);return;}
  if(action==='viewer-qr'&&readOnly&&sharedQR){show('Scan to open this presentation',`<img class="share-qr" src="${esc(sharedQR)}" width="200" height="200" alt="QR code for this view-only presentation">`);return;}
  if(action==='share'){share();return;}
  if(action==='share-static'){const res=createStaticShareLink(p);const {body,foot}=shareDialog(res);show('Share this presentation',body,foot);dialog.querySelector('#share-url')?.focus();return;}
  if(action==='share-create')return publishLink(b);
  if(action==='share-copy')return copyLink();
  if(action==='copy-json'){await navigator.clipboard.writeText(encodePresentation(p));toast('Presentation JSON copied.');return;}
  if(action==='present'){startPresent(p);return;}
  if(stage==='present'){
    if(action==='exit-present')exitPresent();
    if(action==='previous')presentAt(step-1);if(action==='next')presentAt(step+1);if(action==='overview')presentAt(-1);
    if(action==='fullscreen')return toggleFullscreen();
    if(action==='presenter')togglePresenter();
    if(action==='webcam'){const on=await videoStudio.toggleWebcam();b.setAttribute('aria-pressed',String(on));return;}
    if(action==='record-video'){const on=await videoStudio.toggleRecording(p.title);b.setAttribute('aria-pressed',String(on));return;}
    if(action==='clean-stage'){const mode=root.querySelector('.presentation-mode');const on=mode.classList.toggle('clean-stage');b.setAttribute('aria-pressed',String(on));return;}
    if(action==='activities-panel'){
      const list=p.activities||[];
      show('Live Audience Activities',`<div class="stack">${list.map(a=>renderActivityCard(a,true)).join('')||'<p class="muted">No activities yet. Add a poll, quiz, word cloud, or Q&amp;A.</p>'}</div>`,button('New activity','plus','activity-new','primary')+button('Close',null,'dismiss'));
      return;
    }
    if(action==='act-live'||action==='act-close'){
      const act=(p.activities||[]).find(a=>a.id===b.dataset.act);
      if(act){act.status=action==='act-live'?'live':'closed';store?.change();liveChannel?.postMessage({type:'live-state',title:p.title,activity:act.status==='live'?act:null});presentAt(step,false);if(dialog.open)handle('activities-panel',b);}
      return;
    }
    if(action==='act-qr'){const act=(p.activities||[]).find(a=>a.id===b.dataset.act);const {body,foot}=qrJoinDialog(p.id,act);show('Audience QR Join',body,foot);return;}
    if(action==='act-del'){p.activities=(p.activities||[]).filter(a=>a.id!==b.dataset.act);store?.change();presentAt(step,false);if(dialog.open)handle('activities-panel',b);return;}
    if(action==='qa-toggle'){const act=(p.activities||[]).find(a=>a.id===b.dataset.act);const q=act?.responses.find(x=>x.id===b.dataset.q);if(q){q.approved=q.approved===false?true:false;store?.change();presentAt(step,false);if(dialog.open)handle('activities-panel',b);}return;}
    if(action==='qa-del'){const act=(p.activities||[]).find(a=>a.id===b.dataset.act);if(act){act.responses=act.responses.filter(x=>x.id!==b.dataset.q);store?.change();presentAt(step,false);if(dialog.open)handle('activities-panel',b);}return;}
    return;
  }
  if(action==='files'){showFiles(id);return;}
  const topic=p.topics.find(t=>t.id===selected),fileTopic=p.topics.find(t=>t.id===id);
  if(action==='brand-kit'){const {body,foot}=brandKitDialog(p);show('Brand Kit',body,foot);return;}
  if(action==='brand-pick-logo'){dialog.querySelector('#brand-logo-input')?.click();return;}
  if(action==='brand-clear-logo'){change(d=>{if(d.brand)d.brand.logoDataUrl='';});const kit=loadBrandKit();kit.logoDataUrl='';saveBrandKit(kit);const {body,foot}=brandKitDialog(p);show('Brand Kit',body,foot);return;}
  if(action==='brand-reset'){change(d=>delete d.brand);dialog.close();toast('Reset to theme defaults.');return;}
  if(action==='motion-settings'){
    const m=p.motion||{durationMs:560,style:'glide',paceSeconds:0};
    show('Zoom & Transition Motion',`<form id="motion-form" class="stack"><label class="field"><span>Transition style</span><select name="style">${['glide','zoom','gentle','linear','instant'].map(s=>`<option value="${s}" ${m.style===s?'selected':''}>${s}</option>`).join('')}</select></label><label class="field"><span>Transition duration (ms): <b id="dur-val">${m.durationMs}</b></span><input type="range" name="durationMs" min="0" max="2000" step="40" value="${m.durationMs}" oninput="this.previousElementSibling.querySelector('b').textContent=this.value"></label><label class="field"><span>Auto-advance pacing (seconds, 0 = manual)</span><input type="number" name="paceSeconds" min="0" max="600" value="${m.paceSeconds||0}"></label></form>`,`${button('Cancel',null,'dismiss')}<button class="btn primary" type="submit" form="motion-form">Save motion</button>`);
    return;
  }
  if(action==='save-template'){
    show('Save as reusable template',`<form id="save-tpl-form" class="stack"><label class="field"><span>Category</span><input name="category" required maxlength="30" value="Custom"></label><label class="field"><span>Scope</span><select name="scope"><option value="personal">Personal template</option><option value="team">Team template (exportable pack)</option></select></label><label class="field"><span>Description</span><input name="blurb" maxlength="120" value="${esc(p.subtitle||'Reusable canvas template')}"></label></form>`,`${button('Cancel',null,'dismiss')}<button class="btn primary" type="submit" form="save-tpl-form">Save template</button>`);
    return;
  }
  if(action==='media-open'&&topic){mediaState={q:'',kind:'all'};const {body,foot}=mediaLibraryDialog();show('Media Library',body,foot);return;}
  if(action.startsWith('media-filter:')){mediaState.kind=action.slice(13);const {body,foot}=mediaLibraryDialog(mediaState.q,mediaState.kind);show('Media Library',body,foot);return;}
  if(action==='media-pick'&&topic){
    const item=MEDIA_ITEMS.find(m=>m.id===b.dataset.media);
    if(item){change(d=>{const t=d.topics.find(x=>x.id===selected);if(t)t.visual={kind:item.kind,name:item.title,svg:item.svg,alt:item.title};});dialog.close();toast('Media added to topic.');}
    return;
  }
  if(action==='media-upload'&&topic){
    const inp=document.createElement('input');inp.type='file';inp.accept='image/png,image/jpeg,image/webp,image/gif,image/svg+xml';
    inp.onchange=()=>{const f=inp.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{change(d=>{const t=d.topics.find(x=>x.id===selected);if(t)t.visual={kind:f.type==='image/gif'?'gif':'image',name:f.name,dataUrl:String(r.result),alt:f.name};});dialog.close();toast('Image added to topic.');};r.readAsDataURL(f);};
    inp.click();return;
  }
  if(action==='image-edit'&&topic?.visual?.dataUrl){
    imgEditState={src:topic.visual.dataUrl,brightness:100,contrast:100,saturate:100,rotate:0,flipH:false,cropSize:100};
    const {body,foot}=imageEditorDialog(topic.visual);show('Edit image',body,foot);
    renderEditedCanvas(dialog.querySelector('#img-edit-canvas'),imgEditState.src,imgEditState);
    return;
  }
  if(action==='img-rotate'&&imgEditState){imgEditState.rotate=(imgEditState.rotate+90)%360;renderEditedCanvas(dialog.querySelector('#img-edit-canvas'),imgEditState.src,imgEditState);return;}
  if(action==='img-flip'&&imgEditState){imgEditState.flipH=!imgEditState.flipH;renderEditedCanvas(dialog.querySelector('#img-edit-canvas'),imgEditState.src,imgEditState);return;}
  if(action==='img-reset'&&imgEditState){Object.assign(imgEditState,{brightness:100,contrast:100,saturate:100,rotate:0,flipH:false,cropSize:100});const {body,foot}=imageEditorDialog({});show('Edit image',body,foot);renderEditedCanvas(dialog.querySelector('#img-edit-canvas'),imgEditState.src,imgEditState);return;}
  if(action==='img-apply'&&imgEditState&&topic){
    const out=await renderEditedCanvas(dialog.querySelector('#img-edit-canvas'),imgEditState.src,imgEditState);
    change(d=>{const t=d.topics.find(x=>x.id===selected);if(t?.visual)t.visual={...t.visual,dataUrl:out};});
    dialog.close();imgEditState=null;toast('Image edits applied.');return;
  }
  if(action==='chart-open'&&topic){const {body,foot}=chartEditorDialog(topic.visual);show('Editable Chart',body,foot);return;}
  if(action==='map-open'&&topic){const {body,foot}=mapEditorDialog(topic.visual);show('Editable Map',body,foot);return;}
  if(action==='visual-clear'&&topic){change(d=>{const t=d.topics.find(x=>x.id===selected);if(t)delete t.visual;});toast('Visual removed.');return;}
  if(action==='activity-new'){const {body,foot}=activityCreateDialog(topic?.id||'');show('Create Live Activity',body,foot);return;}
  if(action==='activities-panel'){
    const list=p.activities||[];
    show('Live Audience Activities',`<div class="stack">${list.map(a=>renderActivityCard(a,true)).join('')||'<p class="muted">No activities yet. Add a poll, quiz, word cloud, or Q&amp;A.</p>'}</div>`,button('New activity','plus','activity-new','primary')+button('Close',null,'dismiss'));
    return;
  }
  if(action==='act-live'||action==='act-close'){const act=(p.activities||[]).find(a=>a.id===b.dataset.act);if(act){change(()=>{act.status=action==='act-live'?'live':'closed';});handle('activities-panel',b);}return;}
  if(action==='act-qr'){const act=(p.activities||[]).find(a=>a.id===b.dataset.act);const {body,foot}=qrJoinDialog(p.id,act);show('Audience QR Join',body,foot);return;}
  if(action==='act-del'){change(d=>{d.activities=(d.activities||[]).filter(a=>a.id!==b.dataset.act);});handle('activities-panel',b);return;}
  if(action==='qa-toggle'){change(d=>{const act=(d.activities||[]).find(a=>a.id===b.dataset.act);const q=act?.responses.find(x=>x.id===b.dataset.q);if(q)q.approved=q.approved===false?true:false;});handle('activities-panel',b);return;}
  if(action==='qa-del'){change(d=>{const act=(d.activities||[]).find(a=>a.id===b.dataset.act);if(act)act.responses=act.responses.filter(x=>x.id!==b.dataset.q);});handle('activities-panel',b);return;}
  if(action==='comments-open'){const {title:ct,body,foot}=commentsDialog(p,topic);show(ct,body,foot);return;}
  if(action==='comment-resolve'){change(d=>{const c=(d.comments||[]).find(x=>x.id===b.dataset.c);if(c)c.resolved=!c.resolved;});handle('comments-open',b);return;}
  if(action==='comment-del'){change(d=>{d.comments=(d.comments||[]).filter(x=>x.id!==b.dataset.c);});handle('comments-open',b);return;}
  if(action==='access-open'){const {body,foot}=accessDialog(p);show('Access & Co-editing',body,foot);return;}
  if(action==='analytics-open'){const {body,foot}=analyticsDialog(p);show('Presentation Analytics',body,foot);return;}
  if(action==='analytics-csv'){
    const rows=['Viewer,StartedAt,DurationSec,FramesVisited',...(p.analytics?.views||[]).map(v=>`"${(v.viewer||'Guest').replace(/"/g,'""')}",${v.startedAt},${Math.round((v.durationMs||0)/1000)},${(v.framesVisited||[]).length}`)];
    download(new Blob([rows.join('\n')],{type:'text/csv'}),`${filename(p.title)}-analytics.csv`);toast('Analytics CSV downloaded.');return;
  }
  if(action==='ai-regenerate'&&topic?.aiGenerated){ai?.regenerate(p,topic);return;}
  if(action==='pick-attachment'){attachTarget={p:p.id,t:id};fileInput.click();return;}
  if(action==='download-attachment'){await downloadAttachment(fileTopic);return;}
  if(action==='confirm-attachment'){confirmAction('Remove attachment?',`“${fileTopic.file.name}” will be removed from this topic and its online copy, if saved.`, 'remove-attachment',`data-id="${id}"`);return;}
  if(action==='remove-attachment'){await dropAttachment(fileTopic);return;}
  if(action.startsWith('toggle:')){togglePanel(action.endsWith('left')?'left':'right');return;}
  if(action==='style'){show('Canvas style',`<div class="stack">${themes(p.theme)}</div>`);return;}
  if(action==='theme'){change(d=>d.theme=b.dataset.theme);canvas.fit();if(dialog.open)dialog.close();return;}
  if(action==='help'){show('Keyboard shortcuts','<ul><li>Space + drag: pan the canvas</li><li>Scroll or pinch: zoom around the pointer</li><li>Arrow keys: move topic by 10 (50 with Shift)</li><li>Enter on a topic: zoom to it</li><li>Delete: remove the selected topic with confirmation</li><li>0: fit all · Escape: deselect</li><li>Ctrl/Cmd + Z: undo · Ctrl/Cmd + Shift + Z or Y: redo</li></ul>');return;}
  if(action==='fit'){selectTopic(null);canvas.fit();return;}
  if(action==='zoom-in'||action==='zoom-out'){canvas.zoom(action==='zoom-in'?1.25:.8);return;}
  if(action==='zoom-topic'&&topic){canvas.toTopic(topic.id);return;}
  if(action==='undo'||action==='redo'){replaceHistory(action==='redo');return;}
  if(action==='add'||action==='add-child'||action==='duplicate-topic'){
    let created;change(d=>{created=action==='duplicate-topic'?duplicateTopic(d,selected):addTopic(d,action==='add-child'?selected:null);if(created)selected=created.id;});
    if(created){if(!mobile.matches){right=true;renderEditor(false);}canvas.fit();toast(action==='duplicate-topic'?'Topic duplicated.':'Topic added.');}return;
  }
  if(action==='delete-topic'){deleteSelection();return;}
  if(action==='do-delete-topic'){dialog.close();change(d=>{deleteTopic(d,selected);selected=null;});toast('Topic deleted.');return;}
  if(action==='order-select'){selectTopic(id);canvas.toTopic(id);if(mobile.matches&&left)togglePanel('left');return;}
  if(action==='order-up'||action==='order-down'){change(d=>{const i=d.order.indexOf(id),j=i+(action==='order-up'?-1:1);if(j>=0&&j<d.order.length)[d.order[i],d.order[j]]=[d.order[j],d.order[i]];});return;}
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b){Promise.resolve(handle(b.dataset.action,b)).catch(err=>toast(err.message||'Something went wrong.'));return;}if(lib.menu&&!e.target.closest('.card-menu')){lib.menu=null;libraryResults(root,items(),lib);}});
document.addEventListener('submit',e=>{
  if(e.target.id.startsWith('ai-')&&dialog.contains(e.target)){e.preventDefault();void ai?.submit(e.target);return;}
  if(e.target.id==='brand-kit-form'&&p){
    e.preventDefault();const fd=new FormData(e.target);
    const kit={logoDataUrl:p.brand?.logoDataUrl||loadBrandKit().logoDataUrl||'',fontKey:fd.get('fontKey'),palette:[fd.get('c0'),fd.get('c1'),fd.get('c2'),fd.get('c3')]};
    if(fd.get('saveDefault'))saveBrandKit(kit);
    change(d=>{d.brand=kit;});dialog.close();toast('Brand Kit applied.');return;
  }
  if(e.target.id==='motion-form'&&p){
    e.preventDefault();const fd=new FormData(e.target);
    change(d=>{d.motion={style:fd.get('style'),durationMs:Number(fd.get('durationMs')),paceSeconds:Math.max(0,Number(fd.get('paceSeconds'))||0)};});
    dialog.close();toast('Motion settings saved.');return;
  }
  if(e.target.id==='save-tpl-form'&&p){
    e.preventDefault();const fd=new FormData(e.target);
    saveCustomTemplate(p,{category:fd.get('category'),scope:fd.get('scope'),blurb:fd.get('blurb')});
    dialog.close();toast('Saved as reusable template.');return;
  }
  if(e.target.id==='chart-form'&&p&&selected){
    e.preventDefault();const fd=new FormData(e.target);
    const pairs=String(fd.get('data')).split(',').map(s=>s.trim()).filter(Boolean);
    const labels=[],values=[];
    for(const pair of pairs){const [l,v]=pair.split(':');labels.push((l||'Item').trim());values.push(Number(v)||0);}
    change(d=>{const t=d.topics.find(x=>x.id===selected);if(t)t.visual={kind:'chart',chart:{title:fd.get('title'),type:fd.get('type'),labels,values}};});
    dialog.close();toast('Chart placed on topic.');return;
  }
  if(e.target.id==='map-form'&&p&&selected){
    e.preventDefault();const fd=new FormData(e.target);
    const markers=String(fd.get('markers')).split('\n').map(l=>l.trim()).filter(Boolean).map(line=>{
      const [label,x,y,value]=line.split(',').map(s=>s.trim());
      return {label:label||'Pin',x:Math.max(5,Math.min(95,Number(x)||50)),y:Math.max(10,Math.min(90,Number(y)||50)),value:value||''};
    });
    change(d=>{const t=d.topics.find(x=>x.id===selected);if(t)t.visual={kind:'map',map:{title:fd.get('title'),markers}};});
    dialog.close();toast('Map placed on topic.');return;
  }
  if(e.target.id==='activity-form'&&p){
    e.preventDefault();const fd=new FormData(e.target),type=fd.get('type');
    const options=String(fd.get('options')||'').split('\n').map(s=>s.trim()).filter(Boolean);
    const act={id:uid(),topicId:fd.get('topicId')||null,type,question:fd.get('question'),options:options.length?options:['Option A','Option B'],correctIndex:Math.max(0,(Number(fd.get('correct'))||1)-1),status:'live',responses:[]};
    change(d=>{d.activities=d.activities||[];d.activities.push(act);});
    dialog.close();toast('Live activity added.');return;
  }
  if(e.target.id==='relay-form'){e.preventDefault();saveRelay(new FormData(e.target).get('relay'));toast('Relay URL saved.');return;}
  if(e.target.id==='comment-form'&&p){
    e.preventDefault();const fd=new FormData(e.target);
    change(d=>{d.comments=d.comments||[];d.comments.unshift({id:uid(),topicId:fd.get('topicId')||null,author:fd.get('author')||'Presenter',text:fd.get('text'),created:now(),resolved:false});});
    const topic=p.topics.find(t=>t.id===selected);const {title:ct,body,foot}=commentsDialog(p,topic);show(ct,body,foot);return;
  }
  if(e.target.id==='access-form'&&p){
    e.preventDefault();const fd=new FormData(e.target);
    change(d=>{d.access={mode:fd.get('mode'),passcode:fd.get('passcode').trim(),allowComments:Boolean(fd.get('allowComments'))};});
    dialog.close();toast('Access settings saved.');return;
  }
  if(e.target.id!=='rename-form')return;e.preventDefault();const doc=items().find(x=>x.id===e.target.dataset.id),name=new FormData(e.target).get('title').trim();if(!name){toast('Enter a presentation title.');return;}doc.title=name;touch(doc);dialog.close();library();toast('Presentation renamed.');
});
let fieldSession=null;
const textFields=new Set(['p-title','p-subtitle','t-title','t-details','t-notes']);
root.addEventListener('focusout',e=>{if(fieldSession===e.target)fieldSession=null;});
root.addEventListener('input',e=>{
  const target=e.target;
  if(target.id==='library-search'){lib.search=target.value;lib.menu=null;libraryResults(root,items(),lib);return;}
  const key=target.dataset.field;if(!textFields.has(key)||stage!=='editor'||e.isComposing)return;
  const prop=key.slice(2),value=target.value,record=key.startsWith('p-')?p:p.topics.find(t=>t.id===selected);
  if(!record||record[prop]===value||prop==='title'&&!value.trim())return;
  if(fieldSession!==target){fieldSession=target;history.record(p);}
  record[prop]=value;touch(p);
  root.querySelector('[data-action="undo"]').disabled=false;root.querySelector('[data-action="redo"]').disabled=true;
  if(key==='p-title')for(const title of root.querySelectorAll('[data-field="p-title"]')){if(title!==target)title.value=value;}
  if(key==='t-title'){
    const row=root.querySelector(`.order-line:has([data-id="${selected}"])`);
    const select=row?.querySelector('.order-select');
    if(select){select.querySelector('span:last-child').textContent=value;select.setAttribute('aria-label',`Select ${value}`);}
    for(const dir of ['up','down']){const arrow=row?.querySelector(`[data-action="order-${dir}"]`);if(arrow){arrow.title=`Move ${value} ${dir}`;arrow.setAttribute('aria-label',arrow.title);}}
  }
  if(prop!=='notes')canvas.draw(selected);
});
root.addEventListener('change',e=>{
  if(e.target.id==='library-sort'){lib.sort=e.target.value;libraryResults(root,items(),lib);return;}
  const key=e.target.dataset.field;if(!key||stage!=='editor'||e.target.closest('dialog'))return;
  const value=e.target.value;if(key.endsWith('-title')&&!value.trim()){e.target.value=key==='p-title'?p.title:p.topics.find(t=>t.id===selected)?.title||'';toast('A title is required.');return;}
  if(textFields.has(key)){e.target.dispatchEvent(new Event('input',{bubbles:true}));return;}
  change(d=>{const prop=key.slice(2);if(key.startsWith('p-'))d[prop]=value;else{const t=d.topics.find(x=>x.id===selected);if(!t)return;if(prop==='x'||prop==='y'){moveTopic(d,t.id,prop==='x'?Number(value):t.x,prop==='y'?Number(value):t.y);}else t[prop]=value;}});
});
dialog.addEventListener('input',e=>{
  if(e.target.id==='media-search'){mediaState.q=e.target.value;const {body,foot}=mediaLibraryDialog(mediaState.q,mediaState.kind);show('Media Library',body,foot);dialog.querySelector('#media-search')?.focus();return;}
  const adj=e.target.dataset.imgAdj;
  if(adj&&imgEditState){imgEditState[adj]=Number(e.target.value);renderEditedCanvas(dialog.querySelector('#img-edit-canvas'),imgEditState.src,imgEditState);}
});
dialog.addEventListener('change',e=>{
  if(e.target.id==='brand-logo-input'&&p){
    const f=e.target.files[0];if(!f)return;
    const r=new FileReader();r.onload=()=>{change(d=>{d.brand=d.brand||{};d.brand.logoDataUrl=String(r.result);});const {body,foot}=brandKitDialog(p);show('Brand Kit',body,foot);};r.readAsDataURL(f);
  }
});
importInput.addEventListener('change',async()=>{const f=importInput.files[0];importInput.value='';if(!f)return;
  try{
    if(f.name.toLowerCase().endsWith('.json')){
      if(f.size>LIMIT.import)throw new Error('Presentation files must be 2 MB or smaller.');
      const doc=decodePresentation(await f.text());
      if(readOnly){startPresent(doc);return;}
      addDocument(clonePresentation(doc,{files:false}));toast('Presentation imported.');
      return;
    }
    toast(`Importing ${f.name}…`);
    const {doc,summary,attachOriginal}=await importDocumentFile(f);
    if(attachOriginal&&doc.topics[0]){
      const meta=fileMetadata(f);await putFile(meta,f.slice(0,f.size,meta.type));doc.topics[0].file=meta;
    }
    if(dialog.open)dialog.close();
    if(readOnly){startPresent(doc);return;}
    addDocument(doc);toast(summary||'Document imported.');
  }catch(e){show('Could not import file',`<p>${esc(e.message)}</p>`,button('OK','check','dismiss','primary'));}
});
fileInput.addEventListener('change',async()=>{const file=fileInput.files[0],target=attachTarget;fileInput.value='';if(!file||!p||p.id!==target?.p)return;
  try{const meta=fileMetadata(file),doc=p,id=target.t,t=doc.topics.find(x=>x.id===id);if(!t)return;const previous=t.file;await putFile(meta,file.slice(0,file.size,meta.type));if(p!==doc||!doc.topics.includes(t))return;
    change(()=>t.file=meta);if(previous&&!items().some(d=>d.topics.some(x=>x.file?.id===previous.id))){await removeFile(previous.id);invalidateFileURL(previous.id);}showFiles(id);toast('Attachment saved on this device.');
  }catch(e){show('Could not add attachment',`<p>${esc(file.size>LIMIT.file?'Choose a file that is 100 MB or smaller.':e.message)}</p>`,button('OK','check','dismiss','primary'));}
});
addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229)return;
  const editing=e.target.matches?.('input,textarea,select,[contenteditable]');
  if(dialog.open)return;
  if(stage==='library'&&e.key==='Escape'&&lib.menu){const id=lib.menu;lib.menu=null;libraryResults(root,items(),lib);root.querySelector(`[data-action="menu"][data-id="${id}"]`)?.focus();return;}
  if(stage==='present'){
    fullscreen.reveal();
    if(e.key==='Escape'){e.preventDefault();fullscreen.active?toggleFullscreen():exitPresent();return;}
    if(e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('audio,video'))return;
    const key=e.key.toLowerCase();
    if(key==='f'||(key==='p'&&presenter)){e.preventDefault();if(!e.repeat)(key==='f'?toggleFullscreen:togglePresenter)();return;}
    if(e.key===' '&&e.target.closest?.('button,a'))return;
    if(e.target.closest?.('.present-details')&&['ArrowDown','ArrowUp','PageDown','PageUp',' ','Home','End'].includes(e.key))return;
    if(['ArrowRight','ArrowDown',' ','PageDown','ArrowLeft','ArrowUp','PageUp','Home','End'].includes(e.key)){e.preventDefault();presentAt(e.key==='Home'?-1:e.key==='End'?p.order.length-1:step+(['ArrowRight','ArrowDown',' ','PageDown'].includes(e.key)?1:-1));}return;
  }
  if(stage!=='editor')return;
  if(e.key==='Escape'&&mobile.matches&&(left||right)){e.preventDefault();togglePanel(left?'left':'right');return;}
  if(editing){if(e.key==='Enter'&&e.target.matches('input:not([type=color])'))e.target.blur();return;}
  const key=e.key.toLowerCase();
  if((e.ctrlKey||e.metaKey)&&['z','y'].includes(key)){e.preventDefault();replaceHistory(key==='y'||e.shiftKey);return;}
  const t=p.topics.find(x=>x.id===selected),d=e.shiftKey?50:10;
  if(e.key===' '){canvas.space=true;if(!e.target.closest?.('button'))e.preventDefault();}
  if(e.key==='Escape'){selectTopic(null);return;}
  if(e.key==='0'){canvas.fit();return;}
  if(e.key==='Enter'&&e.target.dataset.topic){e.preventDefault();selectTopic(e.target.dataset.topic);canvas.toTopic(e.target.dataset.topic);return;}
  if(t&&e.key==='Delete'){e.preventDefault();deleteSelection();return;}
  if(t&&e.target.closest?.('.canvas')&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();change(doc=>moveTopic(doc,t.id,t.x+(e.key==='ArrowLeft'?-d:e.key==='ArrowRight'?d:0),t.y+(e.key==='ArrowUp'?-d:e.key==='ArrowDown'?d:0)));}
});
addEventListener('keyup',e=>{if(canvas&&e.key===' ')canvas.space=false;});
addEventListener('blur',()=>{if(canvas)canvas.space=false;});
mobile.addEventListener('change',e=>{if(stage==='editor'){left=right=!e.matches;renderEditor(false);canvas.fit(false);}});
if(presenterId!==null){stage='presenter';mountPresenter(root,presenterId,false);}
else if(remoteId!==null){stage='presenter';mountPresenter(root,remoteId,true);}
else if(joinId!==null){stage='join';mountParticipantView(root,joinId);}
else if(readOnly){
  viewerLanding();
  if(sharedToken!==null)loadSharedDeck(sharedToken).then(({document:doc,qr})=>{sharedDeck=doc;sharedQR=qr;trackFrame=viewEvents(sharedToken,doc.order.length);startPresent(doc);}).catch(e=>viewerLanding(e.message));
  else if(location.hash.startsWith('#view=')){try{const raw=decodeURIComponent(location.hash.slice(6));startPresent(decodePresentation(raw));}catch{toast('The viewing link is not a valid presentation.');}}
}else{
  library();
  if(openingShared){
    window.history.replaceState(null,'',dashboardURL());
    loadSharedDeck(sharedToken,{includeQR:false}).then(({document:doc})=>{
      show('Open an editable copy?',`<p>Add a copy of “${esc(doc.title)}” to your library. Your changes won’t affect the shared presentation.</p>`,button('Add to library','copy','confirm-open-shared','primary'));
      pendingShared=doc;
    }).catch(e=>toast(e.message));
  }else if(params.get('tab')==='templates'){lib.view='templates';library();}
}
