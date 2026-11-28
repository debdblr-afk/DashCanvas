import {uid} from './model.mjs';
import {button,esc} from './ui.mjs';

export function commentsDialog(p,topic){
  const list=(p.comments||[]).filter(c=>!topic||c.topicId===topic.id);
  const title=topic?`Comments on “${topic.title}”`:'All presentation comments';
  return {
    title,
    body:`<div class="stack">
      <form id="comment-form" class="stack">
        <input type="hidden" name="topicId" value="${esc(topic?.id||'')}">
        <div class="fields-two"><input name="author" placeholder="Your name" maxlength="40" value="Presenter"><button class="btn primary" type="submit">Post comment</button></div>
        <textarea name="text" required maxlength="300" placeholder="Add feedback or review note…"></textarea>
      </form>
      <div class="qa-list">${list.map(c=>{
        const target=p.topics.find(t=>t.id===c.topicId);
        return `<div class="qa-item ${c.resolved?'is-resolved':''}"><div><p>${esc(c.text)}</p><small class="muted">${esc(c.author)} · ${target?esc(target.title):'General'} · ${c.resolved?'Resolved':'Open'}</small></div><div class="row">${button(c.resolved?'Reopen':'Resolve','check','comment-resolve','',`data-c="${c.id}"`)}${button('Delete','trash','comment-del','danger icon-only',`data-c="${c.id}"`)}</div></div>`;
      }).join('')||'<p class="muted">No comments yet.</p>'}</div>
    </div>`,
    foot:button('Close',null,'dismiss')
  };
}

export function accessDialog(p){
  const acc=p.access||{mode:'view',allowComments:true,passcode:''};
  return {
    body:`<form id="access-form" class="stack">
      <label class="field"><span>Sharing & access mode</span><select name="mode">
        <option value="private" ${acc.mode==='private'?'selected':''}>Private (only on this device)</option>
        <option value="view" ${acc.mode==='view'?'selected':''}>View only (anyone with link can view)</option>
        <option value="edit" ${acc.mode==='edit'?'selected':''}>Co-edit link (anyone with link can open & edit copy)</option>
      </select></label>
      <label class="field"><span>Optional viewer passcode</span><input name="passcode" maxlength="32" value="${esc(acc.passcode||'')}" placeholder="Leave blank for no passcode"></label>
      <label class="row" style="font-size:12px"><input type="checkbox" name="allowComments" ${acc.allowComments!==false?'checked':''}> Allow frame comments</label>
      <div class="notice"><b>Co-editing sync:</b> Opening this deck in multiple tabs syncs edits live via BroadcastChannel. For cross-device collaboration without a server, share an updated <code>.canvas.json</code> or configure a WebSocket relay in Live Activity settings.</div>
    </form>`,
    foot:`${button('Cancel',null,'dismiss')}<button class="btn primary" type="submit" form="access-form">Save access</button>`
  };
}

export function analyticsDialog(p){
  const views=p.analytics?.views||[];
  const total=views.length;
  const avgSec=total?Math.round(views.reduce((a,v)=>a+(v.durationMs||0),0)/total/1000):0;
  const rows=views.slice(0,20).map(v=>`<div class="file-line"><div><strong>${esc(v.viewer||'Guest viewer')}</strong><small>${new Date(v.startedAt).toLocaleString()} · ${Math.round((v.durationMs||0)/1000)}s · ${(v.framesVisited||[]).length}/${p.order.length} frames</small></div></div>`).join('');
  return {
    body:`<div class="stack">
      <div class="fields-two">
        <div class="stat-box"><span class="eyebrow">Total views</span><strong>${total}</strong></div>
        <div class="stat-box"><span class="eyebrow">Avg. duration</span><strong>${avgSec}s</strong></div>
      </div>
      <div class="file-list">${rows||'<p class="muted">No presentation views recorded yet. Present this deck or open a shared link to record viewer engagement.</p>'}</div>
    </div>`,
    foot:`${total?button('Export CSV','download','analytics-csv'):''}${button('Close','check','dismiss','primary')}`
  };
}

export function recordViewSession(p,viewer='Local presenter'){
  const started=Date.now(),visited=new Set();
  const entry={id:uid(),viewer,startedAt:new Date(started).toISOString(),durationMs:0,framesVisited:[]};
  p.analytics=p.analytics||{views:[]};
  p.analytics.views.unshift(entry);
  if(p.analytics.views.length>50)p.analytics.views.length=50;
  return {
    visit(step){if(step>=0&&!visited.has(step)){visited.add(step);entry.framesVisited=[...visited];}entry.durationMs=Date.now()-started;},
    finish(){entry.durationMs=Date.now()-started;}
  };
}
