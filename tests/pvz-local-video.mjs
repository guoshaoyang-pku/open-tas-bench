// node --test tests/pvz-local-video.mjs — actual inline controller, no codecs or files needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html = readFileSync(new URL('../site/pvz-timing.template.html',import.meta.url),'utf8');
const script = html.split('<script>')[1].split('</script>')[0];
// Minimal timing fixture. test_pvz_timing.py independently exercises all four full replays.
const data = {tick_rate_hz:100,summary:{verified:4},levels:['pe_p6_cycle','no_cob_ch6_ice'].map((level_id,i)=>({
  level_id, waves:[{spawn_cs:i?350:420,start_cs:i?390:480,end_cs:i?610:660}],
  runs:(i?[8586,9750]:[5516,6128]).map(tick_cs=>({
    summary:{tick_cs},actions:[{tick_cs:i?122:147,impact_cs:i?420:520,wave_index:0,action:i?'ice_shroom':'cob',row:i?2:1,col:i?6.5:7.4}],
    losses:i?[{tick_cs:8550,cause:'breach',row:5,wave_index:7}]:[]
  }))
}))};

function mount({denyFile=false,fixture=data}={}) {
  const created=[], revoked=[], events={};
  function element() {
    return {
      style:{}, parentElement:{}, classList:{toggle(){}}, querySelectorAll(){return []},
      setAttribute(k,v){this[k]=String(v)},removeAttribute(k){delete this[k]},
      focus(){},click(){if(!this.disabled) this.onclick?.()},replaceChildren(child){this.child=child}
    };
  }
  const el=Object.fromEntries([...html.matchAll(/<[^>]*\sid="(\w+)"[^>]*>/g)].map(
    ([tag,id])=>[id,{...element(),hidden:/\bhidden\b/.test(tag)}]));
  const context={
    document:{getElementById:id=>el[id],createElement(tag){
      assert.equal(tag,'video');
      return {...element(),currentTime:0,readyState:0,paused:true,videoWidth:640,duration:70,
        pause(){this.paused=true},load(){this.unloaded=true},play(){assert.fail('unsolicited playback')}};
    }},
    URL:{createObjectURL(file){if(denyFile) throw Error('unavailable');created.push(file);return 'blob:'+created.length},
         revokeObjectURL(url){revoked.push(url)}},
    addEventListener(type,fn){events[type]=fn}
  };
  runInNewContext(script.replace('/*PVZ_TIMING*/null',JSON.stringify(fixture)),context);
  function choose(name='clip.mp4',size=1) {
    if(el.reference.hidden) el.toggleVideo.click();
    el.localFile.files=name?[{name,size}]:[];
    el.localFile.onchange();
    return el.player.child;
  }
  function load(name) {
    const v=choose(name);
    v.readyState=1;
    v.onloadedmetadata();
    return v;
  }
  const seek=t=>el.seek.oninput({target:{value:t}});
  const level=i=>el.switcher.onclick({target:{dataset:{level:i}}});
  const wave=i=>el.wavePicker.onclick({target:{closest:()=>({dataset:{wave:i}})}});
  function mark(t,time) {
    seek(t);
    const v=el.player.child;
    v.currentTime=time;
    v.onseeked();
    el.mark.click();
  }
  return {...el,created,revoked,events,choose,load,seekTo:seek,level,wave,place:mark,
    payload:()=>runInNewContext('JSON.stringify(data)',context)};
}

test('offline, opt-in and independent from the published scores, links and replay evidence',()=>{
  assert.match(html,/100 Hz 微环境，非游戏客户端录像/);
  assert.match(html,/手工参照，不入榜/);
  assert.match(html,/来源与内容未经核验/);
  assert.match(html,/media-src blob:; connect-src 'none'/);
  assert.doesNotMatch(html,/\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|FileReader|autoplay)\b|<video\b|<audio\b|https?:\/\//i);
  const ui=mount();
  const proof=ui.proof.innerHTML, scores=ui.scores.innerHTML;
  assert.ok(ui.reference.hidden && ui.compare.hidden);
  assert.equal(ui.created.length,0);
  assert.equal(ui.seek.value,520);
  ui.prev.click();
  assert.equal(ui.seek.value,420);
  ui.next.click();
  assert.equal(ui.seek.value,520);
  ui.toggleVideo.click();
  assert.equal(ui.created.length,0);
  const v=ui.load('<b>test</b>.MP4');
  assert.equal(ui.localName.textContent,'<b>test</b>.MP4');
  assert.equal(v.src,'blob:1');
  assert.ok(v.paused && v.muted && v.defaultMuted && v.controls && v.playsInline && v.disableRemotePlayback);
  ui.place(100,2);
  ui.place(200,3);
  ui.seekTo(4000);
  ui.toggleVideo.click();
  assert.ok(ui.reference.hidden && v.unloaded);
  assert.deepEqual(ui.revoked,['blob:1']);
  assert.equal(ui.proof.innerHTML,proof);
  assert.equal(ui.scores.innerHTML,scores);
  assert.equal(ui.payload(),JSON.stringify(data));
});

test('two-point affine mapping follows event jumps and video playback without seeking back',()=>{
  const ui=mount(), v=ui.load();
  ui.place(100,4);
  ui.seekTo(600);
  assert.equal(v.currentTime,4);
  assert.ok(ui.linked.disabled);
  ui.place(1100,24);
  assert.match(ui.calibration.textContent,/偏移 \+2\.000 秒.*2\.000 秒.*不一致/);
  assert.equal(ui.linked['aria-pressed'],'true');
  ui.story.onclick({target:{dataset:{t:520}}});
  assert.equal(v.currentTime,12.4);
  ui.prev.click();
  assert.equal(v.currentTime,10.4);
  v.paused=false;
  v.currentTime=16.007;
  v.ontimeupdate();
  assert.equal(ui.seek.value,700);
  assert.equal(v.currentTime,16.007);
  assert.equal(v.paused,false);
  ui.seekTo(850);
  assert.ok(v.paused);
  assert.equal(v.currentTime,19);
  ui.linked.click();
  v.currentTime=19.33;
  v.onseeked();
  assert.match(ui.alignment.textContent,/偏差 \+0\.330 秒.*请核对/);
  assert.equal(ui.seek.value,850);
  ui.linked.click();
  assert.equal(v.currentTime,19);
  ui.forwardVideo.click();
  assert.equal(ui.seek.value,855);
  ui.backVideo.click();
  assert.equal(ui.seek.value,850);
});

test('invalid, duplicate, backwards and in-flight marks never overwrite a pair',()=>{
  const ui=mount(), v=ui.load();
  for(const time of [-1,NaN,Infinity,71]) {
    ui.place(100,time);
    assert.match(ui.videoMessage.textContent,/越界/);
    assert.ok(ui.undoMark.disabled);
  }
  v.seeking=true;
  ui.place(100,5);
  assert.ok(ui.undoMark.disabled);
  v.seeking=false;
  ui.place(100,5);
  for(const [t,time] of [[100,6],[90,7],[200,5],[300,4]]) {
    ui.place(t,time);
    assert.match(ui.videoMessage.textContent,/顺序不一致/);
    assert.ok(ui.linked.disabled);
  }
  ui.place(1100,15);
  assert.doesNotMatch(ui.calibration.textContent,/不一致/);
  ui.undoMark.click();
  assert.ok(ui.linked.disabled && !ui.undoMark.disabled);
  ui.place(2100,25);
  ui.seekTo(1100);
  assert.equal(v.currentTime,15);
  ui.undoMark.click();
  ui.undoMark.click();
  assert.ok(ui.undoMark.disabled && ui.linked.disabled);
  assert.equal(ui.anchorList.textContent,'');
});

test('out of bounds never snaps to an endpoint or feeds a stale pause back into the chart',()=>{
  const ui=mount(), v=ui.load();
  ui.place(1000,1);
  ui.place(2000,21);
  for(const t of [0,6128]) {
    ui.seekTo(t);
    v.onpause();
    v.ontimeupdate();
    assert.equal(v.currentTime,21);
    assert.equal(ui.seek.value,t);
    assert.match(ui.alignment.textContent,/超出视频范围/);
  }
  ui.seekTo(950);
  assert.equal(v.currentTime,0);
  assert.match(ui.alignment.textContent,/外推/);
  ui.seekTo(4450);
  assert.equal(v.currentTime,70);
  ui.undoMark.click();
  ui.undoMark.click();
  ui.place(0,5);
  ui.place(1000,15);
  for(const time of [0,70]) {
    v.currentTime=time;
    v.onseeked();
    v.ontimeupdate();
    assert.equal(ui.seek.value,1000);
    assert.match(ui.alignment.textContent,/超出微环境时间线/);
  }
  v.currentTime=5;
  v.onseeked();
  assert.equal(ui.seek.value,0);
});

test('P6 and CH6 cannot share marks, including round trips and queued events',()=>{
  const ui=mount(), v=ui.load();
  ui.place(100,3);
  ui.place(500,7);
  v.paused=v.muted=false;
  ui.level(1);
  assert.ok(v.paused && v.muted && ui.linked.disabled && ui.undoMark.disabled);
  assert.match(ui.refLevel.textContent,/CH6/);
  v.ontimeupdate();
  assert.equal(ui.seek.value,420);
  assert.equal(v.currentTime,7);
  ui.place(420,1);
  ui.place(8550,40);
  ui.seekTo(420);
  assert.equal(v.currentTime,1);
  ui.level(0);
  assert.match(ui.refLevel.textContent,/P6/);
  assert.equal(ui.anchorList.textContent,'');
  assert.equal(ui.seek.value,520);
  assert.equal(v.currentTime,1);
});

test('replace, cancel, remove, decode failure and pagehide release only their own object URLs',()=>{
  const ui=mount(), first=ui.choose();
  assert.ok(ui.compare.hidden);
  ui.level(1);
  const second=ui.load('clip.webm');
  assert.ok(first.unloaded && first.paused && !first.src);
  first.readyState=1;
  first.onloadedmetadata();
  first.onerror();
  first.ontimeupdate();
  assert.equal(ui.player.child,second);
  assert.equal(ui.localName.textContent,'clip.webm');
  ui.place(100,5);
  ui.place(200,6);
  ui.choose(null);
  assert.equal(ui.linked['aria-pressed'],'true');
  const third=ui.load('clip.webm');
  assert.ok(ui.linked.disabled && ui.undoMark.disabled && second.unloaded);
  third.onerror();
  assert.match(ui.videoMessage.textContent,/无法解码/);
  assert.ok(ui.compare.hidden);
  ui.load();
  ui.removeVideo.click();
  assert.ok(ui.compare.hidden && !ui.localName.textContent && !ui.player.child);
  ui.load();
  ui.events.pagehide();
  ui.events.pagehide();
  assert.deepEqual(ui.revoked,['blob:1','blob:2','blob:3','blob:4','blob:5']);
});

test('empty, non-video, invalid metadata and shrinking media fail safely',()=>{
  const ui=mount();
  ui.choose('empty.mp4',0);
  ui.choose('movie.m3u8');
  assert.equal(ui.created.length,0);
  for(const meta of [{duration:NaN},{duration:Infinity},{duration:0},{videoWidth:0}]) {
    const v=ui.choose();
    Object.assign(v,meta,{readyState:1});
    v.onloadedmetadata();
    assert.ok(v.unloaded && ui.compare.hidden);
  }
  const v=ui.load();
  ui.place(0,2);
  ui.place(100,3);
  v.duration=2.5;
  v.ondurationchange();
  assert.match(ui.videoMessage.textContent,/越界/);
  assert.ok(ui.linked.disabled && ui.undoMark.disabled);
});

test('centisecond nudges and browser microsecond rounding preserve the selected tick',()=>{
  const ui=mount(), v=ui.load();
  ui.place(0,3);
  ui.place(1000,13);
  ui.fineBack.click();
  assert.equal(ui.seek.value,999);
  ui.fineForward.click();
  assert.equal(ui.seek.value,1000);
  ui.seekTo(0);
  v.currentTime=2.999999;
  v.onseeked();
  assert.equal(ui.seek.value,0);
  assert.match(ui.alignment.textContent,/偏差 0\.000 秒/);
  assert.doesNotMatch(ui.alignment.textContent,/超出/);
  v.currentTime=2.99;
  v.onseeked();
  assert.match(ui.alignment.textContent,/超出微环境/);
  ui.linked.click();
  v.currentTime=3.1;
  v.ontimeupdate();
  assert.doesNotMatch(ui.alignment.textContent,/偏差超过/);
  v.currentTime=3.11;
  v.ontimeupdate();
  assert.match(ui.alignment.textContent,/偏差超过/);
});

test('unavailable file API and a delayed picker event after closing leave no media',()=>{
  const ui=mount({denyFile:true});
  ui.choose();
  assert.match(ui.videoMessage.textContent,/无法打开/);
  assert.ok(ui.compare.hidden && !ui.player.child);
  assert.equal(ui.localFile.value,'');
  ui.toggleVideo.click();
  ui.localFile.files=[{name:'late.mp4',size:1}];
  ui.localFile.onchange();
  assert.equal(ui.videoMessage.textContent,'');
  assert.deepEqual(ui.revoked,[]);
  assert.ok(ui.reference.hidden && ui.compare.hidden);
});

// Excerpts in log order. Keep the two clocks distinct and the original zero-based rows.
test('wave comparison keeps simultaneous shots, late impacts and omitted slots distinct',()=>{
  const fixture=structuredClone(data);
  const {runs:[search,base],waves}=fixture.levels[0];
  for(let i=1;i<6;i++) waves.push({spawn_cs:420+i*601,start_cs:480+i*601,end_cs:660+i*601});
  const shot={...search.actions[0],in_window:true,window_hit:true,affected:3};
  search.actions=[{...shot,slot:0},{...shot,slot:1,row:4},
    {...shot,wave_index:1,tick_cs:748,impact_cs:1121,slot:2,affected:4}];
  base.actions=Array.from({length:6},(_,i)=>({
    action:'cob',wave_index:0,tick_cs:1185+i,impact_cs:1558+i,row:2,col:i<3?6.2:6.19,
    affected:i?0:1,in_window:false,window_hit:false
  }));
  const ui=mount({fixture});
  assert.match(ui.match.innerHTML,/首炮.*时序搜索早.*10\.38 秒/);
  assert.match(ui.plans.innerHTML,/2 炮同时发射/);
  assert.match(ui.plans.innerHTML,/第 2、5 行 · 列 7\.40/);
  assert.match(ui.plans.innerHTML,/6 炮间隔 0\.01 秒/);
  assert.match(ui.plans.innerHTML,/第 3 行 · 列 6\.19–6\.20/);
  assert.match(ui.plans.innerHTML,/5 炮落空/);
  assert.match(ui.records.innerHTML,/wave_index=0 · row=1 · col=7\.4 · slot=0/);
  assert.equal(ui.records.innerHTML.match(/slot=/g).length,2);
  assert.equal(ui.records.innerHTML.match(/class="entry"/g).length,8);
  const v=ui.load();
  ui.place(100,4);
  ui.place(1100,14);
  ui.wave(1);
  assert.equal(ui.seek.value,1121);
  assert.equal(v.currentTime,14.21);
  assert.match(ui.match.innerHTML,/仅时序搜索/);
  assert.doesNotMatch(ui.records.innerHTML,/1185|1558/);
  ui.wave(0);
  ui.strategy.onclick({target:{dataset:{t:'1558'}}});
  assert.equal(ui.seek.value,1558);
  assert.equal(v.currentTime,18.58);
  assert.match(ui.match.innerHTML,/第 1 波/);
  ui.wave(5);
  assert.equal(ui.seek.value,3425);
  assert.doesNotMatch(ui.plans.innerHTML,/漏防/);
  assert.equal(ui.payload(),JSON.stringify(fixture));
});

test('CH6 compares the first shared action, including the last wave and grouped breaches',()=>{
  const fixture=structuredClone(data);
  const {runs:[search,base],waves}=fixture.levels[1];
  for(let i=1;i<8;i++) waves.push({spawn_cs:350+i*900,start_cs:390+i*900,end_cs:610+i*900});
  Object.assign(search.actions[0],{in_window:true,window_hit:true,affected:6});
  base.actions[0]={...base.actions[0],tick_cs:1539,impact_cs:1837,affected:1};
  base.actions.push({action:'cherry_bomb',wave_index:0,tick_cs:1689,impact_cs:1789,row:0,col:5.7,affected:1});
  const fire={action:'jalapeno',wave_index:7,row:4,col:6,tick_cs:8076,impact_cs:8176,affected:1};
  search.actions.push({action:'cherry_bomb',wave_index:7,tick_cs:6650,impact_cs:6750,row:1,col:7.4,affected:6,in_window:true,window_hit:true},fire);
  base.actions.push({...fire,col:7,tick_cs:9475,impact_cs:9575});
  search.losses=[1,3,5].map(row=>({...search.losses[0],row}));
  base.losses=[{wave_index:4,row:5,tick_cs:5835,cause:'breach'}];
  const ui=mount({fixture});
  ui.level(1);
  assert.match(ui.match.innerHTML,/寒冰菇.*14\.17 秒/);
  assert.match(ui.records.innerHTML,/1837[\s\S]*1789/);
  ui.wave(7);
  assert.match(ui.match.innerHTML,/火爆辣椒.*13\.99 秒/);
  assert.match(ui.plans.innerHTML,/85\.50 秒 · 第 2、4、6 行/);
  assert.equal(ui.seek.value,8176);
  ui.wave(4);
  assert.ok(ui.ledger.hidden);
  assert.match(ui.match.innerHTML,/两边均无指定输入/);
  assert.equal(ui.seek.value,5835);
  ui.level(0);
  assert.ok(!ui.ledger.hidden);
  assert.equal(ui.seek.value,520);
});
