import {MOTION_STYLES,clamp,moveTopic} from './model.mjs';
import {esc} from './ui.mjs';
import {fileURL} from './storage.mjs';
import {aiBadge} from './ai.mjs';
import {brandStyle} from './brand.mjs';
import {renderChartSVG,renderMapSVG} from './charts.mjs';
const rectHeight=(p,t)=>p.theme==='Dark circles'?t.width:t.height;
function topicVisualHTML(v){
  if(!v)return '';
  if(v.kind==='chart'&&v.chart)return `<div class="topic-visual">${renderChartSVG(v.chart)}</div>`;
  if(v.kind==='map'&&v.map)return `<div class="topic-visual">${renderMapSVG(v.map)}</div>`;
  if(v.dataUrl)return `<img class="topic-media" src="${esc(v.dataUrl)}" alt="${esc(v.alt||v.name||'')}">`;
  if(v.svg)return `<span class="topic-visual-svg">${v.svg}</span>`;
  return '';
}
export class Canvas {
  camera={x:0,y:0,s:.5}; pointers=new Map(); ac=new AbortController(); focused=null; gesture=null; space=false;
  constructor(el,p,callbacks={},present=false,readOnly=false){
    this.el=el;this.world=el.querySelector('.world');this.p=p;this.callbacks=callbacks;this.present=present;this.readOnly=readOnly;
    const signal=this.ac.signal;
    el.addEventListener('wheel',e=>{if(this.present)return;e.preventDefault();this.zoom(Math.exp(-e.deltaY*(e.deltaMode===1?.035:.0017)),e.clientX,e.clientY);},{passive:false,signal});
    el.addEventListener('pointerdown',e=>this.down(e),{signal});el.addEventListener('pointermove',e=>this.move(e),{signal});
    for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,e=>this.up(e),{signal});
    el.addEventListener('click',e=>{const card=e.target.closest('.topic');if(this.suppress||!card)return;this.present?callbacks.jump?.(card.dataset.topic):callbacks.select?.(card.dataset.topic);},{signal});
    el.addEventListener('dblclick',e=>{const card=e.target.closest('.topic');if(card&&!this.present)this.toTopic(card.dataset.topic,true);},{signal});
    el.addEventListener('focusin',e=>{
      const card=e.target.closest('.topic');if(!card?.matches(':focus-visible'))return;
      const rect=card.getBoundingClientRect(),area=el.getBoundingClientRect();
      if(rect.left<area.left||rect.top<area.top||rect.right>area.right||rect.bottom>area.bottom)this.toTopic(card.dataset.topic,false);
    },{signal});
    this.observer=new ResizeObserver(()=>{if(!el.clientWidth||!el.clientHeight)return;if(!this.initialized||(this.present&&(el.clientWidth!==this.viewport?.[0]||el.clientHeight!==this.viewport?.[1]))){this.initialized=true;this.focused?this.toTopic(this.focused,false):this.fit(false);}});
    this.observer.observe(el);
  }
  destroy(){this.ac.abort();this.observer.disconnect();}
  draw(selected=null,focus=this.focused){
    const p=this.p,active=document.activeElement?.closest?.('.topic'),focusId=active?.dataset.topic;
    this.el.style.cssText=brandStyle(p);this.el.classList.toggle('dark-canvas',p.theme==='Dark circles');
    const ordered=p.order.map(id=>p.topics.find(t=>t.id===id)).filter(Boolean),main=ordered.filter(t=>!t.parentId);
    const hidden=p.theme==='Dark circles'&&this.present&&p.topics.find(t=>t.id===focus)?.parentId;
    const line=(a,b)=>{const forward=b.x>=a.x,x=a.x+(forward?a.width:0),tx=b.x+(forward?0:b.width),y=a.y+rectHeight(p,a)/2,ty=b.y+rectHeight(p,b)/2,delta=Math.max(70,Math.abs(tx-x)*.55)*(forward?1:-1);return `M${x} ${y} C${x+delta} ${y} ${tx-delta} ${ty} ${tx} ${ty}`;};
    const heading=this.el.classList.contains('demo-canvas')?'h2':'h1';
    const logoImg=p.brand?.logoDataUrl?`<img class="canvas-brand-logo" src="${esc(p.brand.logoDataUrl)}" alt="Brand logo">`:'';
    this.world.innerHTML=`<div class="canvas-intro" ${hidden?'hidden':''}>${logoImg}<div class="eyebrow">Presentation overview</div><${heading} class="canvas-heading">${esc(p.title)}</${heading}><p>${esc(p.subtitle)}</p></div><svg class="canvas-lines" aria-hidden="true" ${hidden?'hidden':''}><path class="connections" d="${main.slice(1).map((b,i)=>line(main[i],b)).join(' ')}" fill="none" stroke="var(--canvas-accent)" stroke-opacity=".54" stroke-width="3" stroke-dasharray="9 11"/></svg>${[...main,...ordered.filter(t=>t.parentId)].map(t=>{
      const current=this.present&&t.id===focus;
      const attachment=t.file&&!this.readOnly&&!current?t.file:null;
      const vis=!current?topicVisualHTML(t.visual):'';
      return `<button class="topic ${t.parentId?'child':''} ${t.id===selected?'selected':''} ${current?'current-frame':''}" data-topic="${t.id}" aria-label="${esc(t.title)}${!this.present&&t.aiGenerated?', AI-generated frame':''}" ${current?'aria-current="step"':this.present&&focus?'tabindex="-1"':''} ${hidden&&!current?'hidden':''} style="left:${t.x}px;top:${t.y}px;width:${t.width}px;height:${t.height}px;${t.colour?`border-color:${t.colour}`:''}"><span class="topic-badge">${String(p.order.indexOf(t.id)+1).padStart(2,'0')}</span>${!this.present&&t.aiGenerated?aiBadge():''}<h2>${esc(t.title)}</h2>${t.details&&(!current||this.el.classList.contains('demo-canvas'))?`<p>${esc(t.details)}</p>`:''}${vis}${attachment?attachment.type.startsWith('image/')?`<img class="topic-media" data-blob="${attachment.id}" alt="${esc(attachment.name)}" hidden>`:`<span class="topic-file">${esc(attachment.name)}</span>`:''}</button>`;
    }).join('')}`;
    const intro=this.world.querySelector('.canvas-intro');
    intro.style.top=`${Math.min(67,Math.min(...p.topics.map(t=>t.y))-intro.offsetHeight-24)}px`;
    this.loadImages();if(focusId)(this.world.querySelector(`[data-topic="${this.present&&focus?focus:focusId}"]`))?.focus({preventScroll:true});
  }
  loadImages(){for(const image of this.world.querySelectorAll('img[data-blob]'))fileURL(image.dataset.blob).then(url=>{if(url&&image.isConnected){image.src=url;image.hidden=false;}});}
  apply(fly=false){
    const m=this.p?.motion||{durationMs:560,style:'glide'};
    const topic=this.focused?this.p?.topics?.find(t=>t.id===this.focused):null;
    const ms=topic?.transition?.durationMs??m.durationMs??560;
    const ease=MOTION_STYLES[topic?.transition?.style||m.style||'glide']||MOTION_STYLES.glide;
    this.world.style.transition=fly&&!matchMedia('(prefers-reduced-motion: reduce)').matches?`transform ${ms}ms ${ease}`:'none';
    const {x,y,s}=this.camera;this.world.style.transform=`translate(${x}px, ${y}px) scale(${s})`;const value=this.el.querySelector('.zoom-value');if(value)value.textContent=`${Math.round(s*100)}%`;
  }
  fit(fly=true){
    this.focused=null;
    const p=this.p;const intro=this.world.querySelector('.canvas-intro');
    const introWidth=Math.min(1250,Math.max(400,intro?.offsetWidth||0)),introTop=intro?.offsetTop??67;
    const x0=Math.min(77,...p.topics.map(t=>t.x)),y0=Math.min(introTop-15,...p.topics.map(t=>t.y));
    const x1=Math.max(95+introWidth,...p.topics.map(t=>t.x+t.width)),y1=Math.max(260,introTop+(intro?.offsetHeight||0),...p.topics.map(t=>t.y+rectHeight(p,t)));
    const w=this.el.clientWidth,h=this.el.clientHeight,pad=Math.min(35,w*.09,h*.08),s=clamp(Math.min((w-pad*2)/(x1-x0),(h-pad*2)/(y1-y0),1.45),.08,3.2);
    this.viewport=[w,h];this.camera={x:(w-(x0+x1)*s)/2,y:(h-(y0+y1)*s)/2,s};this.apply(fly);
  }
  toTopic(id,fly=true){
    const t=this.p.topics.find(t=>t.id===id);if(!t)return;
    this.focused=id;const w=this.el.clientWidth,h=this.el.clientHeight;
    if(!this.present){const s=clamp(Math.min((w-32)/t.width,(h-32)/rectHeight(this.p,t),2.25),.08,3.2);this.camera={s,x:w/2-(t.x+t.width/2)*s,y:h/2-(t.y+rectHeight(this.p,t)/2)*s};this.apply(fly);return;}
    this.viewport=[w,h];
    const s=clamp(Math.min((w-30)/t.width,(h-30)/rectHeight(this.p,t),2.25),.08,3.2);
    this.camera={s,x:w/2-(t.x+t.width/2)*s,y:h/2-(t.y+rectHeight(this.p,t)/2)*s};this.apply(fly);
  }
  zoom(factor,x,y){const r=this.el.getBoundingClientRect(),px=x===undefined?r.width/2:x-r.left,py=y===undefined?r.height/2:y-r.top;
    const s=clamp(this.camera.s*factor,.08,3.2),ratio=s/this.camera.s;this.camera={s,x:px-(px-this.camera.x)*ratio,y:py-(py-this.camera.y)*ratio};this.apply();}
  down(e){
    if(e.button>0||e.target.closest('.canvas-controls')||(this.present&&e.pointerType==='mouse'))return;
    this.pointers.set(e.pointerId,[e.clientX,e.clientY]);
    if(this.pointers.size===2){const [a,b]=this.pointers.values();if(this.gesture?.moved&&this.gesture.before)this.callbacks.commit?.(this.gesture.before);this.gesture={distance:Math.hypot(a[0]-b[0],a[1]-b[1]),mid:[(a[0]+b[0])/2,(a[1]+b[1])/2],moved:true};return;}
    const card=e.target.closest('.topic'),t=card&&!this.space&&!this.present?this.p.topics.find(t=>t.id===card.dataset.topic):null;
    this.gesture={start:[e.clientX,e.clientY],pointer:e.pointerId,t,card,blank:!card,x:t?.x??this.camera.x,y:t?.y??this.camera.y,moved:false};
  }
  move(e){
    if(!this.pointers.has(e.pointerId)||!this.gesture)return;
    this.pointers.set(e.pointerId,[e.clientX,e.clientY]);const g=this.gesture;
    if(g.distance!==undefined&&this.pointers.size===2){const [a,b]=this.pointers.values(),d=Math.hypot(a[0]-b[0],a[1]-b[1]);const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];this.camera.x+=mid[0]-g.mid[0];this.camera.y+=mid[1]-g.mid[1];this.zoom(d/Math.max(1,g.distance),...mid);g.distance=d;g.mid=mid;return;}
    if(!g.start||g.pointer!==e.pointerId)return;const dx=e.clientX-g.start[0],dy=e.clientY-g.start[1];
    if(!g.moved&&Math.hypot(dx,dy)<4)return;
    if(!g.moved){g.moved=true;this.el.setPointerCapture(e.pointerId);this.el.classList.add('dragging');if(g.t)g.before=structuredClone(this.p);}
    if(g.t){moveTopic(this.p,g.t.id,g.x+dx/this.camera.s,g.y+dy/this.camera.s);this.draw(g.t.id);}
    else{this.camera.x=g.x+dx;this.camera.y=g.y+dy;this.apply();}
  }
  up(e){
    if(!this.pointers.delete(e.pointerId))return;
    const g=this.gesture;if(!g)return;
    if(g.distance!==undefined&&this.pointers.size)return;
    this.gesture=null;this.el.classList.remove('dragging');
    if(g.moved){this.suppress=true;setTimeout(()=>this.suppress=false,0);if(g.before){this.callbacks.commit?.(g.before);this.callbacks.select?.(g.t.id);}}
    else if(g.blank)this.callbacks.select?.(null);
  }
}
