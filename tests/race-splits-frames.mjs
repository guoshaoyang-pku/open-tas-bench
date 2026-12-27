// node --test tests/race-splits-frames.mjs — exercise the inline transport without a browser or media.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../site/splits.html', import.meta.url), 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];

function mount() {
  function element() {
    return {
      value:'', children:[], textContent:'', dataset:{}, classList:{toggle() {}},
      setAttribute(k,v) { this[k] = String(v); }, removeAttribute(k) { delete this[k]; },
      append(...items) { this.children.push(...items); }, replaceChildren() { this.children = []; },
      focus() {}, remove() {}, load() {}, click() { if (!this.disabled) this.onclick?.(); },
      currentTime:0, paused:true, pause() { this.paused = true; this.onpause?.(); },
    };
  }
  const nodes = {};
  for (const [tag,id] of html.matchAll(/<[^>]*?\bid="([^"]+)"[^>]*>/g)) {
    nodes[id] = Object.assign(element(),{id,disabled:/\bdisabled\b/.test(tag)});
  }
  const context = {
    Blob, URL:{createObjectURL:()=>'blob:test',revokeObjectURL() {}},
    document:{createElement:element,getElementById:id=>nodes[id]},
  };
  const evaluate = code => runInNewContext(code,context);
  evaluate(script);
  function load(side,duration=120) {
    const input = nodes['input'+side];
    input.files = [{name:side+'.mp4',size:100,type:'video/mp4'}];
    input.onchange();
    const video = nodes['screen'+side].children.at(-1);
    Object.assign(video,{duration,videoWidth:1280,videoHeight:720});
    video.onloadeddata();
    return video;
  }
  function select(id,value) {
    const el = nodes[id];
    assert.equal(el.disabled,false);
    el.value = String(value);
    el.onchange();
  }
  function key(id,key,opts={}) {
    let handled = false;
    nodes[id].onkeydown({key,...opts,preventDefault(){ handled = true; }});
    return handled;
  }
  return {nodes,evaluate,load,select,key};
}

function pair(a=30,b=60) {
  const app = mount();
  const {nodes,load,select} = app;
  const run = (start,mid,end) => ({
    track:'赛道',car:'车辆',road:'干地',laps:1,points:[
      {station:'',seconds:start},{station:'一圈 · 入弯',seconds:mid},{station:'',seconds:end},
    ],
  });
  const data = {format:'race-splits/1',A:run(1.633,4,9),B:run(2.017,4.5,8)};
  nodes.source.value = JSON.stringify(data);
  nodes.apply.click();
  const A = load('A'), B = load('B');
  select('fpsA',a);
  select('fpsB',b);
  nodes.seek.click();
  const frames = () => [Math.floor(A.currentTime*a),Math.floor(B.currentTime*b)];
  return {...app,A,B,frames,data};
}

test('opt-in frame controls handle local keyboard input, repeated seeks, and actual frame starts', () => {
  const {nodes,load,select,key,evaluate} = mount();
  assert.ok(nodes.fpsA.disabled && nodes.nextA.disabled);
  const v = load('A',2110/30);
  assert.equal(key('rangeA','ArrowRight'),false);
  select('fpsA',30);
  for (const mod of ['altKey','ctrlKey','metaKey','isComposing'])
    assert.equal(key('rangeA','ArrowRight',{[mod]:true}),false);
  v.paused = false;
  assert.ok(key('rangeA','ArrowRight'));
  assert.ok(v.paused && v.currentTime>1/30 && v.currentTime<2/30);
  for (let i=0;i<5;i++) key('rangeA','ArrowRight',{shiftKey:true,repeat:true});
  nodes.backA.click();
  key('rangeA','ArrowLeft');
  assert.equal(nodes.frameA.textContent,'帧 49');
  assert.equal(Math.floor(v.currentTime*30),49);
  assert.equal(nodes.rangeA.value,1633);
  const mark = () => evaluate('rows[0].A.time.value');
  v.seeking = true;
  key('rangeA','Enter');
  assert.equal(mark(),'');
  v.seeking = false;
  key('rangeA','Enter',{repeat:true});
  assert.equal(mark(),'');
  key('rangeA','Enter');
  assert.equal(mark(),'1.633');
  nodes.undo.click();
  assert.equal(mark(),'');
  nodes.rangeA.value = '70333';
  nodes.rangeA.oninput();
  assert.ok(nodes.nextA.disabled);
  key('rangeA','ArrowRight');
  assert.equal(Math.floor(v.currentTime*30),2109);
  key('rangeA','ArrowLeft');
  assert.equal(Math.floor(v.currentTime*30),2108);
  nodes.rangeA.value = '0';
  nodes.rangeA.oninput();
  key('rangeA','ArrowLeft');
  assert.ok(nodes.backA.disabled && v.currentTime<1/30);
});

test('one shared clock for 30/60 fps, including negative offsets, repeated Enter and changing reference', () => {
  const {nodes,select,frames,key} = pair();
  assert.deepEqual(frames(),[49,121]);
  select('syncUnit','A');
  nodes.plus.click();
  assert.deepEqual(frames(),[50,123]);
  assert.equal(nodes.offset.value,'0.033');
  key('offset','Enter');
  assert.deepEqual(frames(),[50,123]);
  key('offset','ArrowLeft',{shiftKey:true});
  assert.deepEqual(frames(),[40,103]);
  assert.equal(nodes.offset.value,'-0.300');
  nodes.zero.click();
  select('syncUnit','B');
  nodes.plus.click();
  assert.deepEqual(frames(),[49,122]);
  assert.equal(nodes.offset.value,'0.017');
  select('syncUnit','A');
  nodes.plus.click();
  assert.deepEqual(frames(),[50,123]);
  for (let i=0;i<29;i++) nodes.plus.click();
  assert.deepEqual(frames(),[79,181]);
  assert.equal(nodes.offset.value,'1.000');
  for (let i=0;i<30;i++) nodes.minus.click();
  assert.deepEqual(frames(),[49,121]);
  nodes.minus.click();
  assert.equal(nodes.offset.value,'-0.033');
  assert.deepEqual(frames(),[48,119]);
  nodes.seek.click();
  assert.deepEqual(frames(),[48,119]);
});

test('fractional fps stay on integer indices through 1,000 steps and long timestamps', () => {
  const a = 30000/1001, b = 60000/1001;
  const {nodes,A,B,select,frames,evaluate} = pair(a,b);
  assert.ok(nodes.fpsA.children.some(o=>o.value===String(a)));
  assert.ok(nodes.fpsB.children.some(o=>o.value===String(b)));
  select('syncUnit','A');
  const [x,y] = frames();
  for (let i=0;i<1000;i++) nodes.plus.click();
  assert.equal(nodes.offset.value,'33.367');
  assert.deepEqual(frames(),[x+1000,y+2000]);
  nodes.seek.click();
  assert.deepEqual(frames(),[x+1000,y+2000]);
  const before = [A.currentTime,B.currentTime];
  nodes.offset.value = '-80';
  nodes.seek.click();
  assert.deepEqual([A.currentTime,B.currentTime],before);
  assert.match(nodes.syncError.textContent,/范围/);
  assert.ok(evaluate(`rates.every(fps => {
    const clip = {duration:86400000};
    return [0,1,2,49,1001,lastFrame(clip,fps)-1,lastFrame(clip,fps)].every(i => {
      const t = targetTime(clip,fps,frameMs(i,fps));
      return t < 86400 && Math.floor(t * fps) === i;
    });
  })`));
});

test('frame stepping stops at the common edge and keeps paired seek atomic', () => {
  const {nodes,A,B,select,frames} = pair();
  select('syncUnit','A');
  nodes.offset.value = '-1.633';
  nodes.seek.click();
  assert.deepEqual(frames(),[0,23]);
  nodes.minus.click();
  assert.deepEqual(frames(),[0,23]);
  assert.equal(nodes.offset.value,'-1.633');
  B.duration = 122/60;
  B.ondurationchange();
  nodes.zero.click();
  nodes.plus.click();
  assert.deepEqual(frames(),[49,121]);
  assert.equal(nodes.offset.value,'0.000');
  assert.match(nodes.syncError.textContent,/范围/);
  const before = A.currentTime;
  Object.defineProperty(B,'currentTime',{get:()=>2.018,set(){throw Error('seek');}});
  nodes.minus.click();
  assert.equal(A.currentTime,before);
  assert.match(nodes.syncError.textContent,/无法同步/);
});

test('review-only highlight navigates by station, clears on changes and stays out of JSON', () => {
  const {nodes,select,data,load,evaluate} = pair();
  assert.ok(nodes.highlight.hidden);
  nodes.confirm.checked = true;
  nodes.confirm.onchange();
  assert.match(nodes.highlight.textContent,/一圈 · 入弯 → 冲线.*B 快 1.500 秒/);
  nodes.highlight.click();
  assert.equal(nodes.jump.value,'2');
  assert.match(nodes.reading.textContent,/本段 B 快 1.500 秒.*累计 B 快 1.384 秒/);
  assert.deepEqual(JSON.parse(evaluate('exportText()')),data);
  select('syncUnit','B');
  select('fpsA',25);
  assert.equal(nodes.reading.textContent,'');
  assert.ok(nodes.highlight.hidden && !nodes.confirm.checked);
  nodes.compact.checked = true;
  nodes.compact.onchange();
  assert.ok(nodes.conditionsA.hidden && nodes.conditionsB.hidden);
  load('B');
  assert.equal(nodes.fpsB.value,'');
  assert.ok(nodes.syncUnit.hidden && nodes.nextB.disabled && !nodes.conditionsA.hidden);
  assert.equal(nodes.syncUnit.value,'');
  assert.equal(nodes.fpsA.value,'25');
});

test('half-millisecond ties are symmetric, even at broadcast rates and the first frame boundary', () => {
  const {evaluate,nodes,select,frames} = pair(24000/1001,60000/1001);
  assert.equal(evaluate('frameMs(12,24000/1001)'),501);
  assert.equal(evaluate('frameMs(-12,24000/1001)'),-501);
  assert.equal(evaluate('frameMs(-3,48)'),-63);
  select('syncUnit','A');
  const [x,y] = frames();
  for (let i=0;i<12;i++) nodes.minus.click();
  assert.equal(nodes.offset.value,'-0.501');
  assert.deepEqual(frames(),[x-12,y-30]);
  nodes.seek.click();
  assert.deepEqual(frames(),[x-12,y-30]);
  for (let i=0;i<12;i++) nodes.plus.click();
  assert.deepEqual(frames(),[x,y]);
});
