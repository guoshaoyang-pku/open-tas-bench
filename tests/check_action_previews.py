"""Run from the repository root after building the standalone site."""
import hashlib
import json
from collections import Counter
from pathlib import Path
import runpy
import subprocess
import sys

sys.dont_write_bytecode = True
assert __debug__, "Assertions required"
template = Path("site/template.html").read_text()
assert "textContent = actionPreviewText(e, pv);" in template
script = template.split("<script>")[-1].split("</script>")[0]
subprocess.run(["node", "--check", "-"], input=script, text=True, check=True)
bundle = Path("site/index.html").read_text().split("const DATA = ", 1)[1].split(";\n</script>", 1)[0]
data = json.loads(bundle)
entries = data["leaderboard"]["entries"]
previews = data["previews"]
assert len(entries) == len(previews) == len({e["run_file"] for e in entries}) == 5097

# Run only the actual pure routing / extraction code. No DOM, canvas or event handlers.
js = """
const assert = require('node:assert/strict');
const DATA = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const entries = DATA.leaderboard.entries.map((e,index)=>({...e,index}));
"""
js += script[script.index("  const TH = "):script.index("\n", script.index("  const theaterTargetFor = "))] + "\n"
js += script[script.index("  function decodeCrispInputs("):script.index("  window.openTapeModal =")]
js += r"""
const result = {theater:0, tapes:0, details:0, crisp:{}, empty:{}};
for (const e of entries) {
  const f = e.run_file, p = previews[f], button = tapeButton(e);
  const info = actionPreviewText(e,p), inputs = decodeCrispInputs(e,p);
  if (theaterTargetFor(e)) result.theater++;
  else if (hasItems(p.actions)) {
    assert.match(button, />View Tape</);
    result.tapes++;
  } else {
    assert.match(button, />Run Details</);
    assert.match(info, /0 recorded actions\./);
    result.details++;
    result.empty[f] = info;
  }
  if (inputs) {
    result.crisp[f] = inputs;
    if (inputs.spans.length) assert.deepEqual(JSON.parse(info.split('\n').at(-1)), inputs.spans);
    else assert.match(info, /No buttons held/);
  } else if (p.actions.length) {
    const old = 'Total actions: ' + p.total + (p.truncated ? ' (showing first ' + p.actions.length + ')' : '') + '\n' + JSON.stringify(p.actions);
    assert.equal(info, old, f);
  }
}
const e = entries.find(e => e.game_id === 'ext_crisp_c_balltour' && e.action_count);
const idle = entries.find(e => e.game_id === 'ext_crisp_c_balltour' && !e.action_count);
const empty = previews[idle.run_file];
assert.equal(decodeCrispInputs(idle,undefined),null);
assert.match(actionPreviewText(idle,undefined),/No action preview/);
assert.equal(decodeCrispInputs({...idle,agent_id:'unknown'},empty),null);
for (const changed of [{notes:''},{tick_rate_hz:0},{game_id:'foreign'},{frames_or_moves:0},
  {frames_or_moves:1801},{frames_or_moves:3.5},{action_count:1},{extra:{}}])
  assert.equal(decodeCrispInputs({...idle,...changed},empty),null);
for (const changed of [{actions:null},{truncated:true},{total:1}])
  assert.equal(decodeCrispInputs(idle,{...empty,...changed}),null);
function parse(actions) {
  return decodeCrispInputs({...e,action_count:actions.length},{actions,total:actions.length,truncated:false});
}
for (const bad of [['{'],['null'],[{}],[1],[[1,1]],[[0,0,1]],[[0,1,64]],[[0,2,0]],
  [[-1,2,1]],[[0,1.1,1]],[[0,1,'1']],[[e.frames_or_moves,1,1]],[[0,3,1],[2,1,2]]])
  assert.equal(parse(bad),null);
assert.deepEqual(parse(['[0,2,1]',[2,1,63]]),{spans:[[0,2,1],[2,1,63]],pressed:3,idle:e.frames_or_moves-3});
console.log(JSON.stringify(result));
"""
result = json.loads(subprocess.run(["node", "-e", js], input=bundle, text=True,
                                    stdout=subprocess.PIPE, check=True).stdout)
routes = {k:result[k] for k in ("theater","tapes","details")}
assert routes == dict(theater=6,tapes=4905,details=186), routes

# Verify against original submissions, not just the bundle's action_count.
groups, digest_groups = Counter(), Counter()
empty_digest = "sha256:" + hashlib.sha256(b"[]").hexdigest()
for e in entries:
    f = e["run_file"]
    run = json.loads(Path(f).read_text())
    assert all(run[k] == e[k] for k in ("determinism_hash","game_id","level_id","agent_id","frames_or_moves")), f
    eng = e["engineering"]
    value = run
    for key in eng["source_field"].split("."):
        value = value[key]
    assert eng["verified_double_run"] is True and value is True, f
    actions = run["actions"]
    assert isinstance(actions,list) and len(actions) == e["action_count"] == previews[f]["total"], f
    assert (f in result["empty"]) == (actions == []), f
    shown = previews[f]["actions"]
    assert len(shown) == min(500, len(actions)) and previews[f]["truncated"] == (len(actions) > 500), f
    for original, saved in zip(actions, shown):
        if isinstance(original, (dict, list)) or original is None:
            saved = json.loads(saved) if isinstance(saved, str) else saved
        assert saved == original, f
    if actions:
        continue
    x, n, g = run["extra"], run["frames_or_moves"], run["game_id"]
    assert x == e["extra"] and previews[f] == dict(actions=[], total=0, truncated=False)
    hashes = [h for h in (run.get("actions_sha256"),x.get("actions_sha256"),x.get("trace_sha256")) if h is not None]
    assert all(h == empty_digest for h in hashes), f
    digest_groups["actions_sha256" if run.get("actions_sha256") or x.get("actions_sha256") else
                  "trace_sha256" if x.get("trace_sha256") else "unavailable"] += 1
    text = result["empty"][f]
    if n == 0:
        assert x["solved"] is False
        group = "zero_moves_unsolved"
    elif g.startswith("ext_crisp_c_"):
        assert f in result["crisp"] and result["crisp"][f] == dict(spans=[], pressed=0, idle=n)
        group = "crisp_noop"
    elif g == "ext_js_marble_race":
        assert "Default drop" in text and x["chosen_slot"] == x["original_slot"] and x["release_tick"] == x["action_events"] == 0
        group = "default_marble_drop"
    elif g in ("ext_js_pinertia","ext_mini_rts"):
        assert x["action_count"] == 0 and ("No flipper events" if g == "ext_js_pinertia" else "No player commands") in text
        group = "pinertia_no_flip" if g == "ext_js_pinertia" else "mini_rts_no_commands"
    else:
        assert x["solved"] is False
        if g in ("ext_js_starbattle","ext_js_tents_and_trees"):
            assert x["nodes_expanded"] + x["aux_steps"] == x["total_steps"] == n
        elif g in ("ext_py_futoshiki","ext_py_kakuro_amani"):
            assert x["nodes_expanded"] == n
        else:
            assert g == "ext_cpp_picross_solver" and x["steps_expanded"] == n and x["actions_count"] == 0
        assert f"Solver steps: {n}." in text, f
        group = "solver_work_only"
    groups[group] += 1

# Load the six adapter definitions without calling main or any native binary.
# Compare against the original per-frame policies, original compressor and saved receipts.
tested = set()
totals = Counter()
for path in sorted(Path("harness/adapters").glob("ext_crisp_c*/run_and_verify.py")):
    adapter = runpy.run_path(str(path))
    report = json.loads(adapter["SUMMARY_PATH"].read_text())
    assert "noop_tape = [0] * MAX_FRAMES" in path.read_text()
    for game in report["games"]:
        cfg = next(c for c in adapter["GAMES"] if c["id"] == game["game_id"])
        for kind in ("baseline","scripted"):
            ref = game[kind]
            f = ref["replay_file"]
            assert f not in tested
            tested.add(f)
            raw = json.loads(Path(f).read_text())
            assert raw["commit_sha"] == report["commit_sha"] == adapter["COMMIT_SHA"]
            assert raw["agent_id"] == ref["agent_id"] and raw["determinism_hash"] == ref["sha256"] and ref["double_run_match"]
            n = ref["frames"]
            assert n == raw["frames_or_moves"] and raw["tick_rate_hz"] == adapter["TICK_RATE_HZ"]
            limit = adapter["MAX_FRAMES"]
            assert limit == raw["extra"]["max_frames"]
            policy = [0] * limit if kind == "baseline" else cfg["scripted_fn"](limit)
            decoded = result["crisp"][f]
            assert decoded["spans"] == raw["actions"] == adapter["compress_actions"](policy,n), f
            masks = [0] * n
            for start, duration, mask in decoded["spans"]:
                masks[start:start+duration] = [mask] * duration
            assert masks == policy[:n] and decoded["idle"] == masks.count(0) and decoded["pressed"] == n - masks.count(0), f
            totals[kind+"_rows"] += 1
            totals[kind+"_frames"] += n
            totals[kind+"_pressed_frames"] += decoded["pressed"]
            totals[kind+"_nonzero_spans"] += len(decoded["spans"])
assert tested == set(result["crisp"]) and len(tested) == 66
assert groups == dict(zero_moves_unsolved=125,solver_work_only=17,crisp_noop=33,default_marble_drop=6,pinertia_no_flip=4,mini_rts_no_commands=1)
print(json.dumps(dict(routes=routes,details=groups,empty_array_digest=empty_digest,
                      empty_digest_evidence_by_run=digest_groups,crisp_policy_check=totals,
                      recovered_nonempty_tapes_from_details=0), indent=2, sort_keys=True))
