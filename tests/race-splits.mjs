// node --test tests/race-splits.mjs — exercise the actual inline page, no browser, media or network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../site/splits.html', import.meta.url), 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];
const tags = [...html.matchAll(/<(\w+)\b([^>]*?)\bid="([^"]+)"([^>]*)>/g)];
const ids = tags.map(m => m[3]);

function mount() {
  const blobs = new Map(), revoked = [], downloads = [];
  let serial = 0;
  function element(tag) {
    const el = {
      tag, value:'', textContent:'', children:[], dataset:{}, attrs:{}, files:[],
      paused:true, currentTime:0, plays:0, disabled:false, checked:false, hidden:false,
      classList:{ toggle() {} },
      setAttribute(k,v) { this.attrs[k] = String(v); },
      removeAttribute(k) { delete this.attrs[k]; },
      append(...items) { this.children.push(...items); for (const child of items) child.parent = this; },
      replaceChildren(...items) { this.children = []; this.append(...items); },
      remove() { this.parent.children = this.parent.children.filter(item => item !== this); },
      click() {
        if (this.disabled) return;
        if (tag === 'a') downloads.push({name:this.download,blob:blobs.get(this.href)});
        return this.onclick?.();
      },
      focus() {}, select() { this.selected = true; },
      pause() { this.paused = true; this.onpause?.(); },
      async play() { this.plays++; this.paused = false; this.onplay?.(); },
      load() {},
    };
    if (tag === 'a') el.download = '';
    return el;
  }
  const nodes = Object.fromEntries(tags.map(([,tag,left,id,right]) => {
    const attrs = left + right;
    const node = element(tag);
    node.id = id;
    node.value = attrs.match(/value="([^"]*)"/)?.[1] ?? '';
    node.disabled = /\bdisabled\b/.test(attrs);
    node.hidden = /\bhidden\b/.test(attrs);
    return [id,node];
  }));
  function get(id) {
    assert.ok(Object.hasOwn(nodes,id),id);
    return nodes[id];
  }
  const context = {
    document:{getElementById:get,createElement:element},
    Blob, setTimeout:fn => fn(),
    URL:{
      createObjectURL(file) { const u = 'blob:' + ++serial; blobs.set(u,file); return u; },
      revokeObjectURL(u) { revoked.push(u); blobs.delete(u); },
    },
  };
  const evaluate = code => runInNewContext(code,context);
  evaluate(script);
  const rows = () => evaluate('rows');
  const read = () => JSON.parse(evaluate('JSON.stringify(readForm())'));
  const edit = (input,value) => {
    input.value = value;
    input.oninput();
    input.onchange?.();
  };
  const apply = data => {
    nodes.source.value = typeof data === 'string' ? data : JSON.stringify(data);
    nodes.apply.click();
  };
  const pick = (side,file = {name:'private-'+side+'.mp4',size:4096,type:'video/mp4'}) => {
    const picker = get('input'+side);
    picker.files = file ? [file] : [];
    picker.onchange();
    return get('screen'+side).children.at(-1);
  };
  const ready = (v,duration=60,width=1920) => {
    Object.assign(v,{duration,videoWidth:width,videoHeight:1080});
    v.onloadeddata();
    return v;
  };
  const load = (side,duration) => ready(pick(side),duration);
  const confirm = () => {
    assert.equal(nodes.confirm.disabled,false);
    nodes.confirm.checked = true;
    nodes.confirm.onchange();
  };
  const key = (key,opts) => {
    let prevented = false;
    nodes.offset.onkeydown({key,...opts,preventDefault(){ prevented = true; }});
    return prevented;
  };
  const checks = () => nodes.checks.children.map(el => el.textContent).join(' ');
  return {nodes,rows,read,edit,apply,pick,ready,load,confirm,key,checks,evaluate,revoked,downloads,blobs};
}

function example() {
  const run = (start,split,finish) => ({
    track:'赛道甲 · 正向',car:'车辆甲',road:'晴天干地',laps:2,
    points:[{station:'',seconds:start},{station:'1 圈 / K2',seconds:split},{station:'',seconds:finish}],
  });
  return {format:'race-splits/1', A:run(2.001,12.004,22.004), B:run(5.101,14.103,25.105)};
}
function compared() {
  const app = mount();
  app.apply(example());
  app.A = app.load('A');
  app.B = app.load('B');
  app.confirm();
  return app;
}
function hiddenResults(app) {
  assert.equal(app.nodes.total.textContent,'');
  assert.match(app.nodes.verdict.textContent,/不可比较/);
  for (const row of app.rows()) {
    assert.equal(row.split.textContent,'—');
    assert.equal(row.total.textContent,'—');
    assert.equal(row.A.part.textContent,'');
    assert.equal(row.B.part.textContent,'');
  }
}

test('single offline page, complete controls, no remote media or HTML interpolation', () => {
  assert.equal(ids.length,new Set(ids).size);
  for (const [,target] of html.matchAll(/(?:for|aria-labelledby|aria-describedby|aria-controls)="([^"]+)"/g))
    assert.ok(ids.includes(target),target);
  assert.equal(html.split('<script>').length,2);
  assert.doesNotMatch(html,/https?:\/\/|<script\s+src|@import|\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|innerHTML|autoplay|localStorage|sessionStorage/i);
  assert.match(html,/connect-src 'none'/);
  assert.match(html,/media-src blob:/);
  assert.match(html,/object-fit:contain/);
  assert.match(html,/@media\(max-width:760px\)/);
  assert.match(html,/无法识别赛道、桩号或验证真实性/);
  const app = mount();
  hiddenResults(app);
  assert.match(app.checks(),/A 未加载/);
  assert.match(app.checks(),/B 未加载/);
  for (const id of ['playA','playB','markA','markB','rangeA','rangeB','confirm','undo']) assert.ok(app.nodes[id].disabled,id);
  app.nodes.export.click();
  assert.equal(app.downloads.length,0);
  app.nodes.seek.click();
  assert.match(app.nodes.syncError.textContent,/两段录像/);
});

test('absolute times normalize both intros, report segment and cumulative deltas only after review', () => {
  const app = mount();
  const {nodes,rows} = app;
  app.apply(example());
  hiddenResults(app);
  app.load('A');
  hiddenResults(app);
  assert.ok(nodes.confirm.disabled);
  app.load('B');
  hiddenResults(app);
  assert.match(nodes.verdict.textContent,/待人工核对/);
  app.confirm();
  assert.match(nodes.verdict.textContent,/未经验证/);
  assert.equal(rows()[1].A.part.textContent,'10.003');
  assert.equal(rows()[1].B.part.textContent,'9.002');
  assert.equal(rows()[1].split.textContent,'-1.001');
  assert.equal(rows()[2].split.textContent,'+1.002');
  assert.equal(rows()[2].total.textContent,'+0.001');
  assert.match(nodes.total.textContent,/20\.003 秒.*20\.004 秒.*\+0\.001 秒/);
  nodes.confirm.checked = false;
  nodes.confirm.onchange();
  hiddenResults(app);
});

test('mismatched or missing track, vehicle, laps, road or station block all results', () => {
  const app = compared();
  const {nodes,rows,edit} = app;
  for (const [name,field,value] of [
    ['赛道','trackB','反向'],['车辆','carB','车辆乙'],['圈数','lapsB','3'],['路况','roadB','雨天'],['桩号',null,'2 圈 / K2'],
  ]) {
    const input = field ? nodes[field] : rows()[1].B.station;
    const old = input.value;
    for (const changed of [value,'']) {
      edit(input,changed);
      hiddenResults(app);
      assert.ok(nodes.confirm.disabled);
      assert.ok(app.checks().includes(name + (changed ? ' 不一致' : ' 待填写')));
      edit(input,old);
      hiddenResults(app);
      app.confirm();
    }
  }
  for (const bad of ['0','01','-1','1.5','1000','1e2','  ','NaN']) {
    edit(nodes.lapsA,bad);
    assert.ok(nodes.confirm.disabled);
    assert.equal(nodes.lapsA.attrs['aria-invalid'],'true');
  }
});

test('selection, keyboard offsets, exact boundaries and paired seek rollback', () => {
  const {nodes,rows,key,A,B} = compared();
  rows()[0].button.click();
  assert.deepEqual([A.currentTime,B.currentTime],[2.001,5.101]);
  rows()[1].button.click();
  assert.deepEqual([A.currentTime,B.currentTime],[12.004,14.103]);
  assert.ok(key('ArrowRight'));
  assert.ok(key('ArrowLeft',{shiftKey:true}));
  assert.deepEqual([A.currentTime,B.currentTime],[11.914,14.013]);
  assert.equal(nodes.offset.value,'-0.090');
  assert.equal(key('ArrowLeft',{ctrlKey:true}),false);
  nodes.plus.click();
  nodes.minus.click();
  assert.equal(nodes.offset.value,'-0.090');
  nodes.zero.click();
  assert.deepEqual([A.currentTime,B.currentTime],[12.004,14.103]);
  rows()[2].button.click();
  nodes.offset.value = '34.895';
  key('Enter');
  assert.deepEqual([A.currentTime,B.currentTime],[56.899,60]);
  nodes.plus.click();
  assert.match(nodes.syncError.textContent,/共同可用偏移/);
  assert.deepEqual([A.currentTime,B.currentTime],[56.899,60]);
  nodes.offset.value = '-22.004';
  nodes.seek.click();
  assert.deepEqual([A.currentTime,B.currentTime],[0,3.101]);
  for (const bad of ['-22.005','1e2','1.0001','NaN','','Infinity']) {
    nodes.offset.value = bad;
    nodes.seek.click();
    assert.equal(nodes.offset.attrs['aria-invalid'],'true');
    assert.deepEqual([A.currentTime,B.currentTime],[0,3.101]);
  }
  Object.defineProperty(B,'currentTime',{get:()=>3.101,set(){ throw new Error('unsupported'); }});
  nodes.zero.click();
  assert.equal(A.currentTime,0);
  assert.match(nodes.syncError.textContent,/无法同步定位/);
  assert.equal(A.plays+B.plays,0);
});

test('picker, manual silent transport, capture, editing history, add and remove', async () => {
  const app = compared();
  const {nodes,rows,edit,A,B} = app;
  for (const v of [A,B]) {
    assert.ok(v.muted && v.defaultMuted && v.playsInline && v.disableRemotePlayback);
    assert.equal(v.volume,0);
    assert.equal(v.plays,0);
    assert.equal(v.hidden,false);
  }
  await nodes.playA.click();
  assert.equal(A.plays,1);
  assert.equal(B.plays,0);
  A.muted = false;
  A.onvolumechange();
  assert.ok(A.muted);
  edit(nodes.rangeA,'3011');
  assert.ok(A.paused);
  assert.equal(A.currentTime,3.011);
  A.seeking = true;
  nodes.markA.click();
  assert.equal(rows()[0].A.time.value,'2.001');
  A.seeking = false;
  nodes.markA.click();
  assert.equal(rows()[0].A.time.value,'3.011');
  hiddenResults(app);
  nodes.undo.click();
  assert.equal(rows()[0].A.time.value,'2.001');
  nodes.add.click();
  assert.equal(rows().length,4);
  assert.equal(rows()[3].B.time.value,'25.105');
  assert.ok(nodes.confirm.disabled);
  for (const side of ['A','B']) {
    edit(rows()[2][side].station,'1 圈 / K2');
    edit(rows()[2][side].time,'19');
    assert.match(nodes.issues.textContent,/重复/);
    edit(rows()[2][side].station,'2 圈 / K2');
  }
  app.confirm();
  rows()[2].line.children.at(-1).click();
  assert.equal(rows().length,3);
  hiddenResults(app);
  nodes.undo.click();
  assert.equal(rows()[2].A.station.value,'2 圈 / K2');
  assert.equal(rows()[2].B.time.value,'19');
});

test('invalid manual seconds cannot produce a comparison or export', () => {
  const app = compared();
  const {nodes,rows,edit} = app;
  for (const bad of ['','  ','-1','+1','0x10','1e1','NaN','2.001','1.999','12.0041','22.004','60.001','86401']) {
    edit(rows()[1].A.time,bad);
    hiddenResults(app);
    assert.ok(nodes.confirm.disabled,bad);
    nodes.export.click();
    assert.equal(app.downloads.length,0);
  }
  edit(rows()[2].B.time,'60.001');
  assert.match(nodes.issues.textContent,/超出录像时长|0–86400/);
  edit(rows()[1].A.time,'12');
  edit(rows()[2].B.time,'60');
  edit(rows()[0].A.time,'0');
  app.confirm();
  assert.ok(nodes.total.textContent);
});

test('replacing a clip drops confirmation, ignores late events, cleans up URLs and rejects invalid sources', () => {
  const app = compared();
  const {nodes,A,pick,ready,revoked} = app;
  pick('A',null);
  assert.ok(nodes.confirm.checked);
  const second = pick('A');
  hiddenResults(app);
  assert.ok(nodes.markA.disabled);
  assert.ok(revoked.includes(A.src));
  A.onerror();
  ready(A);
  assert.match(app.checks(),/A 读取中/);
  ready(second,15);
  assert.match(nodes.issues.textContent,/超出录像时长/);
  assert.ok(nodes.confirm.disabled);
  second.onerror();
  assert.ok(revoked.includes(second.src));
  assert.match(app.checks(),/A 未加载/);
  assert.match(nodes.emptyA.textContent,/无法解码/);
  for (const [duration,width] of [[NaN,16],[Infinity,16],[0,16],[86401,16],[20,0]]) {
    ready(pick('A'),duration,width);
    assert.ok(nodes.playA.disabled);
    assert.match(app.checks(),/A 未加载/);
  }
  for (const file of [{size:0,type:'video/ogg'},{size:42,type:'text/plain'}]) {
    pick('A',file);
    assert.match(nodes.emptyA.textContent,/本地视频/);
  }
  assert.equal(app.blobs.size,1);
});

test('JSON round trip omits paths, review and computed results with a manual download fallback', async () => {
  const app = compared();
  const {nodes,downloads,apply} = app;
  nodes.export.click();
  assert.equal(downloads[0].name,'race-splits.json');
  assert.equal(downloads[0].blob.type,'application/json');
  const text = await downloads[0].blob.text();
  assert.deepEqual(JSON.parse(text),example());
  assert.doesNotMatch(text,/private-|blob:|verified|confirm|total|duration/i);
  nodes.toggle.click();
  nodes.copy.click();
  assert.equal(nodes.source.value,text);
  assert.ok(nodes.source.selected);
  nodes.jsonFile.files = [downloads[0].blob];
  await nodes.jsonFile.onchange();
  hiddenResults(app);
  const changed = example();
  changed.A.track = '<b>仅文本</b>';
  apply(changed);
  assert.equal(nodes.trackA.value,changed.A.track);
  assert.ok(nodes.confirm.disabled);
  nodes.undo.click();
  assert.equal(nodes.trackA.value,example().A.track);
  app.evaluate('URL.createObjectURL = () => { throw new Error("unsupported"); }');
  nodes.export.click();
  assert.equal(nodes.transfer.hidden,false);
  assert.equal(nodes.source.value,text);
  assert.match(nodes.notice.textContent,/下载失败/);
});

test('malformed or out-of-range imports are atomic and do not consume undo', async () => {
  const app = compared();
  const before = app.read();
  const {nodes,apply} = app;
  const bad = ['','null','[]','{','{}',' '.repeat(131073)];
  for (const mutate of [
    x=>x.format='race-splits/2', x=>x.verified=true, x=>x.B.file='video', x=>x.B=null,
    x=>x.A.laps='2', x=>x.A.laps=1.5, x=>x.A.track=' ', x=>x.A.car='a'.repeat(65),
    x=>x.B.road='\n', x=>x.B.points=[], x=>x.A.points.pop(), x=>x.A.points[0].station='x',
    x=>x.A.points[1].station='', x=>x.B.points[1].seconds='12', x=>x.A.points[1].seconds=null,
    x=>x.A.points[0].seconds=-1, x=>x.B.points[1].seconds=5.101, x=>x.B.points[1].seconds=1.0001,
    x=>x.B.points[2].seconds=60.001, x=>x.A.points[2].extra=true,
    x=>x.A.points=Array(51).fill({seconds:1,station:''}),
  ]) {
    const data = example();
    mutate(data);
    bad.push(JSON.stringify(data));
  }
  for (const text of bad) {
    apply(text);
    assert.match(nodes.notice.textContent,/导入失败/);
    assert.deepEqual(app.read(),before);
    assert.ok(nodes.confirm.checked);
  }
  nodes.jsonFile.files = [{size:131073,text:()=>assert.fail('oversize read')}];
  await nodes.jsonFile.onchange();
  assert.match(nodes.notice.textContent,/128 KiB/);
  nodes.undo.click();
  assert.equal(nodes.trackA.value,'');
  assert.ok(nodes.undo.disabled);
});

test('slow JSON reads cannot overwrite newer edits', async () => {
  const app = compared();
  const {nodes,edit} = app;
  let finish;
  nodes.jsonFile.files = [{size:20,text:()=>new Promise(resolve => { finish = resolve; })}];
  const pending = nodes.jsonFile.onchange();
  edit(nodes.trackB,'新赛道');
  finish(JSON.stringify(example()));
  await pending;
  assert.equal(nodes.trackB.value,'新赛道');
  assert.match(nodes.notice.textContent,/读取期间/);
});

test('metadata alone does not count as a decoded clip; explicit muted transport can enable a deferred first frame', async () => {
  const app = mount();
  const {nodes,load,pick} = app;
  app.apply(example());
  load('A');
  const b = pick('B');
  Object.assign(b,{duration:32.767,videoWidth:720,videoHeight:1280});
  b.onloadedmetadata();
  assert.equal(b.plays,0);
  assert.equal(nodes.playB.disabled,false);
  assert.ok(nodes.markB.disabled);
  assert.ok(nodes.confirm.disabled);
  assert.match(nodes.emptyB.textContent,/等待首帧/);
  await nodes.playB.click();
  assert.equal(b.plays,1);
  assert.ok(b.muted);
  b.oncanplay();
  assert.equal(nodes.rangeB.max,32767);
  app.confirm();
  b.duration = 19;
  b.ondurationchange();
  hiddenResults(app);
  assert.match(nodes.issues.textContent,/超出录像时长/);
});

test('two-point runs, jump menu and in-progress edits support offline round trips and undo', () => {
  const app = mount();
  const {nodes,rows,edit,load,read} = app;
  const A = load('A'), B = load('B');
  const data = example();
  for (const side of ['A','B']) {
    for (const field of ['track','car','road','laps']) edit(nodes[field+side],String(data[side][field]));
    edit(rows()[0][side].time,'0');
    edit(rows()[1][side].time,'40.005');
  }
  app.confirm();
  assert.match(app.checks(),/仅起终点/);
  assert.equal(rows()[1].total.textContent,'0.000');
  assert.equal(nodes.jump.children.length,2);
  nodes.jump.value = '1';
  nodes.jump.onchange();
  assert.deepEqual([A.currentTime,B.currentTime],[40.005,40.005]);
  assert.equal(nodes.markA.textContent,'标为冲线');
  const original = read();
  const input = rows()[1].B.time;
  for (const value of ['4','45','45.','45.1']) {
    input.value = value;
    input.oninput();
  }
  input.onblur();
  hiddenResults(app);
  nodes.undo.click();
  assert.deepEqual(read(),original);
  assert.equal(nodes.jump.value,'1');
  nodes.copy.click();
  app.apply(nodes.source.value);
  for (const side of ['A','B']) original[side].points[0].time = '0.000';
  assert.deepEqual(read(),original);
  hiddenResults(app);
});

test('maximum supported splits retain millisecond precision, order and station identity', () => {
  const app = mount();
  const data = example();
  for (const side of ['A','B']) {
    data[side].points = Array.from({length:50},(_,i) => ({
      station:i === 0 || i === 49 ? '' : 'K'+i,
      seconds:(i * 1001 + (side === 'A' ? 1 : 3)) / 1000,
    }));
  }
  app.apply(data);
  app.load('A');
  app.load('B');
  app.confirm();
  assert.ok(app.nodes.add.disabled);
  assert.equal(app.rows().length,50);
  assert.equal(app.rows()[49].total.textContent,'0.000');
  app.nodes.copy.click();
  assert.deepEqual(JSON.parse(app.nodes.source.value),data);
  [data.B.points[1].station,data.B.points[2].station] = ['K2','K1'];
  app.apply(data);
  assert.match(app.checks(),/桩号 不一致/);
  assert.ok(app.nodes.confirm.disabled);
  hiddenResults(app);
});
