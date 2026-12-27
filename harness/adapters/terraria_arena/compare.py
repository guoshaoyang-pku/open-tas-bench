"""Compare official and custom layouts in independent, windowless trials."""
import argparse
import csv
import json
from pathlib import Path
import statistics
import subprocess
import sys

import arena
from replay import digest, write_json


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--scenario", nargs="+", choices=sorted(arena.SCENES), required=True)
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--custom", type=Path, required=True)
    args = parser.parse_args()
    names = args.scenario
    if not 1 <= len(names) <= 4 or len(set(names)) != len(names) or args.rounds <= 0:
        parser.error("Specify 1–4 distinct scenarios and a positive number of rounds")
    out, source = args.out.resolve(), args.source.resolve()
    if source == out or source in out.parents or any(c.isspace() for c in str(out)):
        parser.error("Use a fresh path without spaces outside the source")
    custom = arena.read_custom(args.custom)
    for n in names:
        arena.layout(n, custom)
    out.mkdir(parents=True, exist_ok=False)
    variants = {label: arena.stage(source, out/label, names, rows, "classic_candidate")
                for label, rows in (("official", None), ("custom", custom))}
    rows, kits = [], {}
    for index in range(args.rounds):
        # Alternate order to limit startup and host-load effects. Only the
        # world seed is fixed. The simulator's RNG is not synchronized.
        order = list(variants)
        if index % 2:
            order.reverse()
        for layout in order:
            run = f"round-{index + 1:02d}"
            root = out/layout
            cmd = [sys.executable, "-B", "scripts/run_trials.py", "--scenario", *names,
                   "--attempts", "1", "--parallel", str(len(names)), "--timeout", "1200", "--run", run]
            if index:
                cmd.append("--no-build")
            subprocess.run(cmd, cwd=root, check=True)
            folder = root/".runs"/run
            arena.check_results(folder, variants[layout], False)
            for f in sorted(folder.glob("w*/out/results.jsonl")):
                r = json.loads(f.read_text())
                name, audit = r["scenario"], r["arena"]
                kit = {k: audit[k] for k in ("Gear", "Weapons", "BaseHealth", "MaxHealth", "Buffs", "GameMode")}
                if kits.setdefault(name, kit) != kit:
                    raise RuntimeError(f"Conflicting kits for {name}")
                rows.append(dict(scenario=name, layout=layout, round=index + 1, result=r["result"],
                                 ticks=audit["FightTicks"], seconds=r["seconds"], hits=r["hits"],
                                 damage=r["damage_taken"], zone_misses=audit["OutsideZoneTicks"],
                                 below_floor=audit["BelowFloorTicks"], setup_spawns=audit["SetupSpawns"],
                                 layout_id=audit["layout_id"], trace_sha256=digest(Path(r["state"]))))
            with (out/"attempts.csv").open("w", newline="") as target:
                writer = csv.DictWriter(target, fieldnames=list(rows[0]))
                writer.writeheader()
                writer.writerows(rows)
    totals = []
    for name in names:
        for label in variants:
            obs = [x for x in rows if x["scenario"] == name and x["layout"] == label]
            valid = [x for x in obs if not x["zone_misses"] and not x["below_floor"]]
            wins = [x for x in valid if x["result"] == "victory"]
            totals.append(dict(scenario=name, layout=label, attempts=len(obs), valid=len(valid),
                               wins=len(wins), zero_hit=sum(x["hits"] == 0 for x in wins),
                               median_seconds=statistics.median(x["ticks"] for x in wins)/60 if wins else None,
                               median_hits=statistics.median(x["hits"] for x in wins) if wins else None))
    write_json(out/"comparison.json", dict(world_seed=20261028, matched_combat_rng=False, kits=kits,
                                           layouts=variants, totals=totals, trials=rows))
    print(json.dumps(totals, indent=2))


if __name__ == "__main__":
    main()
