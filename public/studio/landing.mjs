import {Canvas} from './canvas.mjs';
import {addTopic,createPresentation} from './model.mjs';
import {TEMPLATES} from './templates.mjs';
import {esc,icon} from './ui.mjs';

const demo=document.querySelector('.live-demo');
demo.querySelector('.demo-indicator').innerHTML=icon('spark');
const doc=createPresentation('Small ideas, big moves','Lavender','A short field guide to making good ideas travel.');
const frames=[
  addTopic(doc,null,'Start with a spark','Every story starts with one question.'),
  addTopic(doc,null,'Make it connect','Give each idea a place in the story.'),
  addTopic(doc,null,'Bring it to life','Take people from the big picture to the details.'),
];
frames.forEach((frame,index)=>Object.assign(frame,{x:95+index*462,y:225+(index===1?77:0),width:400,height:255}));
const canvas=new Canvas(demo.querySelector('.canvas'),doc,{jump:id=>{setPlaying(false);go(frames.findIndex(frame=>frame.id===id)+1);}},true,true);
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const toggle=demo.querySelector('[data-demo="toggle"]');
let step=0,timer,playing=!reduce.matches,visible=false;
function go(next,fly=true){
  step=(next+frames.length+1)%(frames.length+1);
  const frame=frames[step-1];
  canvas.draw(null,frame?.id??null);
  if(frame)canvas.toTopic(frame.id,fly);else canvas.fit(fly);
  demo.querySelector('[data-demo-label]').textContent=frame?.title||'Overview';
  schedule();
}
function schedule(){
  clearTimeout(timer);
  if(playing&&visible&&!document.hidden)timer=setTimeout(()=>go(step+1),3600);
}
function setPlaying(value){
  playing=value;toggle.textContent=value?'Pause':'Play';toggle.setAttribute('aria-label',value?'Pause demo':'Play demo');schedule();
}
demo.addEventListener('click',event=>{
  const action=event.target.closest('[data-demo]')?.dataset.demo;
  if(action==='toggle'){setPlaying(!playing);return;}
  if(action){setPlaying(false);go(step+(action==='next'?1:-1));}
});
canvas.el.addEventListener('pointerdown',()=>setPlaying(false));
canvas.el.addEventListener('focusin',()=>setPlaying(false));
document.addEventListener('visibilitychange',schedule);
reduce.addEventListener('change',event=>{if(event.matches)setPlaying(false);});
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule();},{threshold:.25}).observe(demo);
setPlaying(playing);go(0,false);

const features=[['fit','Zoomable canvas','Move from an overview into a single idea without losing the thread.'],['outline','A path you control','Reorder topics and subtopics independently of where they sit on the canvas.'],['notes','Private presenter view','See your notes and the next frame without putting them on the audience screen.'],['share','Read-only sharing','Send a snapshot people can open without an account.'],['file','Media in context','Add an image, audio clip, video, or PDF right to a topic.'],['download','Take a copy with you','Download editable deck JSON or save a landscape PDF.']];
document.querySelector('[data-features]').innerHTML=features.map(([name,title,description])=>`<article class="feature-card"><span class="feature-icon" aria-hidden="true">${icon(name)}</span><h3>${title}</h3><p>${description}</p></article>`).join('');
document.querySelector('[data-templates]').innerHTML=TEMPLATES.slice(1,4).map((template,index)=>`<a class="site-template template-${index}" href="./dashboard.html?tab=templates"><span class="template-art" aria-hidden="true"><i></i><i></i><i></i><i></i></span><div><p class="site-kicker">${esc(template.category)}</p><h3>${esc(template.title)} <span aria-hidden="true">↗</span></h3><p>${esc(template.blurb)}</p></div></a>`).join('');
