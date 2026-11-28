import {button,esc} from './ui.mjs';

export function renderChartSVG(chart){
  const type=chart.type||'bar',labels=chart.labels||['Q1','Q2','Q3','Q4'],values=chart.values||[24,42,35,58];
  const max=Math.max(1,...values.map(v=>Math.abs(Number(v)||0)));
  const colors=['var(--canvas-accent)','#4f8a6e','#a84d2f','#365c76','#725292'];
  if(type==='pie'){
    const total=values.reduce((a,b)=>a+Math.max(0,Number(b)||0),0)||1;
    let angle=-Math.PI/2;
    const slices=values.map((v,i)=>{
      const val=Math.max(0,Number(v)||0),slice=(val/total)*Math.PI*2;
      const x1=80+55*Math.cos(angle),y1=75+55*Math.sin(angle);
      angle+=slice;
      const x2=80+55*Math.cos(angle),y2=75+55*Math.sin(angle);
      const large=slice>Math.PI?1:0;
      return `<path d="M80 75 L${x1.toFixed(1)} ${y1.toFixed(1)} A55 55 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${colors[i%colors.length]}" stroke="var(--canvas-bg)" stroke-width="2"/>`;
    }).join('');
    const legend=labels.slice(0,5).map((l,i)=>`<g transform="translate(155 ${28+i*22})"><rect width="10" height="10" rx="2" fill="${colors[i%colors.length]}"/><text x="16" y="9" font-size="11" fill="var(--canvas-ink)">${esc(l)}: ${esc(values[i]??0)}</text></g>`).join('');
    return `<svg class="visual-chart" viewBox="0 0 280 150" role="img" aria-label="${esc(chart.title||'Pie chart')}">${slices}${legend}</svg>`;
  }
  if(type==='line'){
    const pts=values.map((v,i)=>`${(26+(i*(228/Math.max(1,values.length-1)))).toFixed(1)},${(118-((Number(v)||0)/max)*88).toFixed(1)}`);
    const dots=values.map((v,i)=>{const [x,y]=pts[i].split(',');return `<circle cx="${x}" cy="${y}" r="4.5" fill="var(--canvas-accent)"/><text x="${x}" y="138" text-anchor="middle" font-size="10" fill="var(--canvas-ink)">${esc(labels[i]||'')}</text>`;});
    return `<svg class="visual-chart" viewBox="0 0 280 150" role="img" aria-label="${esc(chart.title||'Line chart')}"><line x1="20" y1="120" x2="262" y2="120" stroke="var(--canvas-ink)" stroke-opacity=".25"/><polyline fill="none" stroke="var(--canvas-accent)" stroke-width="3" points="${pts.join(' ')}"/>${dots.join('')}</svg>`;
  }
  const bw=Math.min(36,210/Math.max(1,values.length)-8);
  const bars=values.map((v,i)=>{
    const h=((Number(v)||0)/max)*88,x=24+i*(232/Math.max(1,values.length)),y=118-h;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${colors[i%colors.length]}"/><text x="${(x+bw/2).toFixed(1)}" y="${Math.max(14,y-4).toFixed(1)}" text-anchor="middle" font-size="9" fill="var(--canvas-ink)">${esc(v)}</text><text x="${(x+bw/2).toFixed(1)}" y="136" text-anchor="middle" font-size="10" fill="var(--canvas-ink)">${esc(labels[i]||'')}</text>`;
  }).join('');
  return `<svg class="visual-chart" viewBox="0 0 280 150" role="img" aria-label="${esc(chart.title||'Bar chart')}"><line x1="18" y1="118" x2="264" y2="118" stroke="var(--canvas-ink)" stroke-opacity=".25"/>${bars}</svg>`;
}

export function renderMapSVG(map){
  const markers=map.markers||[{label:'HQ',x:26,y:38,value:'42%'},{label:'EMEA',x:52,y:34,value:'31%'},{label:'APAC',x:78,y:52,value:'27%'}];
  const continents=`<path d="M22 28 L66 22 L80 42 L68 60 L48 56 L36 78 L24 64 Z M115 24 L165 20 L174 44 L148 54 L124 46 Z M130 58 L166 60 L176 94 L152 122 L134 92 Z M184 26 L254 22 L272 52 L248 76 L204 72 L188 48 Z M226 88 L266 90 L272 118 L242 124 L224 108 Z" fill="var(--canvas-soft)" stroke="var(--canvas-accent)" stroke-opacity=".45" stroke-width="1.5"/>`;
  const pins=markers.map(m=>`<g transform="translate(${(m.x/100)*280} ${(m.y/100)*140})"><circle r="6" fill="var(--canvas-accent)"/><circle r="11" fill="var(--canvas-accent)" opacity=".2"/><text y="-10" text-anchor="middle" font-size="9" font-weight="700" fill="var(--canvas-ink)">${esc(m.label)}${m.value?` (${esc(m.value)})`:''}</text></g>`).join('');
  return `<svg class="visual-map" viewBox="0 0 280 140" role="img" aria-label="${esc(map.title||'World map')}">${continents}${pins}</svg>`;
}

export function chartEditorDialog(existing){
  const c=existing?.chart||{type:'bar',title:'Quarterly growth',labels:['Q1','Q2','Q3','Q4'],values:[24,42,35,58]};
  const pairs=c.labels.map((l,i)=>`${l}:${c.values[i]??0}`).join(', ');
  return {
    body:`<form id="chart-form" class="stack">
      <label class="field"><span>Chart title</span><input name="title" required value="${esc(c.title)}"></label>
      <label class="field"><span>Chart type</span><select name="type"><option value="bar" ${c.type==='bar'?'selected':''}>Bar chart</option><option value="line" ${c.type==='line'?'selected':''}>Line chart</option><option value="pie" ${c.type==='pie'?'selected':''}>Pie chart</option></select></label>
      <label class="field"><span>Data (Label:Value separated by commas)</span><textarea name="data" required>${esc(pairs)}</textarea></label>
    </form>`,
    foot:`${button('Cancel',null,'dismiss')}<button class="btn primary" type="submit" form="chart-form">Place chart</button>`
  };
}

export function mapEditorDialog(existing){
  const m=existing?.map||{title:'Regional presence',markers:[{label:'US',x:24,y:38,value:'42%'},{label:'EU',x:52,y:34,value:'31%'},{label:'APAC',x:78,y:54,value:'27%'}]};
  const lines=m.markers.map(p=>`${p.label}, ${p.x}, ${p.y}, ${p.value||''}`).join('\n');
  return {
    body:`<form id="map-form" class="stack">
      <label class="field"><span>Map title</span><input name="title" required value="${esc(m.title)}"></label>
      <label class="field"><span>Markers (one per line: Label, X%, Y%, Value)</span><textarea name="markers" rows="4" required>${esc(lines)}</textarea></label>
    </form>`,
    foot:`${button('Cancel',null,'dismiss')}<button class="btn primary" type="submit" form="map-form">Place map</button>`
  };
}
