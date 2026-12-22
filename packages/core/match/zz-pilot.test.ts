import { test } from "vitest";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMinute } from "./loop";
import { createMatch } from "./state";

// Pilot on seeds no test plays.
test("pilot", { timeout: 3_600_000 }, () => {
	const FROM = Number(process.env.FROM); const N = Number(process.env.N);
	const base = matchSetup().match;
	const withRisk = (blue: "safe"|"balanced"|"risky") => ({ ...base, teams: base.teams.map((t) => ({ ...t, strategy: { ...t.strategy, risk: t.id === matchSetup().blue.team ? blue : ("balanced" as const) } })) });
	for (const [name, match] of [["safe", withRisk("safe")], ["risky", withRisk("risky")]] as const) {
		const cpu = process.cpuUsage(); const r = { trailed: 0, comebacks: 0, led: 0, throws: 0, both: 0 };
		for (let seed = FROM; seed < FROM + N; seed++) {
			let state = createMatch(matchSetup({ seed, match }));
			while (state.winner === null && state.minute < 20) state = playMinute(state, MATCH_CONTESTS).state;
			const gap = state.blue.gold - state.red.gold;
			if (state.winner !== null || Math.abs(gap) < 3000) continue;
			while (state.winner === null) state = playMinute(state, MATCH_CONTESTS).state;
			r.both++;
			if (gap < 0) { r.trailed++; if (state.winner === "blue") r.comebacks++; }
			else { r.led++; if (state.winner === "red") r.throws++; }
		}
		const c = process.cpuUsage(cpu);
		console.log("PILOT", name, N, JSON.stringify(r), ((c.user + c.system) / 1e6).toFixed(0) + "s cpu");
	}
});
