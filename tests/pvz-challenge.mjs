// node --test tests/pvz-challenge.mjs
// Set PVZ_TIMING_JSON to exercise a generated archive + study in the same tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html = readFileSync(new URL('../site/pvz-timing.template.html',import.meta.url),'utf8');
const script = html.split('<script>')[1].split('</script>')[0];

// Compact controller fixture. Only the two decision points need target details.
// Arrays and row numbers here follow the input log's zero-based convention.
function fixture(){
  const levels = ['pe_p6_cycle','no_cob_ch6_ice'].map((level_id,i)=>{
    const waves = Array.from({length:8},(_,j)=>{
      const spawn_cs = i ? 350+900*j : 420+601*j;
      return {spawn_cs,start_cs:spawn_cs+(i?40:60),end_cs:spawn_cs+(i?260:240)};
    });
    const shot = (wave_index,tick_cs,row,col,action='cob')=>({
      wave_index,tick_cs,row,col,action,window_hit:true,live_targets:[],
      impact_cs:tick_cs+(action==='cob'?373:action==='ice_shroom'?298:100)
    });
    const make = (agent_id,tick_cs,actions,losses=[])=>({agent_id,actions,losses,
      summary:{tick_cs,plants_lost:losses.length},run_sha256:'fixture-'+agent_id});
    const pair = (w,t,col=7.4)=>[1,4].map(row=>shot(w,t,row,col));
    const ice = shot(4,3692,2,6.5,'ice_shroom');
    ice.live_targets = [[1,4],[0],[0,1,2,3,4,5]].flatMap((rows,j)=>
      rows.map(row=>({row,wave_index:j+2,x:4.809768})));
    const finale = [...pair(7,4314,6.85),...pair(7,4314)];
    for(const a of finale) a.live_targets = [a.row-1,a.row,a.row+1].flatMap(row=>
      Array.from({length:a.col===6.85?1:2},()=>({row,wave_index:7})));
    const candidate = i ? make('poolbest_ch6_003',8199,[ice]) :
      make('poolbest_p6_013',4688,[...pair(0,107),...pair(1,708),shot(2,1384,2,6.5,'ice_shroom'),
        ...pair(6,3713),shot(6,3988,1,7.4,'cherry_bomb'),shot(6,3988,5,7.4,'jalapeno'),...finale]);
    const old = i ? make('timing_search',8586,[shot(0,122,2,6.5,'ice_shroom')],
      [{wave_index:2,tick_cs:3997,row:4,cause:'breach'}]) :
      make('timing_search',5516,[...pair(0,147),...pair(1,748),...pair(2,1349),
        shot(3,1995,2,6.5,'ice_shroom'),shot(3,2055,2,7.1,'doom_shroom'),
        ...pair(6,3753),...pair(7,4354),shot(7,4637,4,7.2,'cherry_bomb')]);
    return {level_id,rng_seed:42,waves,runs:[
      {...candidate,entry_type:'offline_candidate',ranked:false},{...old,entry_type:'archived_reference'}]};
  });
  return {tick_rate_hz:100,summary:{verified:4},best:{tick_rate_hz:100,candidates_ranked:false,levels},
    levels:levels.map(({runs,...l})=>({...structuredClone(l),runs:[structuredClone(runs[1]),
      {agent_id:'baseline_reactive',summary:{tick_cs:9750},actions:[],losses:[]}]}))};
}
const input = ()=>process.env.PVZ_TIMING_JSON ? JSON.parse(readFileSync(process.env.PVZ_TIMING_JSON,'utf8')) : fixture();

function mount(data=input()){
  const element = ()=>({style:{},parentElement:{},classList:{toggle(){}},querySelectorAll(){return []},
    setAttribute(k,v){this[k]=String(v)},replaceChildren(child){this.child=child},
    removeAttribute(k){delete this[k]},focus(){this.focused=true},scrollIntoView(){}});
  const ui = Object.fromEntries([...html.matchAll(/<[^>]*\sid="(\w+)"[^>]*>/g)].map(
    ([tag,id])=>[id,{...element(),hidden:/\bhidden\b/.test(tag)}]));
  const buttons = Array.from({length:8},(_,wave)=>({...element(),dataset:{wave}}));
  ui.wavePicker.querySelectorAll = ()=>buttons;
  const ctx={document:{getElementById:id=>ui[id],createElement(tag){
    assert.equal(tag,'video');
    return {...element(),duration:100,videoWidth:640,readyState:1,currentTime:0,paused:true,
      pause(){this.paused=true},load(){},play(){assert.fail('unexpected playback')}};
  }},addEventListener(){},URL:{createObjectURL(){return 'blob:test'},revokeObjectURL(){}}};
  const original=JSON.stringify(data);
  runInNewContext(script.replace('/*PVZ_TIMING*/null',()=>original),ctx);
  const click = (name,dataset)=>ui[name].onclick({target:{dataset}});
  return {...ui,buttons,click,unchanged:()=>assert.equal(runInNewContext('JSON.stringify(data)',ctx),original)};
}

test('optional study aligns by identity, defaults to wave 8 and distinguishes clocks',()=>{
  const data=input();
  data.best.levels.reverse().forEach(l=>l.runs.reverse());
  const u=mount(data);
  assert.ok(!u.challenge.hidden);
  assert.match(u.finding.innerHTML,/13 次操作.*8\.28 秒/);
  assert.equal(u.seek.value,4687);
  assert.equal(u.seek.max,5516);
  assert.match(u.plans.innerHTML,/4 炮同时发射/);
  assert.match(u.plans.innerHTML,/46\.88 秒[\s\S]*55\.16 秒/);
  assert.equal(u.coverage.innerHTML.match(/>2<\/td>/g).length,6);
  assert.match(u.proof.innerHTML,/poolbest_p6_013[\s\S]*候选复跑终态[\s\S]*timing_search/);
  u.click('shortcuts',{wave:2});
  assert.equal(u.seek.value,1682);
  assert.ok(u.buttons[2].focused);
  u.click('pairs',{pair:'archive'});
  assert.ok(u.highlight.hidden);
  assert.match(u.match.innerHTML,/第 3 波/);
  assert.match(u.scores.innerHTML,/时序搜索[\s\S]*反应基线/);
  assert.doesNotMatch(u.proof.innerHTML,/候选/);
  u.click('pairs',{pair:'new'});
  assert.equal(u.seek.value,1682);
  u.unchanged();
});

test('CH6 separates the controlled delay from an archived breach and supports keyboard jumps',()=>{
  const u=mount();
  u.click('switcher',{level:1});
  assert.equal(u.seek.value,3990);
  assert.match(u.finding.innerHTML,/9 只/);
  assert.match(u.plans.innerHTML,/39\.94 秒.*39\.95 秒/);
  assert.match(u.plans.innerHTML,/39\.97 秒.*第 5 行/);
  assert.equal(u.coverage.innerHTML.match(/class="near"/g).length,2);
  u.click('strategy',{t:3997});
  assert.match(u.detail.innerHTML,/漏防.*第 3 波.*第 5 行/);
  for(const [from,key,to] of [[4,'ArrowLeft',3],[3,'ArrowRight',4],[4,'End',7],[7,'Home',0]]){
    let prevented=false;
    u.wavePicker.onkeydown({target:u.buttons[from],key,preventDefault(){prevented=true}});
    assert.ok(prevented && u.buttons[to].focused);
    assert.equal(u.buttons[to]['aria-pressed'],'true');
    assert.deepEqual(u.buttons.filter(b=>b.tabIndex===0),[u.buttons[to]]);
  }
  u.unchanged();
});

test('unavailable, mismatched or ranked study falls back to the archive',()=>{
  for(const mutate of [d=>delete d.best,d=>d.best.tick_rate_hz=10,d=>d.best.levels.pop(),
    d=>d.best.levels[0].runs[0].ranked=true,d=>d.best.levels[0].waves[0].start_cs++,
    d=>d.best.levels[1].runs[1].run_sha256='wrong',d=>d.best.levels[1].rng_seed++,
    d=>delete d.best.levels[1].runs[0].actions[0].live_targets]){
    const data=input();
    mutate(data);
    const u=mount(data);
    assert.ok(u.challenge.hidden);
    assert.equal(u.seek.value,520);
    assert.match(u.scores.innerHTML,/反应基线/);
  }
});

test('switching pairs invalidates both manual anchors and ignores stale media events',()=>{
  const u=mount();
  u.toggleVideo.onclick();
  u.localFile.files=[{name:'test.mp4',size:1}];
  u.localFile.onchange();
  const v=u.player.child;
  v.onloadedmetadata();
  for(const t of [100,200]){
    u.seek.oninput({target:{value:t}});
    v.currentTime=t/100;
    u.mark.onclick();
  }
  assert.equal(u.linked['aria-pressed'],'true');
  v.muted=v.paused=false;
  u.click('pairs',{pair:'archive'});
  assert.ok(v.paused && v.muted && u.linked.disabled && u.undoMark.disabled);
  assert.equal(u.anchorList.textContent,'');
  v.currentTime=3;
  v.ontimeupdate();
  assert.notEqual(u.seek.value,300);
  u.click('pairs',{pair:'new'});
  assert.equal(u.seek.value,4687);
  assert.equal(v.currentTime,3);
  assert.equal(u.linked['aria-pressed'],'false');
  u.unchanged();
});
