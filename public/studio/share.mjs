import {validatePresentation} from './model.mjs';
import {button,esc,icon} from './ui.mjs';

export function createShareLink(online,doc){
  const p={...doc,topics:doc.topics.map(t=>({...t,notes:'',file:null}))};
  online.ensureKey();
  return online.req('share-create',{method:'POST',body:{p,base:new URL('./',location.href).href}});
}

export async function loadSharedDeck(token){
  const url=new URL('./api/online?op=share-load',location.href);
  const res=await fetch(url,{headers:{'X-Canvas-Share':token},cache:'no-store',redirect:'error'}).catch(()=>null);
  if(!res?.ok)throw new Error(res?.status===404?'This share link is invalid or no longer available.':'The shared presentation could not load. Try refreshing this page.');
  try{return validatePresentation((await res.json()).document);}
  catch{throw new Error('This share link does not contain a valid presentation.');}
}

export function shareDialog(result){
  const options=`${button('Copy JSON','copy','copy-json')}${button('Download file','download','export')}`;
  if(!result)return {
    body:'<p>Create an online snapshot anyone with the link can play. Speaker notes and attachments stay private. Edits you make later won’t change this snapshot.</p><p role="status" data-share-status></p>',
    foot:`${options}${button('Create share link','share','share-create','primary')}`,
  };
  const {url,qr}=result;
  return {
    body:`<p>Anyone with this link can play this read-only snapshot.</p><label class="field" for="share-url">Share link<input id="share-url" type="url" readonly value="${esc(url)}"></label><img class="share-qr" src="${esc(qr)}" width="200" height="200" alt="QR code for the read-only presentation"><p role="status" data-share-status></p>`,
    foot:`${options}<a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('play')}Open read-only viewer</a>${button('Copy link','copy','share-copy','primary')}`,
  };
}
