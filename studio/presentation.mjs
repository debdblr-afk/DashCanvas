import {fileURL} from './storage.mjs';
import {esc} from './ui.mjs';
import {renderChartSVG,renderMapSVG} from './charts.mjs';
import {renderActivityCard} from './activities.mjs';

export function renderFrameDetails(panel,topic,readOnly,activities=[]){
  const file=readOnly?null:topic?.file;
  const visual=topic?.visual||null;
  const acts=(activities||[]).filter(a=>a.topicId===topic?.id||(!topic&&!a.topicId));
  panel.hidden=!topic?.details&&!file&&!visual&&!acts.length;
  if(panel.hidden){panel.replaceChildren();return;}
  let visualHtml='';
  if(visual){
    if(visual.kind==='chart'&&visual.chart)visualHtml=`<div class="present-visual">${renderChartSVG(visual.chart)}</div>`;
    else if(visual.kind==='map'&&visual.map)visualHtml=`<div class="present-visual">${renderMapSVG(visual.map)}</div>`;
    else if(visual.dataUrl)visualHtml=`<div class="present-visual"><img src="${esc(visual.dataUrl)}" alt="${esc(visual.alt||visual.name||'')}"></div>`;
    else if(visual.svg)visualHtml=`<div class="present-visual">${visual.svg}</div>`;
  }
  const actHtml=acts.map(a=>renderActivityCard(a,!readOnly)).join('');
  panel.innerHTML=`<h2 class="eyebrow">Frame details</h2>${topic?.details?`<p>${esc(topic.details)}</p>`:''}${visualHtml}${actHtml}`;
  panel.scrollTop=0;
  if(!file)return;
  const attachment=document.createElement('div');
  panel.append(attachment);
  fileURL(file.id).then(url=>{
    if(!url||!attachment.isConnected)return;
    const link=document.createElement('a');
    link.href=url;link.download=file.name;link.textContent=file.name;
    attachment.append(link);
    const kind=file.type.split('/')[0];
    if(!['image','audio','video'].includes(kind))return;
    const media=document.createElement(kind==='image'?'img':kind);
    media.src=url;
    if(kind==='image')media.alt=file.name;
    else{media.controls=true;media.preload='metadata';media.setAttribute('aria-label',file.name);}
    attachment.append(media);
  }).catch(()=>{if(attachment.isConnected)attachment.textContent='Attachment unavailable on this device.';});
}

export class FullscreenPresentation {
  events=new AbortController();
  idleTimer;
  constructor(mode){
    this.mode=mode;
    this.button=mode.querySelector('[data-action="fullscreen"]');
    this.status=mode.querySelector('[data-present-status]');
    const {signal}=this.events;
    document.addEventListener('fullscreenchange',()=>this.update(),{signal});
    mode.addEventListener('pointermove',()=>this.reveal(),{signal});
    mode.addEventListener('pointerdown',()=>this.reveal(),{signal});
    mode.addEventListener('focusin',()=>this.reveal(),{signal});
  }
  get active(){return document.fullscreenElement===this.mode;}
  update(){
    this.button.setAttribute('aria-pressed',String(this.active));
    this.button.title=this.active?'Exit fullscreen (Esc)':'Fullscreen (F)';
    if(this.active)this.mode.querySelector('.canvas').focus({preventScroll:true});
    this.reveal();
  }
  reveal(){
    clearTimeout(this.idleTimer);
    this.mode.classList.remove('chrome-idle');
    if(this.active&&matchMedia('(hover: hover) and (pointer: fine)').matches&&!matchMedia('(prefers-reduced-motion: reduce)').matches)this.idleTimer=setTimeout(()=>{
      const active=document.activeElement;
      if(active?.closest('.present-top,.present-nav')&&!active.matches(':focus-visible'))this.mode.querySelector('.canvas').focus({preventScroll:true});
      this.mode.classList.add('chrome-idle');
    },3000);
  }
  async toggle(){
    this.status.textContent='';
    try{
      if(this.active)await document.exitFullscreen();
      else if(document.fullscreenEnabled&&this.mode.requestFullscreen)await this.mode.requestFullscreen();
      else throw new Error();
    }catch{
      this.status.textContent='Fullscreen is unavailable in this window. Try opening the presentation in its own tab.';
      return false;
    }
    return true;
  }
  destroy(){
    this.events.abort();clearTimeout(this.idleTimer);
    if(this.active)document.exitFullscreen().catch(()=>{});
  }
}
