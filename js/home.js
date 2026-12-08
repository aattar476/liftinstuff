// ============================================================
// HOME: week banner, timeline, today's sessions, week grid
// + session preview, program settings, missed-week tags
// ============================================================

async function saveProgram(){await dbPut('settings',JSON.parse(JSON.stringify(state.program)));queueMacSync()}

const DOW=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const weekColor=w=>w.missed?'var(--line)':'var(--lower)';

function todaysLogged(sessionId,date){
  const k=dayKey(date||new Date());
  return state.workouts.find(w=>w.program&&w.program.sessionId===sessionId&&dayKey(new Date(w.startTime))===k);
}

function renderHome(){
  const cfg=state.program,today=new Date(),plan=todayPlan(today,cfg);
  const curIdx=plan.week?plan.week.idx:-1;
  const selIdx=state.homeWeekIdx!=null?state.homeWeekIdx:Math.max(0,curIdx);
  const sel=weekAt(selIdx,cfg);
  const banners=renderHomeBanners(plan);

  const track=timelineWeeks(cfg,today).map(w=>`<button class="tl-week ${w.idx===curIdx?'is-now':''}" style="--c:${weekColor(w)}" aria-pressed="${w.idx===selIdx}" onclick="selectHomeWeek(${w.idx})">
      <span class="wk">${w.label}</span><span class="dt num">${w.dates}</span>${w.idx===curIdx?'<span class="now">This week</span>':''}${w.missed?`<span class="missed">${esc(w.missed)}</span>`:''}</button>`).join('');

  const head=plan.before
    ?`<div class="sel-banner"><strong>Starts ${fmtDate(cfg.startDate+'T12:00')}</strong><span class="focus">${plan.daysUntil} day${plan.daysUntil===1?'':'s'} to go. Set your working weights in More → Program.</span></div>`
    :`<div class="sel-banner"><strong>${sel.label}</strong><span class="num">${sel.dates}</span><span class="focus">${sel.missed?'Missed: '+esc(sel.missed)+'. ':''}${sel.focus}</span>${selIdx!==curIdx?`<button class="link" onclick="selectHomeWeek(null)">Back to this week</button>`:''}</div>`;

  const todayCards=plan.before?'':`<section class="today">
      <div class="sec-head"><h2>Today</h2><span class="eyebrow">${DOW[plan.dow]} · ${today.toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span></div>
      ${renderTodayCard('AM',plan.am,plan.week)}
      ${renderTodayCard('PM',plan.pm,plan.week)}
    </section>`;

  const grid=weekLayout(sel).map((d,i)=>{
    const isToday=sel.idx===curIdx&&i===plan.dow;
    return `<div class="day ${isToday?'is-today':''}"><div class="day-h">${DOW[i]}<small class="num">${addDays(parseDay(sel.start),i).getDate()}</small></div>
      <div class="slot"><span class="when">AM</span>${chip(d.am,sel,i)}</div>
      <div class="slot"><span class="when">PM</span>${chip(d.pm,sel,i)}</div></div>`;
  }).join('');

  return `<div class="home">
    ${banners}
    <section class="timeline" aria-label="Program timeline">
      ${head}
      <div class="tl-track">${track}</div>
    </section>
    ${todayCards}
    <section>
      <div class="sec-head"><h2>${sel.idx===curIdx?'This week':sel.label}</h2>
        <div class="legend"><span><i class="sw" style="background:var(--kb)"></i>KB</span><span><i class="sw" style="background:var(--lower)"></i>Lower</span><span><i class="sw" style="background:var(--upper)"></i>Upper</span><span><i class="sw" style="background:var(--hike)"></i>Hike</span><span><i class="sw" style="background:var(--walk)"></i>Walk</span></div></div>
      <div class="week">${grid}</div>
      <button class="btn btn-ghost mt-8" onclick="state._sheet='missed';render()">${sel.missed?'Missed: '+esc(sel.missed)+' · change':'Missed this week? Add a reason'}</button>
    </section>
    ${state._sheet==='missed'?renderMissedSheet(sel):''}
  </div>`;
}

function renderHomeBanners(plan){
  const out=[];
  if(state.session)out.push(`<div class="banner accent"><span><b>${esc(state.session.name)}</b> is in progress.</span><button class="btn btn-sm" onclick="resumeSession()">Resume</button></div>`);
  if(state.pendingBackup)out.push(`<div class="banner"><span>The update saved a backup of your old data on this phone.</span><div class="banner-act"><button class="btn btn-sm" onclick="downloadPendingBackup()">Download it</button><button class="btn btn-sm btn-ghost" onclick="dismissPendingBackup()">Dismiss</button></div></div>`);
  if(exportOverdue())out.push(`<div class="banner"><span>${state.lastExport?'Last export was '+daysSince(state.lastExport)+' days ago':'You haven’t exported a backup yet'}. iPhones can wipe app data that sits unopened for a week.</span><button class="btn btn-sm" onclick="exportData()">Export now</button></div>`);
  return out.length?`<div class="banners">${out.join('')}</div>`:'';
}

function chip(id,w,dow){
  if(!id)return '<span class="chip none">—</span>';
  if(id==='rest')return '<span class="chip" style="--c:var(--walk)"><b>Rest</b></span>';
  const m=SESSION_META[id],sess=buildSessionFor(id,w);
  const sub=id==='fullSS'&&sess.steps[1]?sess.steps[1].every+' s swings':m.sub;
  return `<button class="chip" style="--c:${CAT_COLOR[m.cat]}" onclick="openPreview('${id}',${w.idx})"><b>${m.name}</b><i>${esc(sub)}</i></button>`;
}

function renderTodayCard(slot,id,w){
  if(!id)return '';
  if(id==='rest')return `<article class="card today-card muted-card" style="--c:var(--walk)"><div class="card-h"><span class="tag">${slot}</span></div><h3>Rest</h3><p class="muted">Nothing planned. Recover.</p></article>`;
  const sess=buildSessionFor(id,w),done=todaysLogged(id);
  const lines=sess.steps.filter(s=>s.kind!=='block'||!sess.gym).slice(0,sess.gym?5:4).map(s=>`<li><span>${esc(s.title)}</span><span class="num">${esc(s.rx)}</span></li>`).join('');
  const strip=sess.gym?renderStrip(sess):'';
  const inProgress=state.session&&state.session.program&&state.session.program.sessionId===id;
  return `<article class="card today-card" style="--c:${CAT_COLOR[sess.cat]}">
    <div class="card-h"><span class="tag">${slot} · ${esc(sess.sub)}</span><span class="total">≈ <b>${sess.estMin.total} min</b></span></div>
    <h3>${esc(sess.name)}</h3>
    ${strip}
    <ul class="rx-list">${lines}</ul>
    ${done?`<div class="done-note">Done · ${fmtDuration(done.durationSec||0)} · <button class="link" onclick="viewWorkout('${done.id}')">view</button></div>`
      :inProgress?`<button class="btn btn-big" onclick="resumeSession()">Resume</button>`
      :`<button class="btn btn-big" onclick="startProgramSession('${id}')">Start ${esc(sess.name)}</button>`}
  </article>`;
}

function renderStrip(sess){
  const e=sess.estMin,tot=Math.max(1,e.mob+e.lift+e.cardio),pct=v=>(v/tot*100).toFixed(1)+'%';
  return `<div class="strip" role="img" aria-label="Mobility ${e.mob} min, lifting ${e.lift} min, walk ${e.cardio} min">
    <div class="mob" style="width:${pct(e.mob)}">Mob ${e.mob}</div><div class="lift" style="width:${pct(e.lift)}">Lift ${e.lift}</div><div class="cardio" style="width:${pct(e.cardio)}">Walk ${e.cardio}</div></div>`;
}

function selectHomeWeek(idx){state.homeWeekIdx=idx;render()}
function resumeSession(){state.subPage=state.session.kind==='program'?'run':'active-workout';render()}

// ---- session preview ----
function openPreview(id,weekIdx){state._preview={id,weekIdx};state.subPage='preview';render()}
function renderPreview(){
  const {id,weekIdx}=state._preview,w=weekAt(weekIdx,state.program),sess=buildSessionFor(id,w);
  const rows=sess.steps.map(s=>`<tr><td><span class="ex">${esc(s.title)}</span>${s.exs[0].cue?`<span class="note">${esc(s.exs.map(e=>e.cue).join(' '))}</span>`:''}</td><td class="rx">${esc(s.rx)}</td></tr>`).join('');
  return `<article class="card" style="--c:${CAT_COLOR[sess.cat]}">
    <div class="card-h"><h3>${esc(sess.name)}</h3><span class="tag">${esc(w.label)} · ${esc(sess.sub)}</span></div>
    <div class="total">About <b>${sess.estMin.total} min</b></div>
    ${sess.gym?renderStrip(sess):''}
    <div class="scroll"><table class="sets"><thead><tr><th>Exercise</th><th>Prescription</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${sess.gym?`<div class="rule">Rest ${restSec()} s between sets.</div>`:''}
  </article>
  <button class="btn btn-big mt-12" onclick="state.subPage=null;startProgramSession('${id}',${weekIdx})">${state.session?'Resume current session':'Start this session now'}</button>`;
}

// ---- missed weeks ----
// Tag a week that didn't happen with why (sick, trip, ...). It only labels the
// week on the timeline; the calendar and the sessions stay as they are.
function renderMissedSheet(w){
  return `<div class="modal-overlay" onclick="if(event.target===this){state._sheet=null;render()}"><div class="modal" role="dialog" aria-label="Missed week">
    <div class="modal-title">Missed ${esc(w.label)}?</div>
    <p class="muted mb-12">${esc(w.dates)}. Pick why, so the gap makes sense later.</p>
    <div class="row2 mb-8">${MISSED_REASONS.map(r=>`<button class="btn ${w.missed===r?'':'btn-outline'}" onclick="setMissedWeek('${w.start}','${r}')">${r}</button>`).join('')}</div>
    <input type="text" class="mb-8" data-sid="missed-other" maxlength="24" placeholder="Other reason" value="${w.missed&&!MISSED_REASONS.includes(w.missed)?esc(w.missed):''}" onchange="setMissedWeek('${w.start}',this.value)">
    ${w.missed?`<button class="btn btn-danger-ghost mb-8" onclick="setMissedWeek('${w.start}','')">Not missed · clear</button>`:''}
    <button class="btn btn-outline" onclick="state._sheet=null;render()">Cancel</button>
  </div></div>`;
}
async function setMissedWeek(start,reason){
  const m={...(state.program.missedWeeks||{})};
  reason=String(reason||'').trim().slice(0,24);
  if(reason)m[start]=reason;else delete m[start];
  state.program.missedWeeks=m;
  await saveProgram();state._sheet=null;render();
}

// ---- program settings ----
function openProgramSettings(){state.subPage='program';render()}
function renderProgramSettings(){
  const p=state.program,w=weekForDate(new Date(),p);
  const num=(label,path,val,unit)=>`<label class="field"><span>${label}</span><span class="field-in"><input type="number" inputmode="decimal" data-sid="ps-${path}" value="${val||''}" placeholder="0" onfocus="this.select()" onchange="setProgramField('${path}',this.value)"><span class="unit">${unit}</span></span></label>`;
  return `<div class="card"><h3>Calendar</h3>
      <label class="field"><span>Program start (a Monday)</span><span class="field-in"><input type="date" data-sid="ps-start" value="${p.startDate}" onchange="setProgramStart(this.value)"></span></label>
      <p class="muted">Today is <b>${w?w.label:'before the start'}</b>${p.offsetWeeks?` · calendar pushed back ${p.offsetWeeks} week${p.offsetWeeks>1?'s':''} <button class="link" onclick="undoRepeat()">undo one</button>`:''}.</p>
    </div>
    <div class="card"><h3>Main lifts</h3>
      <p class="muted">Squat, bench, deadlift and overhead press are 3×5 every week. You choose the weight on the day; the set screen shows what you did last time.</p>
    </div>
    <div class="card"><h3>Kettlebell + vest</h3>
      ${num('Kettlebell','kbKg',p.kbKg,'kg')}${num('Vest','vestLb',p.vestLb,'lb')}
    </div>
    <div class="card"><h3>Pull-ups + dips</h3>
      <p class="muted mb-8">Reps per set go up 1 each time you hit them on every set (pull-ups to 8, dips to 12), then +5 lb and back to 5 / 8.</p>
      ${num('Pull-up reps','bw.pullup.reps',p.bw.pullup.reps,'reps')}${num('Pull-up added weight','bw.pullup.add',p.bw.pullup.add,'lb')}
      ${num('Dip reps','bw.dip.reps',p.bw.dip.reps,'reps')}${num('Dip added weight','bw.dip.add',p.bw.dip.add,'lb')}
    </div>
    <div class="card"><h3>Accessory weights</h3>
      <p class="muted mb-8">Optional. Leave at 0 to type the weight in on the day.</p>
      ${Object.entries(ACCESSORIES).map(([k,l])=>num(l,'acc.'+k,p.acc[k],'lb')).join('')}
    </div>`;
}
async function setProgramField(path,v){
  const keys=path.split('.'),n=parseFloat(v)||0,last=keys.pop();
  let o=state.program;for(const k of keys)o=o[k]=o[k]||{};
  o[last]=n;
  await saveProgram();
}
async function setProgramStart(v){if(!v)return;state.program.startDate=v;await saveProgram();render()}
async function undoRepeat(){state.program.offsetWeeks=Math.max(0,(state.program.offsetWeeks||0)-1);await saveProgram();render()}

// ---- backup reminders ----
const daysSince=iso=>Math.floor((Date.now()-new Date(iso).getTime())/864e5);
function exportOverdue(){
  if(state.workouts.length===0)return false;
  return !state.lastExport||daysSince(state.lastExport)>=14;
}
async function downloadPendingBackup(){
  const b=state.pendingBackup;if(!b)return;
  downloadJSON(b,'liftinstuff-before-update-'+b.createdAt.slice(0,10)+'.json');
  await dismissPendingBackup();
}
async function dismissPendingBackup(){
  if(state.pendingBackup){state.pendingBackup.acknowledged=true;await dbPut('backups',state.pendingBackup)}
  state.pendingBackup=null;render();
}
