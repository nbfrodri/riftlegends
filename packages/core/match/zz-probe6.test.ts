import { writeFileSync } from "node:fs";
import { ROLES } from "@rift-legends/contracts";
import { it } from "vitest";
import { scenario } from "./calibration/scenarios";
import { MATCH_CONTESTS, playMatch } from "./loop";

it("probe sim availability", () => {
	const byOut = [0, 0, 0, 0, 0];
	const assistsByOut = [0, 0, 0, 0, 0];
	for (let seed = 0; seed < 300; seed++) {
		const { events, state } = playMatch(
			scenario(0, seed, "real"),
			MATCH_CONTESTS,
		);
		const sideOf = new Map<string, string>();
		for (const side of ["blue", "red"] as const)
			for (const r of ROLES) sideOf.set(state.context[side].players[r], side);
		const deaths: { who: string; from: number; to: number }[] = [];
		for (const e of events) {
			const base = (e.minute - 1) * 60 + e.second;
			for (const k of e.kills) {
				const at = base + (k.fightSecond ?? 0);
				if (e.kind === "fight" && e.minute >= 15) {
					const side = sideOf.get(k.killer);
					let out = 0;
					for (const [who, s] of sideOf)
						if (
							s === side &&
							who !== k.killer &&
							deaths.some((d) => d.who === who && d.from < at - 10 && d.to > at)
						)
							out++;
					byOut[out] = (byOut[out] ?? 0) + 1;
					assistsByOut[out] = (assistsByOut[out] ?? 0) + k.assists.length;
				}
				deaths.push({ who: k.victim, from: at, to: k.respawnAt ?? at });
			}
		}
	}
	writeFileSync(
		"/tmp/claude-1000/s/649567856201/scratchpad/sim-avail.json",
		JSON.stringify({ byOut, assistsByOut }),
	);
}, 1_200_000);
