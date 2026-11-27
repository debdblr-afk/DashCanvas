import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {MockLanguageModelV4} from 'ai/test';
import deck,{generateDeck} from '../api/ai/deck.mjs';
import {applyAIFrame,createAIPresentation} from '../public/studio/ai.mjs';
import {addTopic,decodePresentation,duplicateTopic,encodePresentation,History,validatePresentation} from '../public/studio/model.mjs';

const first={title:'First frame',body:'Explain the problem.',speakerNotes:'Ask about prior experience.'};
const second={title:'Second frame',body:'Present the approach.',speakerNotes:'Explain why this matters.'};
const brief='Create a short presentation.';
const outline={title:'A short presentation',frames:[{title:'Approved title',summary:'Convey the purpose.'}]};
const modelFor=value=>new MockLanguageModelV4({doGenerate:async()=>({
  content:[{type:'text',text:JSON.stringify(value)}],finishReason:{unified:'stop'},
  usage:{inputTokens:{total:15},outputTokens:{total:20}},warnings:[],
})});

test('outline and frame drafts follow structured output and respect approved edits',async()=>{
  assert.deepEqual(await generateDeck({action:'outline',brief,count:1},modelFor(outline)),outline);
  await assert.rejects(generateDeck({action:'outline',brief,count:2},modelFor(outline)));
  assert.deepEqual(await generateDeck({action:'frames',brief,outline},modelFor({frames:[first]})),{frames:[{...first,title:'Approved title'}]});
  await assert.rejects(generateDeck({action:'frames',brief,outline},modelFor({frames:[{...first,body:'x'.repeat(501)}]})));
});

test('regeneration applies to one frame, preserves layout and can be undone',async()=>{
  const doc=createAIPresentation('Draft',[first,second]);
  const [topic,other]=doc.topics;
  const before=structuredClone(doc),history=new History();history.record(doc);
  const current={title:first.title,body:first.body,speakerNotes:first.speakerNotes};
  const revised={...first,title:'Revised frame',speakerNotes:'Start with a question.'};
  assert.deepEqual(await generateDeck({action:'regenerate',deckTitle:doc.title,current,direction:'Start with a question'},modelFor(revised)),revised);
  await assert.rejects(generateDeck({action:'regenerate',deckTitle:doc.title,current,direction:''},modelFor({title:'No body'})));
  applyAIFrame(topic,revised);
  assert.deepEqual(other,before.topics[1]);
  assert.deepEqual(topic,{...before.topics[0],title:revised.title,notes:revised.speakerNotes});
  assert.deepEqual(history.undo(doc),before);
  assert.deepEqual(decodePresentation(encodePresentation(doc)),doc);
  assert.equal(duplicateTopic(doc,topic.id).aiGenerated,true);
  assert.equal(addTopic(doc).aiGenerated,undefined);
  validatePresentation(doc);
});

test('endpoint handles missing credentials and rejects invalid requests before opening a model',async t=>{
  const key=process.env.OPENAI_API_KEY;
  const server=createServer(deck);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;return new Promise(resolve=>server.close(resolve));});
  const url=`http://127.0.0.1:${server.address().port}/api/ai/deck`;
  const send=(body,headers={})=>fetch(url,{method:'POST',body,headers:{'Content-Type':'application/json',...headers}});
  delete process.env.OPENAI_API_KEY;
  assert.deepEqual(await (await fetch(url)).json(),{available:false});
  assert.equal((await send(JSON.stringify({action:'outline',brief,count:1}))).status,503);
  process.env.OPENAI_API_KEY='not-a-real-key';
  assert.equal((await send(JSON.stringify({action:'outline',brief,count:20}))).status,400);
  assert.equal((await send('{')).status,400);
  assert.equal((await send('x'.repeat(16_385))).status,413);
  assert.equal((await send('{}',{'Content-Type':'text/plain'})).status,415);
  assert.equal((await send('{}',{'Sec-Fetch-Site':'cross-site'})).status,403);
});
