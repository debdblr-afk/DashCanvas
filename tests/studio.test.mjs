import test from 'node:test';
import assert from 'node:assert/strict';
import {addTopic,createPresentation} from '../public/studio/model.mjs';
import {printFrames} from '../public/studio/print.mjs';
import {viewEvents} from '../public/studio/share.mjs';

 test('print renders one ordered sheet per frame without speaker notes',()=>{
  const doc=createPresentation('A & B');
  const first=addTopic(doc,null,'First','Hidden from the order?','Private cue');
  const second=addTopic(doc,null,'Second <frame>','Visible','Private cue');
  doc.order=[second.id,first.id];
  const html=printFrames(doc);
  assert.equal([...html.matchAll(/class="print-frame"/g)].length,2);
  assert.ok(html.indexOf('Second &lt;frame&gt;')<html.indexOf('First'));
  assert.match(html,/A &amp; B/);
  assert.doesNotMatch(html,/Private cue/);
  assert.equal(printFrames(createPresentation()),'');
});

test('viewer reports each frame once and completes only after all frames are viewed',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{calls.push({headers:options.headers,body:JSON.parse(options.body)});return new Response(null,{status:204});});
  const reached=viewEvents('shared-token',2);
  reached(-1);reached(1);reached(1);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls.map(({body})=>body),[{event:'opened'},{event:'frame_reached',frame:2}]);
  reached(0);reached(0);reached(2);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls.slice(2).map(({body})=>body),[{event:'frame_reached',frame:1},{event:'completed'}]);
  assert.ok(calls.every(({headers})=>headers['X-Canvas-Share']==='shared-token'&&Object.keys(headers).length===2));
});
