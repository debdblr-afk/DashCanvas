import {LIMIT,addTopic,createPresentation,uid} from './model.mjs';
import {CUSTOM_TEMPLATES_KEY,loadJSON,saveJSON} from './storage.mjs';
export const TEMPLATES = [
  {category:'Blank', title:'Blank canvas', theme:'Forest', blurb:'An open space for whatever comes next.'},
  {category:'Strategy',title:'Strategy map',theme:'Forest',blurb:'Find the path from today to what comes next.', steps:[['The landscape','Name the forces shaping the work.','Current signals','Open questions'],['The choices','Make the trade-offs explicit.','Priorities','Trade-offs'],['The way forward','Connect priorities to measurable action.','First moves','Measures of progress']]},
  {category:'Pitch',title:'The big idea',theme:'Apricot',blurb:'Make a clear case for an idea worth backing.',steps:[['The problem','Show what is harder than it needs to be.','Audience','Why now'],['The proposal','Make the idea tangible.','How it works','A small demonstration'],['The invitation','Finish with a specific ask.','What we need','Next conversation']]},
  {category:'Lesson',title:'Learning path',theme:'Ocean',blurb:'Teach a concept by moving from curiosity to practice.',steps:[['Start with a question','Make room for learners to guess.','What we know','A puzzle'],['Build the idea','Reveal the concept with a concrete example.','Key principle','Worked example'],['Try it together','Let learners apply and explain the idea.','Practice','Reflection']]},
  {category:'Project',title:'Project kickoff',theme:'Lavender',blurb:'Align a team around scope, roles and milestones.',steps:[['Where we’re headed','Agree on the outcome before discussing tasks.','Purpose','Definition of done'],['How we’ll work','Name owners and make decisions visible.','Roles','Working rhythm'],['What happens first','Leave the kickoff with clear next steps.','Milestones','Open dependencies']]},
  {category:'Story',title:'Story arc',theme:'Dark circles',blurb:'Tell a story with a beginning, a turn and a resolution.',steps:[['Set the scene','Give the audience a person and a place to care about.','The setting','The protagonist'],['Change the stakes','Introduce the moment that changes the direction.','The tension','The turning point'],['Show what changed','Return to the opening with a fresh perspective.','The resolution','The takeaway']]}
];
export const GALLERY_TEMPLATES = [
  ...TEMPLATES,
  {category:'Review',title:'Quarterly review',theme:'Ocean',blurb:'Review outcomes, metrics, and next-quarter priorities.',steps:[['Scorecard','Summarize key metrics against targets.','Wins','Misses'],['Deep dive','Inspect the biggest drivers of change.','What worked','Root causes'],['Next quarter','Commit to top three initiatives.','Bets','Resource needs']]},
  {category:'Launch',title:'Product launch',theme:'Apricot',blurb:'Align GTM, messaging, and launch readiness.',steps:[['Who it is for','Clarify target persona and core pain.','Persona','Use case'],['The release','Highlight the headline capabilities.','Key features','Demo flow'],['Go to market','Coordinate channels and launch dates.','Launch plan','Success metrics']]},
  {category:'Research',title:'Research synthesis',theme:'Lavender',blurb:'Turn user interviews into clear product insights.',steps:[['Research goals','State the questions we set out to answer.','Participants','Methodology'],['Key findings','Group observations into themes.','Patterns','Surprises'],['Recommendations','Translate insights into concrete changes.','Quick wins','Longer bets']]},
  {category:'Workshop',title:'Live workshop',theme:'Forest',blurb:'Run an interactive session with polls and Q&A.',steps:[['Warm-up','Check the room with a quick pulse poll.','Ground rules','Icebreaker'],['Core exercise','Work through the main framework together.','Group prompt','Share-out'],['Wrap-up','Capture open questions and commitments.','Key takeaways','Next steps']]},
  {category:'Update',title:'Investor update',theme:'Dark circles',blurb:'Share traction, runway, and asks with stakeholders.',steps:[['Highlights','Lead with the most important progress.','Growth','Milestones'],['Challenges','Be candid about blockers and risks.','Headwinds','Mitigations'],['The ask','Specify how advisors and investors can help.','Introductions','Hiring']]},
  {category:'Critique',title:'Design critique',theme:'Ocean',blurb:'Frame context before gathering focused feedback.',steps:[['Context','Explain the user problem and constraints.','Goal','Non-goals'],['Exploration','Walk through the current solution.','Key flows','Trade-offs'],['Feedback focus','Guide reviewers to the decisions needed.','Open questions','Next iteration']]}
];
export function loadCustomTemplates(){return loadJSON(CUSTOM_TEMPLATES_KEY,[]);}
export function saveCustomTemplate(p,{category='Custom',scope='personal',blurb='Saved reusable template'}={}){
  const list=loadCustomTemplates();
  const entry={id:uid(),category,scope,title:p.title.slice(0,LIMIT.title),theme:p.theme,blurb,snapshot:structuredClone(p),created:new Date().toISOString()};
  list.unshift(entry);
  saveJSON(CUSTOM_TEMPLATES_KEY,list.slice(0,50));
  return entry;
}
export function deleteCustomTemplate(id){
  const list=loadCustomTemplates().filter(t=>t.id!==id);
  saveJSON(CUSTOM_TEMPLATES_KEY,list);
}
export function exportTeamTemplates(){
  const team=loadCustomTemplates().filter(t=>t.scope==='team');
  return JSON.stringify({format:'canvas-team-templates',version:1,templates:team},null,2);
}
export function importTeamTemplates(text){
  const data=JSON.parse(text);
  if(data?.format!=='canvas-team-templates'||!Array.isArray(data.templates))throw new Error('Invalid team template pack.');
  const current=loadCustomTemplates();
  let added=0;
  for(const t of data.templates){
    if(!t?.title||!t?.snapshot)continue;
    current.unshift({...t,id:uid(),scope:'team'});
    added++;
  }
  saveJSON(CUSTOM_TEMPLATES_KEY,current.slice(0,50));
  return added;
}
export function fromTemplate(template,title=template.title){
  if(template.snapshot){
    const copy=structuredClone(template.snapshot);
    const ids=new Map(copy.topics.map(t=>[t.id,uid()]));
    copy.id=uid();copy.title=title.slice(0,LIMIT.title);copy.starred=false;
    copy.created=copy.updated=new Date().toISOString();
    copy.topics=copy.topics.map(t=>({...t,id:ids.get(t.id),parentId:t.parentId===null?null:ids.get(t.parentId),file:null}));
    copy.order=copy.order.map(id=>ids.get(id));
    return copy;
  }
  const p=createPresentation(title,template.theme,template.steps?template.blurb:'');
  template.steps?.forEach(([a,b,c,d],i)=>{
    const main=addTopic(p,null,a,b,`${b} Pause here and invite one example from the audience before continuing to section ${i+2>3?'wrap-up':i+2}.`);
    addTopic(p,main.id,c,`Explore ${c.toLowerCase()} with a concrete example.`,`Offer one specific example of ${c.toLowerCase()}, then ask what resonates or what is missing.`);
    addTopic(p,main.id,d,`Discuss ${d.toLowerCase()} before moving on.`,`Summarize the discussion on ${d.toLowerCase()} in one sentence and check that everyone agrees.`);
  });return p;
}
export function samples(){
  const drafts=[['The Studio Roadmap',TEMPLATES[1],'A shared direction for the work ahead.',true,0],['A Better Onboarding',TEMPLATES[3],'From first hello to finding your feet.',false,1],['Field Notes: Kyoto',TEMPLATES[2],'Three observations about how a city makes room for the everyday.',true,4]];
  return drafts.map(([title,template,subtitle,starred,days],i)=>{
    const p=fromTemplate(template,title);p.subtitle=subtitle;p.starred=starred;
    if(i===1){p.theme='Ocean';p.topics[0].title='The first hello';p.topics[3].title='Finding your feet';p.topics[6].title='Making it yours';}
    if(i===2){p.theme='Apricot';p.topics[0].title='Small thresholds';p.topics[3].title='Quiet transitions';p.topics[6].title='Room to pause';}
    p.created=new Date(Date.now()-(days+8)*86400000).toISOString();p.updated=new Date(Date.now()-days*86400000-(i?0:300000)).toISOString();return p;
  });
}
