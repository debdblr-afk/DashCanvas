import {button,esc} from './ui.mjs';

export const MEDIA_ITEMS=[
  {id:'icon-rocket',kind:'icon',title:'Rocket launch',tags:['launch','growth','startup'],svg:'<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3"><path d="M38 10c8 2 14 8 16 16-8 10-18 16-28 18l-8-8c2-10 8-20 20-26z"/><circle cx="38" cy="26" r="4"/><path d="M18 36l-8 10 8 8 10-8"/></svg>'},
  {id:'icon-target',kind:'icon',title:'Target goal',tags:['goal','strategy','aim'],svg:'<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3"><circle cx="32" cy="32" r="22"/><circle cx="32" cy="32" r="13"/><circle cx="32" cy="32" r="4" fill="currentColor"/></svg>'},
  {id:'icon-lightbulb',kind:'icon',title:'Idea bulb',tags:['idea','innovation','spark'],svg:'<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3"><path d="M24 44h16M26 52h12M32 10a16 16 0 0 0-10 28c2 2 3 4 3 6h14c0-2 1-4 3-6A16 16 0 0 0 32 10z"/></svg>'},
  {id:'icon-users',kind:'icon',title:'Team collaboration',tags:['team','people','collab'],svg:'<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3"><circle cx="24" cy="24" r="7"/><circle cx="42" cy="26" r="6"/><path d="M10 48c0-7 6-12 14-12s14 5 14 12M38 38c6 0 12 4 12 10"/></svg>'},
  {id:'icon-trend',kind:'icon',title:'Growth trend',tags:['chart','metrics','up'],svg:'<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3"><path d="M10 48h44M14 42l12-12 9 7 15-17M42 20h8v8"/></svg>'},
  {id:'sticker-star',kind:'sticker',title:'Key highlight',tags:['star','badge','highlight'],svg:'<svg viewBox="0 0 120 64"><rect x="4" y="8" width="112" height="48" rx="24" fill="#d8eea3" stroke="#245c48" stroke-width="3"/><text x="60" y="38" text-anchor="middle" font-size="16" font-weight="700" fill="#183e32">KEY POINT</text></svg>'},
  {id:'sticker-new',kind:'sticker',title:'New badge',tags:['new','launch','sticker'],svg:'<svg viewBox="0 0 120 64"><rect x="10" y="10" width="100" height="44" rx="12" fill="#245c48"/><text x="60" y="38" text-anchor="middle" font-size="16" font-weight="700" fill="#d8eea3">NEW ✦</text></svg>'},
  {id:'sticker-q',kind:'sticker',title:'Discussion prompt',tags:['question','ask','workshop'],svg:'<svg viewBox="0 0 120 64"><rect x="4" y="8" width="112" height="48" rx="14" fill="#fff0e6" stroke="#a84d2f" stroke-width="3"/><text x="60" y="38" text-anchor="middle" font-size="15" font-weight="700" fill="#643e31">DISCUSS?</text></svg>'},
  {id:'gif-pulse',kind:'gif',title:'Live pulse ring',tags:['pulse','live','animated','gif'],svg:'<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="14" fill="#245c48"/><circle cx="40" cy="40" r="24" fill="none" stroke="#245c48" stroke-width="3" opacity=".5"><animate attributeName="r" values="16;34;16" dur="2s" repeatCount="indefinite"/><animate attributeName="opacity" values=".8;0;.8" dur="2s" repeatCount="indefinite"/></circle></svg>'},
  {id:'gif-orbit',kind:'gif',title:'Orbiting nodes',tags:['orbit','zoom','animated','gif'],svg:'<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="26" fill="none" stroke="#365c76" stroke-width="2" stroke-dasharray="6 6"/><circle cx="40" cy="40" r="8" fill="#365c76"/><g><circle cx="66" cy="40" r="5" fill="#a84d2f"/><animateTransform attributeName="transform" type="rotate" from="0 40 40" to="360 40 40" dur="4s" repeatCount="indefinite"/></g></svg>'},
  {id:'img-grid',kind:'image',title:'Abstract grid landscape',tags:['abstract','background','grid'],svg:'<svg viewBox="0 0 320 180"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#eff3e9"/><stop offset="100%" stop-color="#d8eea3"/></linearGradient></defs><rect width="320" height="180" fill="url(#g1)"/><circle cx="240" cy="60" r="46" fill="#245c48" opacity=".18"/><path d="M0 140 Q90 95 170 130 T320 110 L320 180 L0 180 Z" fill="#245c48" opacity=".28"/></svg>'},
  {id:'img-waves',kind:'image',title:'Ocean horizon',tags:['ocean','waves','calm'],svg:'<svg viewBox="0 0 320 180"><rect width="320" height="180" fill="#eaf1f4"/><path d="M0 105 C80 70 160 135 240 95 C280 75 300 85 320 90 L320 180 L0 180 Z" fill="#365c76" opacity=".32"/><path d="M0 135 C90 110 190 155 320 120 L320 180 L0 180 Z" fill="#243f51" opacity=".45"/></svg>'}
];

export function mediaLibraryDialog(query='',kind='all'){
  const q=query.trim().toLowerCase();
  const list=MEDIA_ITEMS.filter(m=>(kind==='all'||m.kind===kind)&&(!q||m.title.toLowerCase().includes(q)||m.tags.some(t=>t.includes(q))));
  const tabs=['all','image','gif','icon','sticker'].map(k=>button(k==='all'?'All':k.toUpperCase(),null,`media-filter:${k}`,kind===k?'on':'')).join('');
  return {
    body:`<div class="stack">
      <div class="row wrap"><input type="search" id="media-search" placeholder="Search icons, stickers, GIFs, images…" value="${esc(query)}" style="flex:1;min-width:160px;height:36px;border:1px solid var(--border);border-radius:8px;padding:0 10px">${button('Upload image','upload','media-upload')}</div>
      <div class="row wrap">${tabs}</div>
      <div class="media-grid">${list.map(m=>`<button type="button" class="media-tile" data-action="media-pick" data-media="${esc(m.id)}"><span class="media-thumb">${m.svg}</span><small>${esc(m.title)}</small></button>`).join('')||'<p class="muted">No matching media found.</p>'}</div>
    </div>`,
    foot:button('Close',null,'dismiss')
  };
}

export function imageEditorDialog(visual){
  const adj=visual.adjustments||{brightness:100,contrast:100,saturate:100,rotate:0,flipH:false};
  const crop=visual.crop||{x:0,y:0,w:100,h:100};
  return {
    body:`<div class="stack">
      <div class="image-editor-stage"><canvas id="img-edit-canvas" width="360" height="220"></canvas></div>
      <div class="fields-two">
        <label class="field">Brightness (${adj.brightness}%)<input type="range" min="50" max="150" value="${adj.brightness}" data-img-adj="brightness"></label>
        <label class="field">Contrast (${adj.contrast}%)<input type="range" min="50" max="150" value="${adj.contrast}" data-img-adj="contrast"></label>
        <label class="field">Saturation (${adj.saturate}%)<input type="range" min="0" max="200" value="${adj.saturate}" data-img-adj="saturate"></label>
        <label class="field">Crop zoom (${crop.w}%)<input type="range" min="40" max="100" value="${crop.w}" data-img-adj="cropSize"></label>
      </div>
      <div class="row wrap">${button('Rotate 90°','redo','img-rotate')}${button('Flip horizontal','copy','img-flip')}${button('Reset',null,'img-reset')}</div>
    </div>`,
    foot:`${button('Cancel',null,'dismiss')}${button('Apply edits','check','img-apply','primary')}`
  };
}

export function renderEditedCanvas(canvasEl,src,state){
  const img=new Image();
  img.crossOrigin='anonymous';
  return new Promise((resolve)=>{
    img.onload=()=>{
      const ctx=canvasEl.getContext('2d');
      const cw=canvasEl.width,ch=canvasEl.height;
      ctx.clearRect(0,0,cw,ch);
      ctx.save();
      ctx.filter=`brightness(${state.brightness}%) contrast(${state.contrast}%) saturate(${state.saturate}%)`;
      ctx.translate(cw/2,ch/2);
      ctx.rotate((state.rotate*Math.PI)/180);
      ctx.scale(state.flipH?-1:1,1);
      const frac=state.cropSize/100;
      const sw=img.naturalWidth*frac,sh=img.naturalHeight*frac;
      const sx=(img.naturalWidth-sw)/2,sy=(img.naturalHeight-sh)/2;
      const scale=Math.min(cw/sw,ch/sh);
      ctx.drawImage(img,sx,sy,sw,sh,-(sw*scale)/2,-(sh*scale)/2,sw*scale,sh*scale);
      ctx.restore();
      resolve(canvasEl.toDataURL('image/png'));
    };
    img.src=src;
  });
}
