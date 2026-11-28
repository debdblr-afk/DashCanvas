import {uid} from './model.mjs';
import {RELAY_KEY,loadJSON,saveJSON} from './storage.mjs';
import {button,esc} from './ui.mjs';
import {qrSVG} from './qr.mjs';
import {dashboardURL} from './routes.mjs';

export const loadRelay=()=>loadJSON(RELAY_KEY,{url:''});
export const saveRelay=(url)=>saveJSON(RELAY_KEY,{url:url.trim()});

export function activityJoinURL(sessionId,presId){
  const u=dashboardURL();
  u.searchParams.set('join',sessionId);
  if(presId)u.searchParams.set('deck',presId);
  return u.href;
}

export function remoteURL(sessionId){
  const u=dashboardURL();
  u.searchParams.set('remote',sessionId);
  return u.href;
}

export function renderWordCloud(responses){
  const counts=new Map();
  for(const r of responses){
    const words=String(r.text||'').toLowerCase().split(/[\s,;]+/).filter(w=>w.length>1);
    for(const w of words)counts.set(w,(counts.get(w)||0)+1);
  }
  const entries=[...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,28);
  if(!entries.length)return '<p class="muted">No responses yet. Words from participants will appear here.</p>';
  const max=entries[0][1];
  return `<div class="word-cloud">${entries.map(([w,n])=>{
    const size=13+Math.round((n/max)*22);
    return `<span style="font-size:${size}px;opacity:${(.55+(n/max)*.45).toFixed(2)}">${esc(w)} <sup>${n}</sup></span>`;
  }).join('')}</div>`;
}

export function renderActivityCard(act,isPresenter=true){
  if(!act)return '';
  if(act.type==='poll'||act.type==='quiz'){
    const total=act.responses.length||0;
    const counts=(act.options||[]).map((_,i)=>act.responses.filter(r=>r.choice===i).length);
    const bars=(act.options||[]).map((opt,i)=>{
      const pct=total?Math.round((counts[i]/total)*100):0;
      const correct=act.type==='quiz'&&act.status==='closed'&&act.correctIndex===i;
      return `<div class="poll-bar ${correct?'is-correct':''}"><div class="row spread"><span>${esc(opt)} ${correct?'✓':''}</span><b>${counts[i]} (${pct}%)</b></div><div class="poll-track"><div class="poll-fill" style="width:${pct}%"></div></div></div>`;
    }).join('');
    return `<div class="activity-card"><div class="row spread"><span class="eyebrow">${act.type==='quiz'?'Live quiz':'Live poll'} · ${esc(act.status)}</span><span class="muted">${total} response${total===1?'':'s'}</span></div><h3>${esc(act.question)}</h3><div class="stack">${bars}</div>${isPresenter?`<div class="row wrap" style="margin-top:8px">${act.status!=='live'?button('Go live','play','act-live','primary',`data-act="${act.id}"`):button('Close & reveal','check','act-close','',`data-act="${act.id}"`)}${button('QR Join','share','act-qr','',`data-act="${act.id}"`)}${button('Delete','trash','act-del','danger',`data-act="${act.id}"`)}</div>`:''}</div>`;
  }
  if(act.type==='wordcloud'){
    return `<div class="activity-card"><div class="row spread"><span class="eyebrow">Word cloud · ${esc(act.status)}</span><span class="muted">${act.responses.length} entries</span></div><h3>${esc(act.question)}</h3>${renderWordCloud(act.responses)}${isPresenter?`<div class="row wrap" style="margin-top:8px">${act.status!=='live'?button('Go live','play','act-live','primary',`data-act="${act.id}"`):button('Close','check','act-close','',`data-act="${act.id}"`)}${button('QR Join','share','act-qr','',`data-act="${act.id}"`)}${button('Delete','trash','act-del','danger',`data-act="${act.id}"`)}</div>`:''}</div>`;
  }
  const qs=[...act.responses].filter(q=>isPresenter||q.approved!==false).sort((a,b)=>(b.votes||0)-(a.votes||0));
  return `<div class="activity-card"><div class="row spread"><span class="eyebrow">Live Q&A · ${esc(act.status)}</span><span class="muted">${qs.length} questions</span></div><h3>${esc(act.question)}</h3><div class="qa-list">${qs.map(q=>`<div class="qa-item"><div><p>${esc(q.text)}</p><small class="muted">${esc(q.author||'Participant')} · ${q.votes||0} upvotes</small></div>${isPresenter?`<div class="row">${button(q.approved===false?'Approve':'Hide','check','qa-toggle','',`data-act="${act.id}" data-q="${q.id}"`)}${button('Remove','trash','qa-del','danger icon-only',`data-act="${act.id}" data-q="${q.id}"`)}</div>`:''}</div>`).join('')||'<p class="muted">No questions yet.</p>'}</div>${isPresenter?`<div class="row wrap" style="margin-top:8px">${act.status!=='live'?button('Open Q&A','play','act-live','primary',`data-act="${act.id}"`):button('Close Q&A','check','act-close','',`data-act="${act.id}"`)}${button('QR Join','share','act-qr','',`data-act="${act.id}"`)}${button('Delete','trash','act-del','danger',`data-act="${act.id}"`)}</div>`:''}</div>`;
}

export function activityCreateDialog(topicId){
  return {
    body:`<form id="activity-form" class="stack">
      <input type="hidden" name="topicId" value="${esc(topicId||'')}">
      <label class="field"><span>Activity type</span><select name="type" id="act-type-select"><option value="poll">Live Poll</option><option value="quiz">Live Quiz (with correct answer)</option><option value="wordcloud">Live Word Cloud</option><option value="qa">Live Audience Q&A</option></select></label>
      <label class="field"><span>Prompt / Question</span><input name="question" required maxlength="160" placeholder="What should we focus on next?"></label>
      <label class="field"><span>Options (one per line, for Poll/Quiz)</span><textarea name="options" rows="3" placeholder="Option A&#10;Option B&#10;Option C"></textarea></label>
      <label class="field"><span>Correct option number (1-based, Quiz only)</span><input name="correct" type="number" min="1" max="10" value="1"></label>
    </form>`,
    foot:`${button('Cancel',null,'dismiss')}<button class="btn primary" type="submit" form="activity-form">Add activity</button>`
  };
}

export function qrJoinDialog(sessionId,act){
  const url=activityJoinURL(sessionId);
  const relay=loadRelay().url;
  return {
    body:`<div class="stack">
      <p>Participants scan this QR code to join <b>${esc(act?.question||'Live session')}</b> in their browser — no app or account required.</p>
      ${qrSVG(url,210)}
      <label class="field"><span>Join link</span><input type="url" readonly value="${esc(url)}" id="join-url"></label>
      <div class="notice">${relay?`Cross-device relay configured: <code>${esc(relay)}</code>`:'<b>Sync mode:</b> Works immediately across tabs in this browser via BroadcastChannel. Because this site is hosted statically on GitHub Pages, cross-device phone sync requires configuring an optional WebSocket relay URL below.'}</div>
      <form id="relay-form" class="row"><input name="relay" type="url" placeholder="wss://your-relay.example.com" value="${esc(relay)}" style="flex:1;height:34px;border:1px solid var(--border);border-radius:8px;padding:0 8px"><button class="btn" type="submit">Save relay</button></form>
    </div>`,
    foot:`<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Open participant view</a>${button('Done','check','dismiss','primary')}`
  };
}

export function mountParticipantView(root,sessionId){
  document.title='Join Session · DashCanvas';
  const ch='BroadcastChannel' in window?new BroadcastChannel(`canvas-studio:live:${sessionId}`):null;
  let state=loadJSON(`canvas-studio:live-cache:${sessionId}`,null);
  const render=()=>{
    if(!state||!state.activity){
      root.innerHTML=`<main class="library-main"><section class="hero"><div><p class="eyebrow">Live Audience</p><h1>Waiting for presenter…</h1><p>Keep this page open. As soon as the presenter launches a poll, quiz, word cloud, or Q&A, it will appear here.</p></div></section></main>`;
      return;
    }
    const act=state.activity;
    let body='';
    if(act.type==='poll'||act.type==='quiz'){
      body=`<div class="stack">${(act.options||[]).map((o,i)=>`<button type="button" class="btn" data-vote="${i}">${esc(o)}</button>`).join('')}</div>`;
    }else if(act.type==='wordcloud'){
      body=`<form id="part-word-form" class="stack"><input name="word" required maxlength="40" placeholder="Type 1-3 words…"><button class="btn primary" type="submit">Send response</button></form>`;
    }else{
      const qs=(act.responses||[]).filter(q=>q.approved!==false);
      body=`<form id="part-qa-form" class="stack"><input name="author" maxlength="40" placeholder="Your name (optional)"><textarea name="text" required maxlength="240" placeholder="Ask a question…"></textarea><button class="btn primary" type="submit">Submit question</button></form><div class="qa-list" style="margin-top:12px">${qs.map(q=>`<div class="qa-item"><div><p>${esc(q.text)}</p><small class="muted">${esc(q.author||'Participant')} · ${q.votes||0} votes</small></div><button type="button" class="btn" data-upvote="${q.id}">▲ ${q.votes||0}</button></div>`).join('')}</div>`;
    }
    root.innerHTML=`<main class="library-main" style="max-width:560px"><div class="presenter-panel"><p class="eyebrow">${esc(state.title||'Live session')}</p><h2>${esc(act.question)}</h2>${body}<p role="status" class="muted" id="part-status"></p></div></main>`;
  };
  const send=(payload)=>{
    ch?.postMessage({type:'response',payload});
    const s=document.querySelector('#part-status');if(s)s.textContent='Response sent!';
  };
  root.addEventListener('click',e=>{
    const v=e.target.closest('[data-vote]');if(v)send({actId:state.activity.id,kind:'choice',choice:Number(v.dataset.vote)});
    const u=e.target.closest('[data-upvote]');if(u)send({actId:state.activity.id,kind:'upvote',qId:u.dataset.upvote});
  });
  root.addEventListener('submit',e=>{
    e.preventDefault();
    if(e.target.id==='part-word-form'){const fd=new FormData(e.target);send({actId:state.activity.id,kind:'word',text:fd.get('word')});e.target.reset();}
    if(e.target.id==='part-qa-form'){const fd=new FormData(e.target);send({actId:state.activity.id,kind:'qa',id:uid(),author:fd.get('author')||'Participant',text:fd.get('text'),votes:1,approved:true});e.target.reset();}
  });
  if(ch){
    ch.onmessage=({data})=>{if(data?.type==='live-state'){state=data;saveJSON(`canvas-studio:live-cache:${sessionId}`,state);render();}};
    ch.postMessage({type:'join-ping'});
  }
  render();
}
