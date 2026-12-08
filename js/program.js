// ============================================================
// SKI SEASON BUILD: program engine
// ============================================================
// Pure functions: given a date and the program settings, work out which week
// it is and what every session prescribes. No DOM, no storage, so it can be
// tested on its own (see tests/program.test.js).
//
// Linear progression (Dec 2026, replacing the old cycles of rising sets at a
// fixed weight): every week is the same shape, counted from the start date.
// Main lifts are always 3×5 and accessories 3×8–10; the weight is whatever
// you choose on the day, with last time's numbers shown on the set screen.
// A week that didn't happen is tagged with a reason (missedWeeks) instead of
// being scheduled as a deload or trip. Kettlebell intervals and core holds
// still tighten over a repeating 4-week wave.

const PROGRAM_START_DEFAULT='2026-10-26';

const DEFAULT_PROGRAM={
  key:'program',
  startDate:PROGRAM_START_DEFAULT,
  offsetWeeks:0,          // legacy: weeks the calendar was pushed back by "Repeat this week"
  acc:{latl:0,carry:0,stepd:0,incl:0,row:0,pallof:0},   // optional prefill; 0 = type it in on the day
  // Pull-ups and dips: reps per set climb 1 a week (see BW_PLAN), then weight.
  bw:{pullup:{reps:5,add:0},dip:{reps:8,add:0}},
  // Weeks that didn't happen, by their Monday: {'2026-11-23':'Sick'}. Shown on the timeline.
  missedWeeks:{},
  kbKg:16,
  vestLb:0,               // incline-walk vest; 0 = no vest (set on the walk screen)
  equip:{},               // swaps that stick, e.g. {bench:'db', swingSS:'2h'} (see VARIANTS)
};
const MISSED_REASONS=['Sick','Trip','Injury','Busy'];

// ---- dates (local calendar days, no time-of-day or DST surprises) ----
function parseDay(s){const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d,12)}
function fmtDay(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function addDays(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x}
function daysBetween(a,b){return Math.round((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/864e5)}
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function fmtRange(start,end){
  const a=MON[start.getMonth()]+' '+start.getDate();
  const b=(end.getMonth()===start.getMonth()?'':MON[end.getMonth()]+' ')+end.getDate();
  return a+' – '+b;
}

// ---- the weeks ----
const WEEK_FOCUS='Main lifts 3×5, accessories 3×8–10. You pick the weight; last time is shown on each lift.';
// Kettlebell intervals and core holds run a 4-week wave. The +3 keeps the week
// of the switch to linear progression (Dec 7, 2026) on the step it already had.
const waveStep=idx=>(idx+3)%4;

// Returns the week descriptor for a 0-based week index (null before the start).
function weekAt(idx,cfg){
  if(idx<0)return null;
  const start=addDays(programStart(cfg),idx*7),n=idx+1;
  const w={idx,kind:'build',i:waveStep(idx),id:'wk'+n,label:'Week '+n,short:'W'+n,focus:WEEK_FOCUS};
  w.start=fmtDay(start);w.end=fmtDay(addDays(start,6));w.dates=fmtRange(start,addDays(start,6));
  w.missed=(cfg.missedWeeks||{})[w.start]||null;
  return w;
}

function programStart(cfg){return addDays(parseDay(cfg.startDate||PROGRAM_START_DEFAULT),7*(cfg.offsetWeeks||0))}

// Week index and day-of-week (0 = Mon) for a date.
function locate(date,cfg){
  const days=daysBetween(programStart(cfg),date);
  return {weekIdx:Math.floor(days/7),dow:((days%7)+7)%7,before:days<0,daysUntil:-days};
}
function weekForDate(date,cfg){return weekAt(locate(date,cfg).weekIdx,cfg)}

// The weeks to show on the timeline: six back, this one, two ahead.
function timelineWeeks(cfg,today){
  const cur=Math.max(0,locate(today,cfg).weekIdx),first=Math.max(0,cur-6);
  const out=[];for(let i=0;i<9;i++)out.push(weekAt(first+i,cfg));
  return out;
}

// ---- prescriptions ----
const MAIN_SETS=3,MAIN_REPS=5;
const ACC_SETS=3,ACC_REPS=[8,10];        // work in the range; you decide when to add weight
const REST_SEC=90;
function restSec(){return REST_SEC}

function kbIntervals(w){return {swing:[45,40,35,30][w.i],tgu:[75,70,65,60][w.i]}}

// Exercise catalogue. libId links to the exercise library so history and
// personal bests line up with older logs of the same lift.
const PX={
  squat:{name:'Back squat',libId:'q1',body:'Quads',equip:'Barbell',cue:'Brace, sit between your heels, drive up through mid-foot.'},
  bench:{name:'Bench press',libId:'c1',body:'Chest',equip:'Barbell',cue:'Shoulder blades pinned, bar to lower chest, press back over the shoulders.'},
  deadlift:{name:'Deadlift',libId:'b4',body:'Back',equip:'Barbell',cue:'Bar over mid-foot, push the floor away, lock out with glutes.'},
  ohp:{name:'Overhead press',libId:'s1',body:'Shoulders',equip:'Barbell',cue:'Squeeze glutes, press straight up, head through at the top.'},
  box:{name:'Box jump',libId:'ssb_box',body:'Quads',equip:'Bodyweight',cue:'Land soft and quiet; step down, never jump down.'},
  latl:{name:'Lateral lunge',libId:'ssb_latlunge',body:'Quads',equip:'Dumbbell',cue:'Step wide, sit back into one hip, keep the other leg straight.'},
  wall:{name:'Wall sit',libId:'ssb_wallsit',body:'Quads',equip:'Bodyweight',cue:'Thighs parallel, back flat on the wall, breathe like you are riding.'},
  pullup:{name:'Pull-up',libId:'b18',body:'Back',equip:'Bodyweight',cue:'Dead hang to chin over bar; no kipping.'},
  dip:{name:'Dip',libId:'c18',body:'Chest',equip:'Bodyweight',cue:'Shoulders down, lower until upper arms are parallel.'},
  carry:{name:'Suitcase carry',libId:'ssb_carry',body:'Core',equip:'Dumbbell',cue:'Heavy dumbbell in one hand; walk tall without leaning.'},
  stepd:{name:'Step-down',libId:'ssb_stepdown',body:'Quads',equip:'Dumbbell',cue:'Lower the free heel to the floor slowly, knee tracking over toes.'},
  nordic:{name:'Nordic curl',libId:'h9',body:'Hamstrings',equip:'Bodyweight',cue:'Kneel with heels anchored, lower your torso slowly with your hamstrings. Use a band at first.'},
  incl:{name:'Incline bench',libId:'c2',body:'Chest',equip:'Barbell',cue:'Low incline, elbows slightly tucked, touch upper chest.'},
  row:{name:'Seated row',libId:'b13',body:'Back',equip:'Cable',cue:'Chest up, pull to the belly button, pause, control back.'},
  pallof:{name:'Pallof press',libId:'co7',body:'Core',equip:'Cable',cue:'Press the handle straight out and resist the twist.'},
  mobility:{name:'Mobility',libId:'ssb_mobility',body:'Core',equip:'Bodyweight',cue:'Hips, ankles, T-spine. Easy movement, no stretching to pain.'},
  inclwalk:{name:'Incline walk',libId:'cd2',body:'Cardio',equip:'Cardio Machine',isCardio:true,cue:'Steep incline, steady pace, no holding the rails.'},
  kbwarm:{name:'KB warm-up',libId:'ssb_mobility',body:'Core',equip:'Kettlebell',cue:'Halos, goblet squat pry, hip bridges.'},
  swing1:{name:'One-arm swing',libId:'h11',body:'Hamstrings',equip:'Kettlebell',cue:'Hike the bell back, snap the hips, float it to chest height.'},
  tgu:{name:'Turkish get-up',libId:'co20',body:'Core',equip:'Kettlebell',cue:'Eyes on the bell, arm locked, slow and deliberate both ways.'},
  swing2:{name:'Two-hand swing',libId:'h11',body:'Hamstrings',equip:'Kettlebell',cue:'Easy and crisp; hips do the work, arms are ropes.'},
  twist:{name:'Russian twist',libId:'co14',body:'Core',equip:'Bodyweight',cue:'Sit tall and lean back a little; turn your ribs side to side, not just your arms. Feet up makes it harder. Holding a weight is optional.'},
  deadbug:{name:'Dead bug',libId:'co18',body:'Core',equip:'Bodyweight',cue:'Low back pressed to the floor; reach opposite arm and leg slowly, exhale as you reach.'},
  sideplank:{name:'Side plank',libId:'co10',body:'Core',equip:'Bodyweight',cue:'Straight line ankle to ear, hips high. Alternate sides each set.'},
  hollow:{name:'Hollow hold',libId:'ssb_hollow',body:'Core',equip:'Bodyweight',cue:'Low back glued down, arms and legs long and just off the floor. Bend the knees to make it easier.'},
  stretch:{name:'Stretch',libId:'ssb_stretch',body:'Core',equip:'Bodyweight',cue:'Hip flexors, hamstrings, calves, upper back: 30–45 s each, slow breathing.'},
  walk:{name:'Walk',libId:'ssb_walk',body:'Cardio',equip:'Bodyweight',isCardio:true,cue:'Easy pace, nose breathing.'},
  hike:{name:'Hike / ruck',libId:'ssb_hike',body:'Cardio',equip:'Bodyweight',isCardio:true,cue:'Pack on, hills if you can; slow on the downhills.'},
};

// Library entries for the new exercises (merged into the app's exercise list).
const PROGRAM_EXERCISES=[
  {id:'ssb_box',name:'Box Jump',body:'Quads',equip:'Bodyweight'},
  {id:'ssb_latlunge',name:'Lateral Lunge',body:'Quads',equip:'Dumbbell'},
  {id:'ssb_wallsit',name:'Wall Sit',body:'Quads',equip:'Bodyweight'},
  {id:'ssb_carry',name:'Suitcase Carry',body:'Core',equip:'Dumbbell'},
  {id:'ssb_stepdown',name:'Tempo Step-Down',body:'Quads',equip:'Dumbbell'},
  {id:'ssb_mobility',name:'Mobility',body:'Core',equip:'Bodyweight'},
  {id:'ssb_walk',name:'Walk',body:'Cardio',equip:'Bodyweight',isCardio:true},
  {id:'ssb_hike',name:'Hike / Ruck',body:'Cardio',equip:'Bodyweight',isCardio:true},
  {id:'ssb_hollow',name:'Hollow Hold',body:'Core',equip:'Bodyweight'},
  {id:'ssb_stretch',name:'Stretch',body:'Core',equip:'Bodyweight'},
  {id:'ssb_dbsquat',name:'Dumbbell Squat',body:'Quads',equip:'Dumbbell'},
  {id:'ssb_dbdead',name:'Dumbbell Deadlift',body:'Back',equip:'Dumbbell'},
  {id:'ssb_kbdead',name:'Kettlebell Deadlift',body:'Back',equip:'Kettlebell'},
  {id:'ssb_kbfloor',name:'Kettlebell Floor Press',body:'Chest',equip:'Kettlebell'},
  {id:'ssb_kbincl',name:'Kettlebell Incline Press',body:'Chest',equip:'Kettlebell'},
  {id:'ssb_kblatl',name:'Kettlebell Lateral Lunge',body:'Quads',equip:'Kettlebell'},
  {id:'ssb_kbstepd',name:'Kettlebell Step-Down',body:'Quads',equip:'Kettlebell'},
  {id:'ssb_kbcarry',name:'Kettlebell Suitcase Carry',body:'Core',equip:'Kettlebell'},
];

// ---- equipment swaps ----
// Lifts that can be done with other kit. Each variant is logged under its own
// exercise, so DB bench progress is tracked apart from barbell bench. `f` is
// the rough fraction of the program weight (lb) used to estimate a first
// weight when there's no history for that variant (per hand where perHand).
const EQUIP_LABEL={bb:'Barbell',db:'Dumbbell',kb:'Kettlebell',cable:'Cable','1h':'One-arm','2h':'Two-hand'};

// Pull-up / dip growth: hit the target on every set and next session's target
// is 1 rep higher; at the top, add 5 lb and drop back to the start.
const BW_PLAN={pullup:{start:5,top:8,label:'Pull-ups'},dip:{start:8,top:12,label:'Dips'}};
function bwNext(key,cur,sets){
  const plan=BW_PLAN[key];if(!plan||!sets.length)return null;
  if(!sets.every(x=>x.done&&(x.reps||0)>=cur.reps))return null;
  return cur.reps>=plan.top?{suggestAdd:true}:{reps:cur.reps+1};
}
const VARIANTS={
  squat:{base:'bb',opts:{bb:null,
    db:{name:'Dumbbell squat',libId:'ssb_dbsquat',equip:'Dumbbell',perHand:true,f:.3,cue:'Dumbbells at the shoulders or hanging; sit between your heels.'},
    kb:{name:'Kettlebell squat',libId:'q16',equip:'Kettlebell',kg:true,perHand:true,f:.3,cue:'Bells racked on the chest, elbows in; sit between your heels.'}}},
  bench:{base:'bb',opts:{bb:null,
    db:{name:'Dumbbell bench press',libId:'c5',equip:'Dumbbell',perHand:true,f:.4,cue:'Shoulder blades pinned; lower to the chest line, press up and slightly in.'},
    kb:{name:'Kettlebell floor press',libId:'ssb_kbfloor',equip:'Kettlebell',kg:true,perHand:true,f:.35,cue:'Lying on the floor, upper arms touch down each rep; wrists straight.'}}},
  deadlift:{base:'bb',opts:{bb:null,
    db:{name:'Dumbbell deadlift',libId:'ssb_dbdead',equip:'Dumbbell',perHand:true,f:.3,cue:'Dumbbells at your sides, hips back, flat back, stand tall.'},
    kb:{name:'Kettlebell deadlift',libId:'ssb_kbdead',equip:'Kettlebell',kg:true,perHand:true,f:.3,cue:'Bells between the feet, hips back, flat back, stand tall.'}}},
  ohp:{base:'bb',opts:{bb:null,
    db:{name:'Dumbbell shoulder press',libId:'s6',equip:'Dumbbell',perHand:true,f:.4,cue:'Glutes tight, press straight up, no leaning back.'},
    kb:{name:'Kettlebell press',libId:'s21',equip:'Kettlebell',kg:true,perHand:true,f:.4,cue:'Bells in the rack, forearms vertical, press and lock out.'}}},
  incl:{base:'bb',opts:{bb:null,
    db:{name:'Incline dumbbell press',libId:'c6',equip:'Dumbbell',perHand:true,f:.4,cue:'Low incline, elbows slightly tucked, press up over the shoulders.'},
    kb:{name:'Kettlebell incline press',libId:'ssb_kbincl',equip:'Kettlebell',kg:true,perHand:true,f:.35,cue:'Low incline, bells over the shoulders, wrists straight.'}}},
  row:{base:'cable',opts:{cable:null,
    db:{name:'Dumbbell row',libId:'b6',equip:'Dumbbell',perSide:true,f:.5,cue:'One hand on the bench, flat back, pull to the hip.'},
    kb:{name:'Kettlebell row',libId:'b22',equip:'Kettlebell',kg:true,perSide:true,f:.5,cue:'One hand on the bench, flat back, pull the bell to the hip.'}}},
  latl:{base:'db',opts:{db:null,
    kb:{name:'Kettlebell lateral lunge',libId:'ssb_kblatl',equip:'Kettlebell',kg:true,perHand:true,f:1,cue:'Bells at your sides or one in goblet; sit back into the hip.'}}},
  stepd:{base:'db',opts:{db:null,
    kb:{name:'Kettlebell step-down',libId:'ssb_kbstepd',equip:'Kettlebell',kg:true,f:1,cue:'Lower the free heel slowly, knee over toes.'}}},
  carry:{base:'db',opts:{db:null,
    kb:{name:'Kettlebell suitcase carry',libId:'ssb_kbcarry',equip:'Kettlebell',kg:true,f:1,cue:'Heavy bell in one hand; walk tall without leaning.'}}},
};
const KB_SIZES=[4,6,8,10,12,14,16,18,20,22,24,26,28,32,36,40,44,48];
function nearestBell(kg){return KB_SIZES.reduce((a,b)=>Math.abs(b-kg)<Math.abs(a-kg)?b:a)}
function estimateVariantWeight(baseLb,v){
  if(!baseLb)return 0;
  const lb=baseLb*v.f;
  return v.kg?nearestBell(lb/KG_TO_LB):Math.max(5,Math.round(lb/5)*5);
}

// Swaps a built step to the chosen equipment. opts.lastWeight(libId, unit)
// returns the last weight logged for that exercise (in that unit) or null.
function applyVariant(step,key,baseLb,cfg,opts){
  const V=VARIANTS[key];if(!V)return step;
  const cur=(cfg.equip&&cfg.equip[key]&&cfg.equip[key] in V.opts)?cfg.equip[key]:V.base;
  step.swap=key;step.equipOpts=Object.keys(V.opts);step.equipCur=cur;step.equipBase=V.base;
  if(cur===V.base)return step;
  const v=V.opts[cur],e=step.exs[0],unit=v.kg?'kg':'lb';
  const last=opts&&opts.lastWeight?opts.lastWeight(v.libId,unit):null;
  const wt=last>0?last:estimateVariantWeight(baseLb,v);
  step.estimate=!(last>0)&&wt>0;
  Object.assign(e,{name:v.name,exerciseId:v.libId,equip:v.equip,cue:v.cue||e.cue,perHand:!!v.perHand,wUnit:unit});
  if(v.perSide!=null)e.perSide=v.perSide;
  if(step.kind==='weights')e.unit=unit;
  for(const x of e.sets)x.weight=wt;
  step.title=v.name;step.warmup=[];step.acc=null;step.topReps=null;
  let rx=step.rx.replace(/ @ [^·]*$/,'');
  if(e.perSide&&!/\/side/.test(rx))rx=rx.replace(/^(\d+×\d+(?:–\d+)?)/,'$1/side');
  step.rx=rx+(wt?' @ '+wt+' '+unit+(v.perHand?' each':''):'');
  return step;
}

const MAIN_LIFTS=['squat','bench','deadlift','ohp'];
const ACCESSORIES={latl:'Lateral lunge (DB each hand)',carry:'Suitcase carry DB',stepd:'Step-down DB',incl:'Incline bench',row:'Seated row',pallof:'Pallof press'};
const KG_TO_LB=2.20462;

function ex(key,extra){
  const d=PX[key];
  return {key,exerciseId:d.libId,name:d.name,body:d.body,equip:d.equip,isCardio:!!d.isCardio,cue:d.cue,...extra};
}
function weightSets(n,weight,reps,extra){return Array.from({length:n},()=>({weight,reps,...extra}))}

// Each step is one screen in the runner. kinds:
//   weights  - set rows (weight × reps), rest countdown after each set
//   hold     - countdown (wall sit) or stopwatch (carry) per set, then rest
//   interval - fires every N s for 10 rounds (S&S), alternating sides
//   block    - count-up toward a target (mobility, walks, hikes)
function mainStep(key,w,cfg,opts){
  return applyVariant({kind:'weights',title:PX[key].name,main:key,rest:REST_SEC,
    rx:MAIN_SETS+'×'+MAIN_REPS,warmup:[],
    exs:[ex(key,{unit:'lb',sets:weightSets(MAIN_SETS,0,MAIN_REPS)})]},key,0,cfg,opts);
}
// Accessories default to the 8–10 range (sets start at 8); pass reps for a fixed count.
function accStep(key,accKey,w,cfg,{reps,sets,perSide,suffix,rest}={},opts){
  const range=reps==null;
  reps=reps??ACC_REPS[0];sets=sets??ACC_SETS;
  const wt=accKey?(cfg.acc[accKey]||0):0;
  const step={kind:'weights',title:PX[key].name,acc:accKey,rest:rest??REST_SEC,
    rx:sets+'×'+reps+(range?'–'+ACC_REPS[1]:'')+(perSide?'/side':'')+(suffix||'')+(wt?' @ '+wt+' lb':''),
    exs:[ex(key,{unit:'lb',perSide:!!perSide,perHand:key==='latl',sets:weightSets(sets,wt,reps)})]};
  return VARIANTS[key]?applyVariant(step,key,wt,cfg,opts):step;
}
function blockStep(key,mins,note){
  return {kind:'block',title:PX[key].name,targetMin:mins,rx:mins+' min'+(note?' · '+note:''),note,
    exs:[ex(key,{unit:'min',sets:[{reps:0}]})]};
}
// Incline walk: the vest is optional and set on the walk screen (0 = none).
function inclWalkStep(mins,cfg){
  const vest=cfg.vestLb||0;
  const st=blockStep('inclwalk',mins,vest?'vest '+vest+' lb':null);
  st.vest=true;st.exs[0].sets[0].weight=vest;
  return st;
}
// ~6 min core circuit for skiing: rotation (Russian twist), side-bending
// (side plank) and resisting arching (hollow). Holds get 5 s longer each
// week of the 4-week wave. Twists reuse last time's held weight (0 = bodyweight).
function absSteps(w,rounds,opts){
  const add=5*w.i,sp=30+add,ho=25+add;
  const holds=(n,sec)=>Array.from({length:n},()=>({weight:0,secs:sec}));
  return [
    {kind:'weights',title:PX.twist.name,rest:20,rx:rounds+'×10/side',addWeight:true,timeIt:true,
      exs:[ex('twist',{unit:'lb',perSide:true,sets:weightSets(rounds,(opts&&opts.lastWeight&&opts.lastWeight(PX.twist.libId,'lb'))||0,10)})]},
    {kind:'hold',mode:'countdown',title:PX.sideplank.name,rest:15,rx:rounds+'×'+sp+' s each side (alternate)',
      exs:[ex('sideplank',{unit:'s',sets:holds(rounds*2,sp)})]},
    {kind:'hold',mode:'countdown',title:PX.hollow.name,rest:20,rx:rounds+'×'+ho+' s',
      exs:[ex('hollow',{unit:'s',sets:holds(rounds,ho)})]},
  ];
}

const SESSION_META={
  lowerA:{name:'Lower A',sub:'Squat day',cat:'lower',slot:'pm',gym:true},
  upperA:{name:'Upper A',sub:'Bench day',cat:'upper',slot:'pm',gym:true},
  lowerB:{name:'Lower B',sub:'Deadlift day',cat:'lower',slot:'pm',gym:true},
  upperB:{name:'Upper B',sub:'Press day',cat:'upper',slot:'pm',gym:true},
  fullSS:{name:'Full S&S',sub:'Swings + get-ups on the clock',cat:'kb',slot:'am'},
  lightKB:{name:'Light KB',sub:'Get-ups, swings, abs, stretch',cat:'kb',slot:'am'},
  hike:{name:'Long hike / ruck',sub:'60–120 min with pack',cat:'hike',slot:'am'},
  easyHike:{name:'Easy hike',sub:'60 min, light pack',cat:'hike',slot:'am'},
  absStretch:{name:'Abs + stretch',sub:'Core circuit + long stretch',cat:'walk',slot:'am'},
  walk:{name:'Easy walk',sub:'30 min',cat:'walk',slot:'am'},
  tripDay:{name:'Walk + mobility',sub:'Keep it easy',cat:'walk',slot:'am'},
};

// opts.lastWeight(libId, unit): last logged weight, used when a lift is swapped
// to other equipment (see applyVariant).
function buildSession(id,w,cfg,opts){
  const meta=SESSION_META[id];if(!meta||!w)return null;
  const steps=[];
  if(meta.gym){
    steps.push(blockStep('mobility',10));
    if(id==='lowerA'){
      steps.push(accStep('box',null,w,cfg,{sets:4,reps:5,rest:60}));
      steps.push(mainStep('squat',w,cfg,opts));
      steps.push(accStep('latl','latl',w,cfg,{perSide:true},opts));
      steps.push({kind:'hold',mode:'countdown',title:PX.wall.name,rest:60,rx:'2×90 s',
        exs:[ex('wall',{unit:'s',sets:Array.from({length:2},()=>({weight:0,secs:90}))})]});
    }else if(id==='upperA'){
      steps.push(mainStep('bench',w,cfg,opts));
      const s=3,bw=cfg.bw||DEFAULT_PROGRAM.bw;
      const pu=bw.pullup||DEFAULT_PROGRAM.bw.pullup,dp=bw.dip||DEFAULT_PROGRAM.bw.dip;
      const part=(n,o,lbl)=>s+'×'+o.reps+' '+lbl+(o.add?' +'+o.add+' lb':'');
      steps.push({kind:'weights',title:'Pull-up + dip superset',acc:null,rest:REST_SEC,superset:true,addWeight:true,bwPlan:true,
        rx:part(s,pu,'pull-ups')+' · '+part(s,dp,'dips'),
        exs:[ex('pullup',{unit:'lb',sets:weightSets(s,pu.add||0,pu.reps)}),ex('dip',{unit:'lb',sets:weightSets(s,dp.add||0,dp.reps)})]});
      const cs=3,cw=cfg.acc.carry||0;
      steps.push(applyVariant({kind:'hold',mode:'stopwatch',title:PX.carry.name,acc:'carry',rest:60,rx:cs+'×40 m/side'+(cw?' @ '+cw+' lb':''),
        exs:[ex('carry',{unit:'s',perSide:true,distanceM:40,sets:Array.from({length:cs},()=>({weight:cw,secs:0}))})]},'carry',cw,cfg,opts));
    }else if(id==='lowerB'){
      steps.push(mainStep('deadlift',w,cfg,opts));
      steps.push(accStep('stepd','stepd',w,cfg,{perSide:true,suffix:' · 5 s lower'},opts));
      const nd=accStep('nordic',null,w,cfg,{sets:3,reps:5,rest:90});
      // Optional added weight (plate held to the chest); starts from what you used last.
      const nw=(opts&&opts.lastWeight&&opts.lastWeight(PX.nordic.libId,'lb'))||0;
      nd.addWeight=true;for(const x of nd.exs[0].sets)x.weight=nw;if(nw)nd.rx+=' +'+nw+' lb';
      steps.push(nd);
    }else if(id==='upperB'){
      steps.push(mainStep('ohp',w,cfg,opts));
      steps.push(accStep('incl','incl',w,cfg,{},opts));
      steps.push(accStep('row','row',w,cfg,{},opts));
      steps.push(accStep('pallof','pallof',w,cfg,{sets:2,reps:10,perSide:true,rest:45}));
    }
    steps.push(inclWalkStep(25,cfg));
  }else if(id==='fullSS'){
    const iv=kbIntervals(w),kg=cfg.kbKg||0;
    steps.push(blockStep('kbwarm',3));
    const two=((cfg.equip||{}).swingSS||'1h')==='2h';
    steps.push({kind:'interval',title:'Swings: 10 × 10'+(two?' two-hand':''),every:iv.swing,rounds:10,sideLabel:two?null:'hand',restAfter:60,
      swap:'swingSS',equipOpts:['1h','2h'],equipCur:two?'2h':'1h',kb:true,
      rx:'10 sets of 10, every '+iv.swing+' s · '+kg+' kg',exs:[ex(two?'swing2':'swing1',{unit:'kg',sets:weightSets(10,kg,10)})]});
    steps.push({kind:'interval',title:'Get-ups: 10 singles',every:iv.tgu,rounds:10,sideLabel:'side',kb:true,
      rx:'1 every '+iv.tgu+' s · '+kg+' kg',exs:[ex('tgu',{unit:'kg',sets:weightSets(10,kg,1)})]});
    steps.push(blockStep('stretch',4));
  }else if(id==='lightKB'){
    const kg=cfg.kbKg||0;
    steps.push(blockStep('kbwarm',3));
    steps.push({kind:'weights',title:'Turkish get-up',rest:0,rx:'10 singles, no clock · '+kg+' kg',kb:true,timeIt:true,
      exs:[ex('tgu',{unit:'kg',sets:weightSets(1,kg,10)})]});
    const one=((cfg.equip||{}).swingLight||'2h')==='1h';
    steps.push({kind:'weights',title:one?'One-arm swing':'Two-hand swing',rest:0,timeIt:true,rx:'5×10 easy'+(one?', alternate hands':'')+' · '+kg+' kg',
      swap:'swingLight',equipOpts:['1h','2h'],equipCur:one?'1h':'2h',kb:true,
      exs:[ex(one?'swing1':'swing2',{unit:'kg',sets:weightSets(5,kg,10)})]});
    steps.push(...absSteps(w,2,opts));
    steps.push(blockStep('stretch',4));
  }else if(id==='hike')steps.push(blockStep('hike',90,'60–120 min with pack'));
  else if(id==='easyHike')steps.push(blockStep('hike',60,'light pack'));
  else if(id==='absStretch'){steps.push(blockStep('mobility',3));steps.push(...absSteps(w,3,opts));steps.push(blockStep('stretch',6))}
  else if(id==='walk')steps.push(blockStep('walk',30));
  else if(id==='tripDay'){steps.push(blockStep('mobility',20));steps.push(blockStep('walk',30))}
  return {...meta,id,week:w,steps,estMin:estimateMinutes(steps,w)};
}

// Rough session length, same assumptions as the design reference:
// 90 s between gym exercises (30 s at home), ~25 s per main-lift set, warm-up ramp 5 min.
function estimateMinutes(steps,w){
  let sec=0,lift=0,liftCount=0,mob=0,cardio=0;
  for(const s of steps){
    if(s.kind==='block'){const m=s.targetMin*60;if(s.exs[0].key==='inclwalk'||s.exs[0].key==='walk'||s.exs[0].key==='hike')cardio+=m;else mob+=m;continue}
    const n=s.exs[0].sets.length,r=s.rest||0;let t=0;
    if(s.kind==='interval')t=s.every*s.rounds+(s.restAfter||0);
    else if(s.kind==='hold')t=n*(s.exs[0].sets[0].secs||60)*(s.exs[0].perSide?2:1)+(n-1)*r;
    else{
      const reps=s.exs[0].sets[0].reps||5,perRep=s.exs[0].key==='tgu'?50:s.exs[0].key==='twist'?2:s.main?5:s.superset?4.5:4;
      t=n*reps*perRep*(s.exs[0].perSide?2:1)*s.exs.length+(n-1)*r+(s.main?300:0);
    }
    lift+=t;liftCount++;
  }
  // Changeovers: ~90 s in the gym, ~30 s at home with one bell.
  if(liftCount>1)lift+=(liftCount-1)*(steps.some(s=>s.main)?90:30);
  sec=mob+lift+cardio;
  return {total:Math.round(sec/60),mob:Math.round(mob/60),lift:Math.round(lift/60),cardio:Math.round(cardio/60)};
}

// AM/PM plan for each day of a week (index 0 = Monday). null = nothing.
function weekLayout(w){
  if(!w)return [];
  return [
    {am:'lightKB',pm:'lowerA'},{am:'fullSS',pm:'upperA'},{am:'fullSS',pm:null},
    {am:'lightKB',pm:'lowerB'},{am:'fullSS',pm:'upperB'},{am:'hike',pm:null},{am:'absStretch',pm:'rest'}];
}

function todayPlan(date,cfg){
  const loc=locate(date,cfg);
  const w=weekAt(loc.weekIdx,cfg);
  if(!w)return {before:true,daysUntil:loc.daysUntil,week:null};
  const day=weekLayout(w)[loc.dow];
  return {week:w,dow:loc.dow,am:day.am,pm:day.pm};
}

if(typeof module!=='undefined')module.exports={DEFAULT_PROGRAM,MISSED_REASONS,VARIANTS,EQUIP_LABEL,BW_PLAN,bwNext,applyVariant,estimateVariantWeight,PX,PROGRAM_EXERCISES,MAIN_LIFTS,ACCESSORIES,KG_TO_LB,
  parseDay,fmtDay,addDays,weekAt,locate,weekForDate,timelineWeeks,restSec,kbIntervals,
  buildSession,weekLayout,todayPlan,SESSION_META,estimateMinutes};
