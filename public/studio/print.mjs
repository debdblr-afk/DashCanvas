import {fileURL} from './storage.mjs';
import {esc,filename,themeStyle} from './ui.mjs';

export function printFrames(doc){
  const topics=new Map(doc.topics.map(topic=>[topic.id,topic]));
  return doc.order.map((id,index)=>{
    const topic=topics.get(id),file=topic.file;
    return `<section class="print-frame" style="${themeStyle(doc.theme)}${topic.colour?`;--frame-accent:${topic.colour}`:''}">
      <header><span>${esc(doc.title)}</span><span>${index+1} / ${doc.order.length}</span></header>
      <div class="print-frame-content"><div><h1>${esc(topic.title)}</h1>${topic.details?`<p>${esc(topic.details)}</p>`:''}</div>
      ${file?.type.startsWith('image/')?`<img data-print-image="${file.id}" alt="${esc(file.name)}" hidden>`:''}</div>
      ${file?`<footer>${esc(file.name)}</footer>`:''}
    </section>`;
  }).join('');
}

export async function printPresentation(doc,printer=document.querySelector('#print-deck')){
  if(!doc.order.length)return;
  printer.innerHTML=printFrames(doc);
  await Promise.all([...printer.querySelectorAll('[data-print-image]')].map(async image=>{
    const url=await fileURL(image.dataset.printImage);
    if(!url)return;
    image.src=url;
    try{await image.decode();image.hidden=false;}catch{image.remove();}
  }));
  const previousTitle=document.title;
  const reset=()=>{document.title=previousTitle;printer.replaceChildren();};
  addEventListener('afterprint',reset,{once:true});
  document.title=filename(doc.title);
  try{window.print();}
  catch(error){removeEventListener('afterprint',reset);reset();throw error;}
}
