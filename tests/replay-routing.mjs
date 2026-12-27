// node tests/replay-routing.mjs — read only the bundled JSON, execute the current template.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL('../site/' + name, import.meta.url), 'utf8');
const data = JSON.parse(read('index.html').split('const DATA = ')[1].split(';\n</script>')[0]);
const script = read('template.html').split('<script>').at(-1).split('</script>')[0];
const { theater, previews, leaderboard: { entries } } = data;

// Exercise the real row buttons and telemetry without a browser or canvas playback.
function mount(DATA) {
  const nodes = {};
  const get = id => nodes[id] ??= {
    value: id.endsWith('search') ? '' : 'ALL', hidden: true,
    classList: { add() {}, toggle() {} }, addEventListener() {}, scrollIntoView() {},
    parentElement: { getBoundingClientRect: () => ({ width: 600, height: 390 }) },
    getContext: () => ({ setTransform() {} }),
  };
  const page = { DATA, document: { getElementById: get, querySelectorAll: () => [] },
    addEventListener() {}, requestAnimationFrame() { page.scheduled = true; } };
  page.window = page;
  runInNewContext(script, page);
  return { page, get, html: id => get(id).innerHTML };
}

const runs = [...Object.values(theater), theater.arcade.racer];
const { page, get, html } = mount(data);
assert.equal(get('theater-count').textContent, '5 cards · 6 examples');
assert.equal(html('theater-cards').match(/class="t-card /g).length, 5);
const buttons = [...html('lb-tbody').matchAll(/onclick="(jumpToTheater|openTapeModal)\((\d+)\)">([^<]+)/g)];
assert.equal(new Set(buttons.map(m => m[2])).size, entries.length);
let jumps = 0, tapes = 0, details = 0;
for (const [, handler, index, label] of buttons) {
  const e = entries[index];
  const match = runs.find(r => r.run_file === e.run_file && r.sha256 === e.determinism_hash);
  assert.equal(handler, match ? 'jumpToTheater' : 'openTapeModal', e.run_file);
  if (match) {
    jumps++;
    page.jumpToTheater(+index);
    assert.ok(html('theater-telemetry').includes(e.determinism_hash));
    assert.ok(html('theater-telemetry').includes(`openTapeModal(${index})`));
  } else if (previews[e.run_file]?.actions.length) {
    tapes++;
    assert.equal(label, 'View Tape');
  } else {
    details++;
    assert.equal(label, 'Run Details');
  }
  page.openTapeModal(+index);
  assert.ok(get('modal-sub').textContent.startsWith(e.run_file + ' ·'));
}
assert.equal(jumps, 6);
get('lb-sort').value = 'game';
get('lb-eng-status').value = '剧场上线';
page.renderLeaderboard();
assert.equal(html('lb-tbody').match(/jumpToTheater/g).length, jumps);
assert.doesNotMatch(html('lb-tbody'), /openTapeModal/);

const arcadeRows = entries.filter(e => [theater.arcade.run_file, theater.arcade.racer.run_file].includes(e.run_file));
const leaderboard = { entries: arcadeRows };
for (const [mode, arcade] of [
  ['JS Racer', { ...theater.arcade, sha256: theater.sokoban.sha256 }],
  ['2048', { ...theater.arcade, racer: { ...theater.arcade.racer, samples: [] } }],
]) {
  const one = mount({ leaderboard, theater: { arcade } });
  assert.equal(one.get('theater-count').textContent, '1 card · 1 example');
  assert.ok(one.html('theater-telemetry').includes(`>${mode}</div>`));
  assert.equal(one.html('lb-tbody').match(/jumpToTheater/g).length, 1);
}
const empty = mount({ leaderboard });
assert.equal(empty.get('replay-theater').hidden, true);
assert.ok(!empty.page.scheduled);
assert.doesNotMatch(empty.html('lb-tbody'), /jumpToTheater|View Tape|剧场上线/);
empty.page.openTapeModal(0);
assert.match(empty.get('modal-tape').textContent, /No action preview/);
assert.ok(!mount(null).page.scheduled);

const ref = entries.find(e => e.game_id === 'ext_q1k3_deep');
const media = { id: 'q1k3', game_id: ref.game_id, run_file: ref.run_file,
  determinism_hash: ref.determinism_hash, video: true, verified: true };
const paired = m => mount({leaderboard: {entries: entries.filter(e => e.game_id === ref.game_id)}, native_media: [m]});
const withMovie = paired(media);
assert.equal(withMovie.get('native-index').hidden, false);
assert.equal(withMovie.html('lb-tbody').match(/native.html#q1k3/g).length, 1);
assert.match(withMovie.html('lb-tbody'), /原生录像/);
assert.match(paired({...media, verified:false, video:false}).html('lb-tbody'), /复跑截图/);
for (const bad of [{game_id:'other'}, {run_file: ref.run_file + '.old'}, {determinism_hash: 'sha256:'+'0'.repeat(64)}, {id:'x" onclick="x'}]) {
  const page = paired({...media, ...bad});
  assert.equal(page.get('native-index').hidden, true);
  assert.doesNotMatch(page.html('lb-tbody'), /native.html#/);
}

const stale = mount({ leaderboard: data.leaderboard, previews, theater: {
  sokoban: { ...theater.sokoban, run_file: theater.sokoban.run_file + '.old' },
  aiwana: { ...theater.aiwana, trace: [] },
  clash: { ...theater.clash, sha256: null },
} });
assert.ok(!stale.page.scheduled);
assert.doesNotMatch(stale.html('lb-tbody'), /jumpToTheater|剧场上线/);
console.log(`OK: ${entries.length} rows, ${jumps} examples, ${tapes} tapes, ${details} details; partial and empty theater`);
