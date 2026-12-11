import { writeFileSync } from "node:fs";
import { ROLES } from "@rift-legends/contracts";
import { it } from "vitest";
import { scenario } from "./calibration/scenarios";
import { MATCH_CONTESTS, playMatch } from "./loop";

it("probe participation", () => {
	const kp: Record<string, number> = {};
	let teamKills = 0;
	const byKind: Record<
		string,
		{
			kills: number;
			assists: number;
			jgSup: number;
			part: Record<string, number>;
		}
	> = {};
	for (let seed = 0; seed < 300; seed++) {
		const { events, state } = playMatch(
			scenario(0, seed, "real"),
			MATCH_CONTESTS,
		);
		const role = new Map<string, string>();
		for (const side of ["blue", "red"] as const)
			for (const r of ROLES) role.set(state.context[side].players[r], r);
		for (const e of events)
			for (const k of e.kills) {
				teamKills++;
				const seen = new Set(
					[k.killer, ...k.assists].map((p) => role.get(p) ?? "?"),
				);
				for (const r of seen) kp[r] = (kp[r] ?? 0) + 1;
				const b = (byKind[e.kind] ??= {
					kills: 0,
					assists: 0,
					jgSup: 0,
					part: {},
				});
				for (const r of seen) b.part[r] = (b.part[r] ?? 0) + 1;
				b.kills++;
				b.assists += k.assists.length;
				if (seen.has("jungle") || seen.has("support")) b.jgSup++;
			}
	}
	const out = {
		kp: Object.fromEntries(
			Object.entries(kp).map(([r, n]) => [r, (n * 100) / teamKills]),
		),
		byKind,
	};
	writeFileSync(
		"/tmp/claude-1000/s/649567856201/scratchpad/kp.json",
		JSON.stringify(out),
	);
}, 1_200_000);
