import {FONT_PAIRINGS,THEMES} from './model.mjs';
import {BRAND_KIT_KEY,loadJSON,saveJSON} from './storage.mjs';
import {button,esc} from './ui.mjs';

export function loadBrandKit(){
  return loadJSON(BRAND_KIT_KEY,{
    logoDataUrl:'',
    fontKey:'Editorial Serif',
    palette:['#eff3e9','#183e32','#245c48','#d8eea3'],
    savedPalettes:[]
  });
}
export function saveBrandKit(kit){
  saveJSON(BRAND_KIT_KEY,kit);
}
export function brandStyle(p){
  const base=THEMES[p.theme]||THEMES.Forest;
  const pal=p.brand?.palette||base;
  const fonts=FONT_PAIRINGS[p.brand?.fontKey]||FONT_PAIRINGS['Editorial Serif'];
  return `--canvas-bg:${pal[0]};--canvas-ink:${pal[1]};--canvas-accent:${pal[2]};--canvas-soft:${pal[3]};--brand-heading:${fonts.heading};--brand-body:${fonts.body}`;
}
export function brandKitDialog(p){
  const kit=loadBrandKit();
  const active=p.brand||{logoDataUrl:kit.logoDataUrl,fontKey:kit.fontKey,palette:kit.palette};
  const pal=active.palette||THEMES[p.theme]||THEMES.Forest;
  const fontOpts=Object.keys(FONT_PAIRINGS).map(k=>`<option value="${esc(k)}" ${active.fontKey===k?'selected':''}>${esc(k)}</option>`).join('');
  return {
    body:`<form id="brand-kit-form" class="stack">
      <div class="field"><span>Brand logo (PNG, JPG, SVG)</span>
        <div class="row">${active.logoDataUrl?`<img src="${esc(active.logoDataUrl)}" alt="Brand logo" class="brand-logo-preview">`:'<span class="muted">No logo set</span>'}
        <input type="file" id="brand-logo-input" accept="image/png,image/jpeg,image/svg+xml,image/webp" class="sr-only">
        ${button('Upload logo','upload','brand-pick-logo')}${active.logoDataUrl?button('Remove','trash','brand-clear-logo','danger'):''}</div>
      </div>
      <label class="field"><span>Font pairing</span><select name="fontKey">${fontOpts}</select></label>
      <div class="field"><span>Color palette (Background, Ink, Accent, Soft)</span>
        <div class="brand-palette-grid">
          <label>Bg<input type="color" name="c0" value="${esc(pal[0])}"></label>
          <label>Ink<input type="color" name="c1" value="${esc(pal[1])}"></label>
          <label>Accent<input type="color" name="c2" value="${esc(pal[2])}"></label>
          <label>Soft<input type="color" name="c3" value="${esc(pal[3])}"></label>
        </div>
      </div>
      <label class="row" style="font-size:12px"><input type="checkbox" name="saveDefault" checked> Save as my default Brand Kit for future decks</label>
    </form>`,
    foot:`${button('Reset to theme',null,'brand-reset')}${button('Cancel',null,'dismiss')}<button class="btn primary" type="submit" form="brand-kit-form">Apply Brand Kit</button>`
  };
}
