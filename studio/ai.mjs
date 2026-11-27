import {addTopic,createPresentation,LIMIT,validatePresentation} from './model.mjs';
import {button,esc,icon} from './ui.mjs';
import {apiURL} from './routes.mjs';

export const aiBadge=()=>`<span class="ai-badge" aria-label="AI-generated frame" title="AI-generated frame">${icon('spark')}AI</span>`;
export const aiUnavailable='AI unavailable. You can still create and edit presentations manually.';
const steps=active=>`<ol class="ai-steps" aria-label="Creation steps">${['Brief','Outline','Frames'].map(label=>`<li${label===active?' aria-current="step"':''}>${label}</li>`).join('')}</ol>`;
const status='<p class="ai-status" role="status" data-ai-status></p>';
const submit=(form,label)=>`<button type="submit" form="${form}" class="btn primary">${icon('spark')}<span>${label}</span></button>`;
const edit=(label,name,value,max,area=false)=>`<label class="field"><span>${label}</span>${area?`<textarea name="${name}" maxlength="${max}" rows="3" required>${esc(value)}</textarea>`:`<input name="${name}" maxlength="${max}" value="${esc(value)}" required>`}</label>`;
const cancel=()=>button('Cancel',null,'dismiss');

export function briefDialog({brief='',count=5}={}){
  return {
    body:`${steps('Brief')}<p>Describe what you want to present. You can revise the outline before any frames are added.</p><form id="ai-brief" class="stack">${edit('Presentation brief','brief',brief,2400,true)}<label class="field"><span>Number of frames</span><select name="count">${Array.from({length:8},(_,i)=>`<option${count===i+1?' selected':''}>${i+1}</option>`).join('')}</select></label></form><p class="muted">Your brief and outline are sent to OpenAI when you generate a draft.</p>${status}`,
    foot:`${cancel()}${submit('ai-brief','Generate outline')}`,
  };
}

export function outlineDialog(outline){
  return {
    body:`${steps('Outline')}<p>Edit the deck title and each frame’s focus. Nothing is added to your library until you generate the frames.</p><form id="ai-outline" class="stack">${edit('Presentation title','title',outline.title,LIMIT.title)}${outline.frames.map((frame,i)=>`<fieldset class="ai-outline-item stack"><legend>Frame ${i+1}</legend>${edit(`Frame ${i+1} title`,`title-${i}`,frame.title,LIMIT.title)}${edit(`Frame ${i+1} focus`,`summary-${i}`,frame.summary,420,true)}</fieldset>`).join('')}</form>${status}`,
    foot:`${button('Back to brief','left','ai-back')}${submit('ai-outline','Generate frames')}`,
  };
}

export function regenerateDialog(topic){
  return {
    body:`<p>Replace the title, body, and speaker notes for <strong>${esc(topic.title)}</strong>. Other frames, the layout, and attachments stay unchanged. You can undo this change.</p><form id="ai-regenerate"><label class="field"><span>What should change? (optional)</span><textarea name="direction" maxlength="420" rows="3"></textarea></label></form><p class="muted">This frame’s text and your instructions are sent to OpenAI.</p>${status}`,
    foot:`${cancel()}${submit('ai-regenerate','Regenerate frame')}`,
  };
}

export async function aiRequest(input,signal){
  const endpoint=apiURL('ai/deck');
  const options={cache:'no-store',redirect:'error',signal};
  if(input)Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  let response,data;
  try{response=await fetch(endpoint,options);data=await response.json();}
  catch(error){if(signal.aborted)throw error;throw new Error(input?'AI could not connect. Try again. Your work is unchanged.':aiUnavailable);}
  if(!response.ok)throw new Error(data.error||aiUnavailable);
  if(!input&&data.available!==true)throw new Error(aiUnavailable);
  return data;
}

export class AICreation {
  constructor(dialog,show,onCreate,onRegenerate){
    this.dialog=dialog;this.show=show;this.onCreate=onCreate;this.onRegenerate=onRegenerate;
    dialog.addEventListener('close',()=>{if(!dialog.open)this.controller?.abort();});
  }
  render(title,{body,foot}){
    this.controller?.abort();this.show(title,body,foot);
    const form=this.dialog.querySelector('form');
    form.querySelector('textarea,input')?.focus({preventScroll:true});
    return form;
  }
  open(){
    this.brief={brief:'',count:5};
    const form=this.render('Create with AI',briefDialog(this.brief));
    void this.check(form);
  }
  back(){this.render('Create with AI',briefDialog(this.brief));}
  regenerate(doc,topic){
    this.target={doc,topic};
    const form=this.render('Regenerate frame',regenerateDialog(topic));
    void this.check(form);
  }
  async check(form){
    const controller=this.controller=new AbortController();
    const submit=this.dialog.querySelector('[type="submit"]');submit.disabled=true;
    this.message('Checking AI availability…');
    try{
      await aiRequest(null,controller.signal);
      if(this.current(form,controller)){this.message('');submit.disabled=false;}
    }catch(error){if(this.current(form,controller))this.message(error.message,true);}
  }
  current(form,controller){return this.dialog.open&&form.isConnected&&this.controller===controller&&!controller.signal.aborted;}
  message(text,error=false){
    const status=this.dialog.querySelector('[data-ai-status]');
    status.toggleAttribute('data-error',error);status.textContent=text;
  }
  async submit(form){
    const submit=this.dialog.querySelector('[type="submit"]');if(submit.disabled)return;
    const data=new FormData(form),value=name=>String(data.get(name)||'').trim();
    let input,busy,target;
    if(form.id==='ai-brief'){
      this.brief={brief:value('brief'),count:Number(value('count'))};
      if(!this.brief.brief){this.message('Enter a presentation brief.',true);return;}
      input={action:'outline',...this.brief};busy='Drafting the outline…';
    }else if(form.id==='ai-outline'){
      const outline={title:value('title'),frames:this.outline.frames.map((_,i)=>({title:value(`title-${i}`),summary:value(`summary-${i}`)}))};
      if(!outline.title||outline.frames.some(f=>!f.title||!f.summary)){this.message('Enter a title and focus for every frame.',true);return;}
      input={action:'frames',brief:this.brief.brief,outline};busy='Writing the frames and speaker notes…';
    }else if(form.id==='ai-regenerate'){
      target=this.target;
      const {doc,topic}=target;
      input={action:'regenerate',deckTitle:doc.title,current:{title:topic.title,body:topic.details,speakerNotes:topic.notes},direction:value('direction')};busy='Regenerating this frame…';
    }else return;
    const controller=this.controller=new AbortController();
    submit.disabled=true;
    const back=this.dialog.querySelector('[data-action="ai-back"]');if(back)back.disabled=true;
    const steps=input.action==='frames'?this.dialog.querySelector('.ai-steps').children:null;
    if(steps){steps[1].removeAttribute('aria-current');steps[2].setAttribute('aria-current','step');}
    const fields=[...form.elements].filter(el=>!el.disabled);for(const field of fields)field.disabled=true;
    this.message(busy);
    try{
      const output=await aiRequest(input,controller.signal);
      if(!this.current(form,controller))return;
      if(input.action==='outline'){
        this.outline=output;this.render('Review your outline',outlineDialog(output));
      }else if(input.action==='frames')this.onCreate({outline:input.outline,frames:output.frames});
      else this.onRegenerate({...target,frame:output});
    }catch(error){if(this.current(form,controller))this.message(error.message,true);}
    finally{
      if(this.current(form,controller)){
        for(const field of fields)field.disabled=false;
        if(steps){steps[2].removeAttribute('aria-current');steps[1].setAttribute('aria-current','step');}
        submit.disabled=false;if(back)back.disabled=false;
      }
    }
  }
}

export function applyAIFrame(topic,frame){
  Object.assign(topic,{title:frame.title,details:frame.body,notes:frame.speakerNotes,aiGenerated:true});
}

export function createAIPresentation(title,frames){
  const doc=createPresentation(title);
  for(const [i,frame] of frames.entries()){
    const topic=addTopic(doc);
    topic.y=275+Math.floor(i/3)*345;
    topic.x=95+(i%3)*480;
    applyAIFrame(topic,frame);
  }
  return validatePresentation(doc);
}
