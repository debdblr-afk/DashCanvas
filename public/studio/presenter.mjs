import {uid} from './model.mjs';
import {button,esc,themeStyle} from './ui.mjs';
import {dashboardURL} from './routes.mjs';
import {qrSVG} from './qr.mjs';

const channelName=id=>`canvas-studio:presenter:${id}`;
const clock=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit',second:'2-digit'});
const elapsed=ms=>{
  const seconds=Math.floor(Math.max(0,ms)/1000);
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
};

export class PresenterSession {
  started=Date.now();
  constructor(getState,move,onClose){this.getState=getState;this.move=move;this.onClose=onClose;}
  toggle(){
    if(this.channel){this.close();return false;}
    if(!('BroadcastChannel' in window))throw new Error('Presenter view is not supported in this browser.');
    const id=uid(),url=dashboardURL();
    url.searchParams.set('presenter',id);
    this.id=id;
    this.channel=new BroadcastChannel(channelName(id));
    this.channel.onmessage=({data})=>{
      if(data?.type==='ready')this.publish();
      if(data?.type==='move'&&(data.delta===1||data.delta===-1||data.step!==undefined))this.move(data.delta??0,data.step);
    };
    this.popup=window.open(url,'_blank','popup,width=1060,height=780');
    if(!this.popup){this.close();throw new Error('Allow pop-ups to open Presenter view.');}
    this.watch=setInterval(()=>{if(this.popup?.closed)this.close();},500);
    return true;
  }
  publish(){if(this.channel)this.channel.postMessage({type:'state',id:this.id,started:this.started,...this.getState()});}
  close(){
    this.channel?.close();this.channel=null;
    this.popup?.close();this.popup=null;
    clearInterval(this.watch);this.onClose();
  }
}

export function mountPresenter(root,id,isRemote=false){
  document.title=(isRemote?'Phone Remote':'Presenter view')+' · DashCanvas';
  const rUrl=dashboardURL();rUrl.searchParams.set('remote',id);
  root.innerHTML=`<main class="presenter-mode ${isRemote?'is-remote':''}"><header class="presenter-head"><div><p class="eyebrow">${isRemote?'Phone Presenter Remote':'Presenter view'}</p><h1>Waiting for presentation</h1></div><dl class="presenter-clock"><div><dt class="eyebrow">Elapsed</dt><dd><time id="elapsed">00:00:00</time></dd></div><div><dt class="eyebrow">Timer</dt><dd><time id="countdown">00:00</time> <button type="button" class="btn icon-only ghost" data-action="timer-toggle" title="Start/pause 5m timer">▶</button> <button type="button" class="btn icon-only ghost" data-action="timer-reset" title="Reset timer">↺</button></dd></div><div><dt class="eyebrow">Local time</dt><dd><time id="wall-clock"></time></dd></div></dl></header><div class="presenter-frames"><section class="presenter-panel" aria-labelledby="notes-title"><div class="row spread"><p class="eyebrow" id="notes-title">Speaker notes</p><div class="row"><button type="button" class="btn ghost" data-action="notes-smaller">A-</button><button type="button" class="btn ghost" data-action="notes-larger">A+</button></div></div><h2 id="current-frame">Overview</h2><p class="presenter-text" id="speaker-notes">Waiting for the audience window.</p></section><section class="presenter-panel next-frame" aria-label="Next frame"><p class="eyebrow">Upcoming cue</p><h2 id="upcoming-frame">—</h2><p class="presenter-text" id="upcoming-details"></p>${isRemote?'':`<details class="remote-qr-box"><summary class="eyebrow" style="cursor:pointer">Phone remote QR</summary><p class="muted" style="font-size:11px;margin:6px 0">Open on another tab or configure relay for phone control.</p>${qrSVG(rUrl.href,130)}<p><a href="${esc(rUrl.href)}" target="_blank" rel="noopener">Open remote view ↗</a></p></details>`}</section></div><nav class="present-nav presenter-controls" aria-label="Presentation controls">${button('Previous','left','presenter-prev','','disabled')}${button('Overview','fit','presenter-overview')}${button('Next','right','presenter-next','','disabled')}<span class="present-counter" role="status"></span>${isRemote?'':button('Close presenter view','close','presenter-close','ghost','aria-keyshortcuts="P"')}</nav></main>`;
  const find=s=>root.querySelector(s),prev=find('[data-action="presenter-prev"]'),next=find('[data-action="presenter-next"]');
  const channel='BroadcastChannel' in window&&/^[a-f0-9-]{36}$/.test(id)?new BroadcastChannel(channelName(id)):null;
  let started=null,noteSize=16,cdSec=300,cdRunning=false;
  const showTime=()=>{
    const now=new Date();
    find('#wall-clock').textContent=clock.format(now);
    if(started!==null)find('#elapsed').textContent=elapsed(now-started);
    if(cdRunning&&cdSec>0)cdSec--;
    find('#countdown').textContent=`${String(Math.floor(cdSec/60)).padStart(2,'0')}:${String(cdSec%60).padStart(2,'0')}`;
  };
  if(channel){
    channel.onmessage=({data})=>{
      if(data?.type!=='state')return;
      const {title,theme,current,upcoming,step,total}=data;
      started=data.started;showTime();
      find('h1').textContent=title;
      find('.next-frame').style.cssText=themeStyle(theme);
      find('#current-frame').textContent=current?.title??'Overview';
      find('#speaker-notes').textContent=current?.notes||'No notes for this frame.';
      find('#upcoming-frame').textContent=upcoming?.title??'End of presentation';
      find('#upcoming-details').textContent=upcoming?.details??'';
      find('.present-counter').textContent=`${step+1} / ${total}`;
      prev.disabled=step<0;next.disabled=step>=total-1;
    };
    channel.postMessage({type:'ready'});
  }else find('#speaker-notes').textContent='Open Presenter view from an active presentation.';
  showTime();
  const timer=setInterval(showTime,1000);
  const move=(delta,step)=>channel?.postMessage({type:'move',delta,step});
  prev.addEventListener('click',()=>move(-1));
  next.addEventListener('click',()=>move(1));
  find('[data-action="presenter-overview"]').addEventListener('click',()=>move(0,-1));
  find('[data-action="timer-toggle"]').addEventListener('click',e=>{cdRunning=!cdRunning;e.currentTarget.textContent=cdRunning?'⏸':'▶';});
  find('[data-action="timer-reset"]').addEventListener('click',()=>{cdSec=300;cdRunning=false;find('[data-action="timer-toggle"]').textContent='▶';showTime();});
  find('[data-action="notes-smaller"]').addEventListener('click',()=>{noteSize=Math.max(12,noteSize-2);find('#speaker-notes').style.fontSize=`${noteSize}px`;});
  find('[data-action="notes-larger"]').addEventListener('click',()=>{noteSize=Math.min(28,noteSize+2);find('#speaker-notes').style.fontSize=`${noteSize}px`;});
  find('[data-action="presenter-close"]')?.addEventListener('click',()=>window.close());
  addEventListener('keydown',e=>{
    if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key.toLowerCase()==='p'&&!e.repeat&&!isRemote){e.preventDefault();window.close();}
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','PageUp','PageDown'].includes(e.key)){
      e.preventDefault();move(['ArrowRight','ArrowDown','PageDown'].includes(e.key)?1:-1);
    }
  });
  addEventListener('pagehide',e=>{if(!e.persisted){channel?.close();clearInterval(timer);}},{once:false});
}
