import { writeFileSync } from "node:fs";
import { ROLES } from "@rift-legends/contracts";
import { it } from "vitest";
import { scenario } from "./calibration/scenarios";
import { MATCH_CONTESTS, playMatch } from "./loop";

const KINDS = ["baron", "dragon", "elder", "herald", "tower", "inhibitor"];

it("probe K20", () => {
	const out: Record<string, unknown[]> = { 1: [], 2: [], 3: [] };
	for (let seed = 0; seed < 1000; seed++) {
		const { events, state } = playMatch(
			scenario(0, seed, "real"),
			MATCH_CONTESTS,
		);
		const sideOf = new Map<string, string>();
		for (const side of ["blue", "red"] as const)
			for (const r of ROLES) sideOf.set(state.context[side].players[r], side);
		const at = (e: { minute: number; second: number }, extra = 0) =>
			(e.minute - 1) * 60 + e.second + extra;
		const deaths = events
			.flatMap((e) =>
				e.kills.map((k) => ({
					second: at(e, k.fightSecond ?? 0),
					side: sideOf.get(k.victim),
					kind: e.kind,
				})),
			)
			.sort((a, b) => a.second - b.second);
		const fights: {
			first: number;
			last: number;
			lost: Record<string, number>;
			kinds: string[];
		}[] = [];
		for (const d of deaths) {
			if (!d.side) continue;
			const g = fights.at(-1);
			if (g && d.second - g.last <= 15) {
				g.last = d.second;
				g.lost[d.side] = (g.lost[d.side] ?? 0) + 1;
				g.kinds.push(d.kind);
			} else
				fights.push({
					first: d.second,
					last: d.second,
					lost: { [d.side]: 1 },
					kinds: [d.kind],
				});
		}
		const taken = events
			.filter((e) => KINDS.includes(e.kind))
			.map((e) => ({ second: at(e), side: e.side, kind: e.kind }));
		for (const f of fights) {
			const blue = f.lost.blue ?? 0;
			const red = f.lost.red ?? 0;
			const margin = Math.abs(blue - red);
			if (!margin) continue;
			const winner = blue < red ? "blue" : "red";
			const next = taken.filter(
				(t) =>
					t.side === winner && t.second > f.last && t.second <= f.last + 60,
			);
			const first = next[0];
			(out[String(Math.min(margin, 3))] as unknown[]).push({
				minute: Math.floor(f.first / 60),
				lost: winner === "blue" ? red : blue,
				won: winner === "blue" ? blue : red,
				delay: first ? first.second - f.last : null,
				kind: first ? first.kind : null,
				kinds: next.map((t) => t.kind),
				events: f.kinds,
			});
		}
	}
	writeFileSync(
		"/tmp/claude-1000/s/649567856201/scratchpad/sim-k20.json",
		JSON.stringify(out),
	);
}, 3_600_000);
