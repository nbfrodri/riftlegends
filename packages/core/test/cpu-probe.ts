import { cpuUsage } from "node:process";

/** The reference on a normal runner of the CI: 1.15 to 1.18 s (#2178). */
export const NORMAL_CPU_MS = 1200;

// Fixed work, independent of the simulator and of the runner's speed.
export function referenceWork(rounds: number): number {
	let score = 1;
	for (let round = 0; round < rounds; round++) {
		const teams = new Map<number, { attack: number; defense: number }>();
		for (let id = 0; id < 256; id++) {
			score = (Math.imul(score, 1664525) + 1013904223) | 0;
			teams.set(id, { attack: score & 1023, defense: (score >>> 10) & 1023 });
		}
		for (const team of teams.values()) {
			const rival = teams.get(score & 255);
			if (rival) score = (score + team.attack - rival.defense) | 0;
		}
	}
	return score;
}

export function cpuProbe() {
	const start = cpuUsage();
	const score = referenceWork(160_000);
	const { user, system } = cpuUsage(start);
	return { score, ms: (user + system) / 1000 };
}

export function judgeSeason(
	season: number,
	budget: number,
	before: number,
	after: number,
) {
	if (season < budget) return "fits";
	// Both probes must explain the overrun. Never pass a scaled time.
	const factor = Math.min(before, after) / NORMAL_CPU_MS;
	if (factor > 1.25 && season < budget * factor) return "not judged";
	return "fails";
}
