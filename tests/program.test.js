// Run with: node tests/program.test.js
// Checks the program engine: rolling weeks, fixed sets and reps (linear
// progression, weight chosen on the day), missed-week tags, swaps.
const assert=require('node:assert/strict');
const P=require('../js/program.js');

const cfg={...P.DEFAULT_PROGRAM,acc:{latl:30,carry:50,stepd:0,incl:95,row:100,pallof:30},kbKg:20,vestLb:15};
const at=s=>P.parseDay(s);
const rxOf=(sess,key)=>{const st=sess.steps.find(s=>s.exs.some(e=>e.key===key));return st};
const setsReps=(st,i=0)=>st.exs[i].sets.length+'×'+(st.exs[i].sets[0].reps??st.exs[i].sets[0].secs);
const W=d=>P.weekForDate(at(d),cfg);

// Every week is the same: numbered from the start date, no cycles, deloads or trip.
const WEEKS=[['Week 1','2026-10-26'],['Week 2','2026-11-04'],['Week 5','2026-11-26'],['Week 7','2026-12-07'],['Week 9','2026-12-21'],['Week 14','2027-01-25']];
for(const [label,date] of WEEKS){
  const w=W(date);
  assert.equal(w.label,label,date);assert.equal(w.kind,'build',label);assert.equal(w.missed,null,label);
  const lowerA=P.buildSession('lowerA',w,cfg),upperA=P.buildSession('upperA',w,cfg),lowerB=P.buildSession('lowerB',w,cfg),upperB=P.buildSession('upperB',w,cfg);
  // Main lifts: 3×5, no prefilled weight (you choose it), 90 s rest, no warm-up ramp.
  for(const [s,k] of [[lowerA,'squat'],[upperA,'bench'],[lowerB,'deadlift'],[upperB,'ohp']]){
    const st=rxOf(s,k);assert.equal(setsReps(st),'3×5',label+' '+k);assert.equal(st.rx,'3×5',label+' '+k+' rx');
    assert.equal(st.rest,90,label+' rest');assert.equal(st.exs[0].sets[0].weight,0,label+' no prefilled weight');assert.equal(st.warmup.length,0);
  }
  // Accessories: 3 sets in the 8–10 range.
  for(const [s,k] of [[lowerA,'latl'],[upperB,'incl'],[upperB,'row'],[lowerB,'stepd']]){
    const st=rxOf(s,k);assert.equal(setsReps(st),'3×8',label+' '+k);assert.match(st.rx,/^3×8–10/,label+' '+k+' rx');assert.equal(st.rest,90);
  }
  // Session order: mobility 10 → lifting → incline walk 25.
  for(const s of [lowerA,upperA,lowerB,upperB]){
    assert.equal(s.steps[0].exs[0].key,'mobility');assert.equal(s.steps[0].targetMin,10);
    const last=s.steps[s.steps.length-1];assert.equal(last.exs[0].key,'inclwalk');assert.equal(last.targetMin,25,label+' walk');
  }
  assert.deepEqual(P.weekLayout(w).map(d=>d.am+'/'+d.pm),['lightKB/lowerA','fullSS/upperA','fullSS/null','lightKB/lowerB','fullSS/upperB','hike/null','absStretch/rest']);
}
assert.equal(P.restSec(),90);
assert.equal(rxOf(P.buildSession('lowerA',W('2026-12-07'),cfg),'latl').rx,'3×8–10/side @ 30 lb');
assert.equal(rxOf(P.buildSession('upperB',W('2026-12-07'),cfg),'incl').rx,'3×8–10 @ 95 lb');

// Session-specific work is the same every week.
const w0=W('2026-10-26'),lowerA0=P.buildSession('lowerA',w0,cfg),lowerB0=P.buildSession('lowerB',w0,cfg),upperA0=P.buildSession('upperA',w0,cfg),upperB0=P.buildSession('upperB',w0,cfg);
assert.equal(setsReps(rxOf(lowerA0,'box')),'4×5');assert.equal(rxOf(lowerA0,'box').rest,60);
assert.equal(setsReps(rxOf(lowerA0,'wall')),'2×90');
assert.equal(setsReps(rxOf(lowerB0,'nordic')),'3×5');assert.equal(rxOf(lowerB0,'nordic').rest,90);
assert.match(rxOf(lowerB0,'stepd').rx,/5 s lower/);
const sup=rxOf(upperA0,'pullup');
assert.equal(sup.exs.length,2);assert.equal(setsReps(sup,0),'3×5');assert.equal(setsReps(sup,1),'3×8');
const carry=rxOf(upperA0,'carry');
assert.equal(carry.exs[0].sets.length,3);assert.equal(carry.rest,60);assert.match(carry.rx,/40 m\/side/);
const pallof=rxOf(upperB0,'pallof');
assert.equal(setsReps(pallof),'2×10');assert.equal(pallof.rest,45);assert.equal(pallof.rx,'2×10/side @ 30 lb');

// Kettlebell intervals and core holds: a repeating 4-week wave, lined up so
// the weeks of Dec 7 and Dec 14 keep the 40/70 and 35/65 they already had.
const iv=d=>{const s=P.buildSession('fullSS',W(d),cfg);return s.steps.filter(x=>x.kind==='interval').map(x=>x.every).join('/')};
assert.deepEqual(['2026-11-30','2026-12-07','2026-12-14','2026-12-21','2026-12-28'].map(iv),['45/75','40/70','35/65','30/60','45/75']);
const ss=P.buildSession('fullSS',w0,cfg);
assert.deepEqual(ss.steps.map(s=>s.kind+':'+(s.targetMin||s.rounds)),['block:3','interval:10','interval:10','block:4']);
assert.ok(ss.estMin.total<=30,'S&S morning under 30 min: '+ss.estMin.total);
assert.equal(ss.steps[1].restAfter,60);
const light=P.buildSession('lightKB',w0,cfg);
assert.equal(setsReps(light.steps[1]),'1×10');assert.equal(setsReps(light.steps[2]),'5×10');
assert.deepEqual(light.steps.map(s=>s.exs[0].key),['kbwarm','tgu','swing2','twist','sideplank','hollow','stretch']);
assert.ok(light.estMin.total<=30,'light KB morning under 30 min: '+light.estMin.total);
const sideHold=d=>P.buildSession('lightKB',W(d),cfg).steps.find(s=>s.exs[0].key==='sideplank').exs[0].sets[0].secs;
assert.deepEqual(['2026-11-30','2026-12-07','2026-12-14','2026-12-21','2026-12-28'].map(sideHold),[30,35,40,45,30]);
const sun=P.buildSession('absStretch',w0,cfg);
assert.equal(sun.steps.find(s=>s.exs[0].key==='twist').exs[0].sets.length,3);
assert.ok(sun.estMin.total<=25,'Sunday abs + stretch ~20 min: '+sun.estMin.total);

// Today lookup, before the start date, and a calendar that was pushed back.
assert.equal(P.todayPlan(at('2026-10-29'),cfg).pm,'lowerB');
assert.equal(P.todayPlan(at('2026-10-20'),cfg).before,true);
assert.equal(P.weekForDate(at('2026-11-02'),{...cfg,offsetWeeks:1}).label,'Week 1');

// Missed weeks: tagged by their Monday, nothing else about the week changes.
const mc={...cfg,missedWeeks:{'2026-11-23':'Sick'}};
const sick=P.weekForDate(at('2026-11-26'),mc);
assert.equal(sick.missed,'Sick');assert.equal(sick.label,'Week 5');
assert.equal(P.weekForDate(at('2026-11-30'),mc).missed,null);
assert.equal(P.buildSession('lowerA',sick,mc).steps.length,P.buildSession('lowerA',W('2026-11-30'),cfg).steps.length);
assert.ok(P.MISSED_REASONS.includes('Sick')&&P.MISSED_REASONS.includes('Trip'));

// Timeline: six weeks back, this one, two ahead.
assert.deepEqual(P.timelineWeeks(cfg,at('2026-12-07')).map(w=>w.idx),[0,1,2,3,4,5,6,7,8]);
assert.deepEqual(P.timelineWeeks(cfg,at('2027-03-15')).map(w=>w.idx),[14,15,16,17,18,19,20,21,22]);

console.log('program engine: '+WEEKS.length+' weeks, sessions, wave, missed weeks, timeline passed');

// Incline walk vest: off by default, adjustable.
assert.equal(P.DEFAULT_PROGRAM.vestLb,0);
const walkOf=c=>{const st=P.buildSession('lowerA',w0,c).steps;return st[st.length-1]};
assert.equal(walkOf({...cfg,vestLb:0}).rx,'25 min');assert.equal(walkOf({...cfg,vestLb:0}).vest,true);
assert.equal(walkOf({...cfg,vestLb:15}).exs[0].sets[0].weight,15);

// Equipment swaps: own exercise id and last-used weight; nothing prefilled
// when there's no history (main lifts have no program weight to estimate from).
const benchStep=(eq,last)=>P.buildSession('upperA',w0,{...cfg,equip:{bench:eq}},{lastWeight:()=>last}).steps[1];
let bs=benchStep('bb',null);assert.equal(bs.equipCur,'bb');assert.deepEqual(bs.equipOpts,['bb','db','kb']);assert.equal(bs.exs[0].exerciseId,'c1');
bs=benchStep('db',55);assert.equal(bs.exs[0].exerciseId,'c5');assert.equal(bs.exs[0].sets[0].weight,55);assert.equal(bs.estimate,false);
assert.equal(bs.rx,'3×5 @ 55 lb each');assert.equal(bs.exs[0].perHand,true);
bs=benchStep('db',null);assert.equal(bs.exs[0].sets[0].weight,0);assert.equal(bs.estimate,false);assert.equal(bs.rx,'3×5');
bs=benchStep('kb',null);assert.equal(bs.exs[0].unit,'kg');assert.equal(bs.exs[0].sets[0].weight,0);
const rowStep=P.buildSession('upperB',w0,{...cfg,equip:{row:'db'}},{}).steps[3];
assert.equal(rowStep.rx,'3×8–10/side @ 50 lb');assert.equal(rowStep.acc,null);   // estimated from the cable weight
const carryKB=P.buildSession('upperA',w0,{...cfg,equip:{carry:'kb'}},{}).steps[3];
assert.equal(carryKB.exs[0].unit,'s');assert.equal(carryKB.exs[0].wUnit,'kg');assert.equal(carryKB.exs[0].sets[0].weight,22);
assert.equal(P.buildSession('upperA',w0,{...cfg,equip:{bench:'bogus'}},{}).steps[1].equipCur,'bb');

console.log('program engine: swaps, vest passed');

// Pull-ups / dips: own reps and weight, +1 rep when every set hits, then +5 lb.
const supOf=c=>P.buildSession('upperA',w0,c).steps[2];
let su=supOf(cfg);assert.equal(su.rx,'3×5 pull-ups · 3×8 dips');assert.equal(su.addWeight,true);assert.equal(su.bwPlan,true);
assert.deepEqual(su.exs.map(e=>e.sets[0].reps),[5,8]);
su=supOf({...cfg,bw:{pullup:{reps:7,add:5},dip:{reps:10,add:0}}});assert.equal(su.rx,'3×7 pull-ups +5 lb · 3×10 dips');assert.equal(su.exs[0].sets[0].weight,5);
const done=(r)=>r.map(n=>({done:true,reps:n}));
assert.deepEqual(P.bwNext('pullup',{reps:5},done([5,5,5])),{reps:6});
assert.equal(P.bwNext('pullup',{reps:5},done([5,5,4])),null);
assert.equal(P.bwNext('pullup',{reps:5},[{done:true,reps:5},{done:false,reps:5}]),null);
assert.deepEqual(P.bwNext('pullup',{reps:8},done([8,8,8])),{suggestAdd:true});
assert.deepEqual(P.bwNext('dip',{reps:11},done([12,11,11])),{reps:12});

// Nordic curls take added weight, starting from the last used.
const nd=P.buildSession('lowerB',w0,cfg,{lastWeight:id=>id==='h9'?10:null}).steps.find(s=>s.exs[0].key==='nordic');
assert.equal(nd.addWeight,true);assert.equal(nd.exs[0].sets[0].weight,10);assert.ok(/\+10 lb$/.test(nd.rx));

// Swing style: S&S one-arm by default, light KB two-hand; both switchable.
const ssSw=c=>P.buildSession('fullSS',w0,c).steps[1],lkSw=c=>P.buildSession('lightKB',w0,c).steps[2];
assert.equal(ssSw(cfg).exs[0].key,'swing1');assert.equal(ssSw(cfg).sideLabel,'hand');assert.equal(ssSw(cfg).equipCur,'1h');
assert.equal(ssSw({...cfg,equip:{swingSS:'2h'}}).exs[0].key,'swing2');assert.equal(ssSw({...cfg,equip:{swingSS:'2h'}}).sideLabel,null);
assert.equal(lkSw(cfg).exs[0].key,'swing2');assert.equal(lkSw({...cfg,equip:{swingLight:'1h'}}).title,'One-arm swing');

console.log('program engine: pull-up plan, nordic weight, swing style passed');
