// node --test tests/arena-editor.mjs — run the bundled page offline, without a DOM package.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const read = file => readFileSync(new URL('../harness/adapters/terraria_arena/' + file, import.meta.url), 'utf8');
const html = read('editor.html');
const script = html.split('<script>').at(-1).split('</script>')[0];
const offset = JSON.parse(read('offset.json')).rows;
const official = [[12, 120, 0], [24, 120, 0], [36, 120, 0]];
const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);

function mount(search = '', scenes, width = 806) {
  const events = {}, output = {};
  function element(tagName) {
    return {
      tagName, children: [], classList: {add() {}, remove() {}, toggle() {}},
      clientWidth: width, clientHeight: 390, scrollLeft: 0, scrollTop: 0,
      getBoundingClientRect: () => ({left: 17, top: 26}),
      get childElementCount() { return this.children.length; },
      get lastElementChild() { return this.children.at(-1); },
      setAttribute(k, v) { this[k] = String(v); },
      setPointerCapture(id) { this.pointer = id; },
      releasePointerCapture() { delete this.pointer; },
      hasPointerCapture(id) { return this.pointer === id; },
      append(child) { this.children.push(child); child.parent = this; },
      remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); },
      click() {
        if (this.tagName === 'a') output.filename = this.download;
        if (!this.disabled) return this.onclick?.({target: this});
      },
      focus() {}, select() { this.selected = true; },
      showModal() { this.open = true; }, close() { this.open = false; }
    };
  }
  const nodes = Object.fromEntries(ids.map(id => [id, element(id)]));
  const get = id => { assert.ok(Object.hasOwn(nodes, id), id); return nodes[id]; };
  const page = {
    document: {getElementById: get, createElement: element, body: element('body')},
    location: {search}, ARENA_SCENES: scenes, URLSearchParams, Blob,
    URL: {createObjectURL(blob) { output.blob = blob; return 'blob:test'; }, revokeObjectURL() {}},
    addEventListener(key, handler) { events[key] = handler; },
    navigator: {clipboard: {writeText(text) { output.copied = text; }}},
    setTimeout() {}, clearTimeout() {}
  };
  page.window = page;
  runInNewContext(script, page);
  const rows = () => JSON.parse(nodes.json.textContent).rows;
  const change = (id, value) => {
    const input = get(id);
    assert.ok(!input.disabled);
    input.value = String(value);
    return input.onchange({target: input});
  };
  const apply = text => {
    if (!nodes.dialog.open) nodes.load.click();
    nodes.source.value = text;
    nodes.apply.click();
  };
  const point = (x, h, pointerId = 5) => {
    const {center, floor, scale} = runInNewContext('geometry', page);
    return {pointerId, button: 0, clientX: 17 + center + x * scale, clientY: 26 + floor - h * scale, preventDefault() {}};
  };
  return {nodes, rows, change, apply, output, page, events, point};
}

test('standalone template and both injection points', () => {
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(html.split('<!-- ARENA_BACK -->').length, 2);
  assert.equal(html.split('<!-- ARENA_SCENES -->').length, 2);
  assert.ok(html.indexOf('<!-- ARENA_SCENES -->') < html.indexOf('<script>'));
  assert.doesNotMatch(html, /https?:\/\/|<script\s+src|@import|\bfetch\(/);
  for (const [, target] of html.matchAll(/(?:for|aria-labelledby|aria-describedby)="([^"]+)"/g))
    assert.ok(ids.includes(target), target);
});

test('complete offline catalog, official rows, scenario and preset links', () => {
  const {nodes, rows, change} = mount();
  const catalog = JSON.parse(read('scenes.json'));
  assert.equal(nodes.scene.childElementCount, Object.keys(catalog).length);
  assert.deepEqual(JSON.parse(runInNewContext('JSON.stringify(scenes)', mount().page)), catalog);
  assert.deepEqual(rows(), official);
  for (const [key, width] of Object.entries({
    ks_flat_day: 180, eoc_flat_night: 180, tw_flat_night: 120, sp_flat_night: 120,
    ml_flat_night: 280, eol_hallow_night: 260, eol_daytime: 260
  })) {
    change('scene', key);
    assert.deepEqual(rows(), (width > 180 ? [9, 18] : [12, 24, 36]).map(h => [h, width, 0]));
  }
  for (const key of ['unknown', 'constructor', '__proto__'])
    assert.deepEqual(mount('?scenario=' + key).rows(), official);
  const linked = mount('?scenario=tw_flat_night&preset=offset');
  assert.equal(linked.nodes.scene.value, 'tw_flat_night');
  assert.deepEqual(linked.rows(), offset);
  assert.equal(linked.nodes.kind.textContent, '自定义布局');
});

test('scene metadata controls height, editability, reset and independent undo stacks', () => {
  const scenes = {
    short: {title: '短场地', width: 120, maxHeight: 17, rows: [[5, 120, 0]]},
    fixed: {title: '固定场地', width: 240, rows: [[9, 100, 2]], editable: false}
  };
  const {nodes, rows, change, apply} = mount('?scenario=short&preset=offset', scenes);
  assert.equal(nodes.scene.childElementCount, 2);
  assert.equal(nodes.offset.disabled, true);
  nodes.add.click();
  assert.deepEqual(rows(), [[5, 120, 0], [17, 120, 0]]);
  nodes.add.click();
  assert.deepEqual(rows(), [[5, 120, 0], [12, 120, 0], [17, 120, 0]]);
  assert.equal(nodes.add.disabled, true);
  apply('{"rows":[[18,12,0]]}');
  assert.match(nodes.error.textContent, /17/);
  nodes.close.click();
  change('scene', 'fixed');
  for (const id of ['add', 'load', 'copy', 'save', 'offset', 'floor', 'undo']) assert.ok(nodes[id].disabled, id);
  assert.ok(nodes.fields.hidden);
  assert.deepEqual(rows(), scenes.fixed.rows);
  assert.doesNotMatch(nodes.plot.innerHTML, /class="hit/);
  change('scene', 'short');
  assert.equal(rows().length, 3);
  nodes.undo.click();
  assert.equal(rows().length, 2);
  nodes.official.click();
  assert.deepEqual(rows(), [[5, 120, 0]]);
});

test('invalid imports leave the existing layout and history untouched', () => {
  const {nodes, apply, rows} = mount();
  const bad = [
    '', 'null', '[]', '{}', '42', '{"rows":}', '{"rows":[],"width":120}', '{"rows":[],"rows":[]}',
    '{"rows":[[5.0,12,0]]}', '{"rows":[[5,12e0,0]]}', '{"rows":[[5,12,-0.0]]}',
    ...[false, 2, 'rows', {}, [12], [[true, 12, 0]], [[null, 12, 0]], [[5, '12', 0]], [[5, 12, false]],
      [[5, 12]], [[5, 12, 0, 0]], [[4, 12, 0]], [[61, 12, 0]], [[5, 13, 0]], [[5, 10, 0]],
      [[5, 122, 0]], [[5, 12, -55]], [[5, 120, 1]], [[5, 12, 1.5]], [[5, 12, 0], [9, 14, 0]],
      [[15, 16, 0], [5, 16, 0]], Array.from({length: 7}, (_, i) => [5 + i * 5, 12, 0])
    ].map(rows => JSON.stringify({rows}))
  ];
  for (const text of bad) {
    apply(text);
    assert.ok(nodes.dialog.open && nodes.error.textContent, text);
    assert.ok(nodes.undo.disabled);
    assert.deepEqual(rows(), official);
  }
  const limits = [[5, 12, -54], [10, 12, 54], [15, 120, 0], [20, 118, 1], [25, 118, -1], [60, 12, 0]];
  apply(JSON.stringify({rows: limits}));
  assert.deepEqual(rows(), limits);
  assert.equal(nodes.dialog.open, false);
  assert.ok(nodes.add.disabled && nodes.height.disabled);
  apply('{"rows":[]}');
  assert.deepEqual(rows(), []);
  assert.ok(nodes.fields.hidden);
  nodes.add.click();
  assert.deepEqual(rows(), [[12, 120, 0]]);
  nodes.remove.click();
  assert.deepEqual(rows(), []);
});

test('precise edits, dynamically constrained steppers, undo and redo', () => {
  const {nodes, change, rows} = mount();
  assert.ok(nodes.shift.disabled);
  for (const n of [11, 13, 122, '', 'NaN', '1e2', '12.1']) change('length', n);
  for (const h of [4, 20, 61]) change('height', h);
  assert.deepEqual(rows(), official);
  change('length', 12);
  change('shift', -54);
  assert.ok(nodes.length.disabled && nodes.shiftLess.disabled);
  nodes.shiftMore.click();
  nodes.lengthMore.click();
  nodes.heightLess.click();
  assert.deepEqual(rows()[0], [11, 14, -53]);
  nodes.center.click();
  assert.equal(rows()[0][2], 0);
  nodes.layers.children[1].click();
  change('height', 16);
  assert.ok(nodes.heightLess.disabled);
  nodes.remove.click();
  assert.deepEqual(rows(), [[11, 14, 0], [36, 120, 0]]);
  nodes.undo.click();
  assert.equal(rows().length, 3);
  nodes.redo.click();
  assert.equal(rows().length, 2);
  nodes.official.click();
  assert.deepEqual(rows(), official);
  nodes.floor.click();
  assert.deepEqual(rows(), []);
  nodes.undo.click();
  nodes.offset.click();
  assert.ok(nodes.redo.disabled);
  assert.deepEqual(rows(), offset);
});

test('pointer movement uses equal scales, clamps both edges and groups each drag', () => {
  for (const width of [276, 806]) {
    const {nodes, point, rows} = mount('?preset=offset', undefined, width);
    const plot = nodes.plot;
    assert.doesNotMatch(plot.innerHTML, /NaN|Infinity/);
    assert.equal(Number(plot.width), width);
    const a = point(-12, 9), b = point(-9, 12);
    assert.ok(Math.abs((b.clientX - a.clientX) - (a.clientY - b.clientY)) < 1e-8);
    plot.onpointerdown(a);
    plot.onpointermove(b);
    assert.deepEqual(rows()[0], [12, 84, -9]);
    plot.onpointermove(point(300, 300));
    plot.onpointerup(point(300, 300));
    assert.deepEqual(rows()[0], [16, 84, 18]);
    nodes.undo.click();
    assert.deepEqual(rows(), offset);
    assert.ok(nodes.undo.disabled);
    nodes.in.click();
    assert.equal(Number(plot.width), width * 1.5);
    for (const edge of [-1, 1]) {
      plot.onpointerdown(point(-12 + edge * 42, 9));
      plot.onpointermove(point(-12 + edge * 500, 9));
      assert.deepEqual(rows()[0], [9, 96, -12]);
      plot.onpointermove(point(-12, 9));
      assert.deepEqual(rows()[0], [9, 12, -12]);
      plot.onpointercancel(point(0, 9));
      assert.deepEqual(rows(), offset);
    }
    nodes.zoom.click();
    assert.equal(Number(plot.width), width);
  }
});

test('file import, exact custom JSON download and manual clipboard fallback', async () => {
  const {nodes, page, output} = mount('?scenario=ks_flat_day');
  nodes.load.click();
  nodes.file.files = [new Blob([read('offset.json')])];
  await nodes.file.onchange({target: nodes.file});
  nodes.apply.click();
  await nodes.copy.click();
  nodes.save.click();
  assert.equal(output.filename, 'ks_flat_day.json');
  assert.equal(output.blob.type, 'application/json');
  assert.deepEqual(JSON.parse(output.copied), {rows: offset});
  assert.equal(await output.blob.text(), output.copied + '\n');
  delete page.navigator.clipboard;
  await nodes.copy.click();
  assert.ok(nodes.dialog.open && nodes.source.readOnly && nodes.source.selected);
  assert.equal(nodes.source.value, output.copied);
});

test('real scene catalog, wide and narrow plots, all 19 scenes', () => {
  const scenes = JSON.parse(read('scenes.json'));
  for (const width of [278, 858]) {
    const {nodes, rows, change, page} = mount('', scenes, width);
    assert.equal(nodes.scene.childElementCount, Object.keys(scenes).length);
    for (const [name, scene] of Object.entries(scenes)) {
      change('scene', name);
      assert.deepEqual(rows(), scene.rows, name);
      assert.equal(runInNewContext('validate(draft.rows, scene)', page), '', name);
      assert.doesNotMatch(nodes.plot.innerHTML, /NaN|Infinity|undefined/);
      const scale = runInNewContext('geometry.scale', page);
      assert.ok(scale > 0 && scale * scene.width <= width);
      assert.equal(nodes.fields.hidden, scene.editable === false || !scene.rows.length);
      if (scene.editable === false) {
        assert.equal(nodes.fixed.hidden, false);
        assert.equal(nodes.fixedRows.innerHTML.match(/<tr>/g)?.length ?? 0, scene.rows.length);
        nodes.offset.click();
        assert.deepEqual(rows(), scene.rows);
        continue;
      }
      nodes.offset.click();
      if (!nodes.offset.disabled) assert.deepEqual(rows(), offset);
      nodes.floor.click();
      assert.deepEqual(rows(), []);
      for (let i = 0; i < 7; i++) {
        nodes.add.click();
        assert.equal(runInNewContext('validate(draft.rows, scene)', page), '', name);
      }
      assert.ok(nodes.add.disabled);
      assert.equal(nodes.layers.childElementCount, rows().length);
      nodes.official.click();
      assert.deepEqual(rows(), scene.rows);
    }
  }
});

test('drawn dimensions track width, height and signed offsets at every zoom level', () => {
  const {nodes} = mount('?preset=offset', undefined, 286);
  for (const zoom of [1, 1.5, 2, 4, 8]) {
    const svg = nodes.plot.innerHTML;
    assert.equal(Number(nodes.plot.width), 286 * zoom);
    const [, left, floor, span] = svg.match(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="10" fill="url\(#hatch\)"/);
    const scale = Number(span) / 120;
    const center = Number(left) + Number(span) / 2;
    const lines = [...svg.matchAll(/<path d="M([\d.]+) ([\d.]+)h([\d.]+)" stroke="#(?:8caeca|63e4c2)"/g)];
    const actual = lines.map(([, x, y, length]) => [
      (Number(floor) - Number(y)) / scale, Number(length) / scale,
      (Number(x) + Number(length) / 2 - center) / scale
    ]).sort((a, b) => a[0] - b[0]);
    assert.equal(actual.length, offset.length);
    actual.forEach((row, i) => row.forEach((value, j) => assert.ok(Math.abs(value - offset[i][j]) < 1e-8)));
    nodes.in.click();
  }
  assert.equal(nodes.in.disabled, true);
});

test('a delayed file read cannot overwrite newer pasted JSON', async () => {
  const {nodes, rows} = mount();
  nodes.load.click();
  let complete;
  nodes.file.files = [{text: () => new Promise(resolve => complete = resolve)}];
  const pending = nodes.file.onchange({target: nodes.file});
  assert.ok(nodes.apply.disabled);
  nodes.source.value = '{"rows":[]}';
  nodes.source.oninput();
  complete(read('offset.json'));
  await pending;
  nodes.apply.click();
  assert.deepEqual(rows(), []);
});


test('local commands distinguish official and custom geometry', async () => {
  const {nodes, page} = mount();
  const command = mode => runInNewContext("command('" + mode + "')", page);
  assert.match(command('headless'), /--scenario sp_flat_night --mode headless/);
  assert.doesNotMatch(command('record'), /--custom/);
  nodes.offset.click();
  assert.ok(command('record').includes(JSON.stringify({rows: offset})));
  assert.match(command('record'), /--custom "\$folder\/platforms.json" --mode record/);
  nodes.official.click();
  assert.doesNotMatch(command('headless'), /platforms.json/);
  assert.equal(command('invalid'), '');
});

test('viewer can reopen arbitrary valid custom layouts and rejects invalid ones', () => {
  const query = (n, rows) => '?scenario=' + n + '&layout=' + encodeURIComponent(JSON.stringify({rows}));
  const data = [[8, 28, 1], [15, 40, -11]];
  const linked = mount(query('sp_flat_night', data));
  assert.deepEqual(linked.rows(), data);
  assert.equal(linked.nodes.kind.textContent, '自定义布局');
  linked.nodes.undo.click();
  assert.deepEqual(linked.rows(), official);
  assert.deepEqual(mount(query('sp_flat_night', [[3, 80, -10]])).rows(), official);
  for (const name of ['dst_flat_night', 'dc_snow_flat_night', 'eow_surface_flat']) {
    const view = mount(query(name, data));
    assert.deepEqual(view.rows(), data);
    assert.match(view.nodes.rules.textContent, /最接近/);
  }
  assert.deepEqual(mount(query('dst_flat_night', [[81, 150, 0]])).rows(), [[80, 150, 0]]);
});
