import {encodePresentation,validatePresentation} from './model.mjs';
import {button,esc,icon} from './ui.mjs';
import {apiURL,dashboardURL} from './routes.mjs';
import {qrSVG} from './qr.mjs';

export function createStaticShareLink(doc){
  const stripped={...doc,topics:doc.topics.map(t=>({...t,notes:'',file:null}))};
  const encoded=encodeURIComponent(encodePresentation(stripped));
  const url=dashboardURL();
  url.hash=`view=${encoded}`;
  return {url:url.href,qrSvg:qrSVG(url.href,200)};
}

export function createShareLink(online,doc){
  const p={...doc,topics:doc.topics.map(t=>({...t,notes:'',file:null}))};
  online.ensureKey();
  return online.req('share-create',{method:'POST',body:{p,base:dashboardURL().href}});
}

export async function loadSharedDeck(token,{includeQR=true}={}){
  const url=apiURL('online');url.searchParams.set('op','share-load');
  if(includeQR)url.searchParams.set('base',dashboardURL().href);
  const res=await fetch(url,{headers:{'X-Canvas-Share':token},cache:'no-store',redirect:'error'}).catch(()=>null);
  if(!res?.ok)throw new Error(res?.status===404?'This share link is invalid or no longer available.':'The shared presentation could not load. Try refreshing this page.');
  try{
    const {document,qr}=await res.json();
    return {document:validatePresentation(document),qr:typeof qr==='string'&&/^data:image\/png;base64,[\w+/]+=*$/.test(qr)?qr:null};
  }catch{throw new Error('This share link does not contain a valid presentation.');}
}

export function viewEvents(token,total){
  const url=apiURL('online');url.searchParams.set('op','view-event');
  const frames=new Set();let pending=Promise.resolve();
  const send=(event,frame)=>{pending=pending.then(()=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-Canvas-Share':token},body:JSON.stringify({event,frame}),keepalive:true,redirect:'error'})).catch(()=>{});};
  send('opened');
  return index=>{
    if(!Number.isInteger(index)||index<0||index>=total||frames.has(index))return;
    frames.add(index);send('frame_reached',index+1);
    if(frames.size===total)send('completed');
  };
}

export function shareDialog(result){
  const options=`${button('Copy JSON','copy','copy-json')}${button('Download JSON','download','export-json')}`;
  if(!result)return {
    body:'<p>Create a read-only share link with QR code. Speaker notes and local attachments stay private. Edits you make later won’t change this snapshot.</p><p role="status" data-share-status></p>',
    foot:`${options}${button('Create static link & QR','share','share-static','primary')}`
  };
  const {url,qr,qrSvg}=result;
  const qrHtml=qrSvg?qrSvg:qr?`<img class="share-qr" src="${esc(qr)}" width="200" height="200" alt="QR code for the read-only presentation">`:'';
  return {
    body:`<p>Anyone with this link can play this read-only snapshot.</p><label class="field" for="share-url">Share link<input id="share-url" type="url" readonly value="${esc(url)}"></label>${qrHtml}<p role="status" data-share-status></p>`,
    foot:`${options}<a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('play')}Open read-only viewer</a>${button('Copy link','copy','share-copy','primary')}`
  };
}
