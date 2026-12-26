import type { Role, Side } from "@rift-legends/contracts";
import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { ROLES } from "@rift-legends/contracts/roles";
import { loadRealContent } from "../../content/real";
import cblol from "../../content/real/cblol.json";
import lck from "../../content/real/lck.json";
import lcp from "../../content/real/lcp.json";
import lcs from "../../content/real/lcs.json";
import lec from "../../content/real/lec.json";
import lpl from "../../content/real/lpl.json";
import { max } from "../../math";
import {
	type CrossingRow,
	type CrossingSide,
	compIdentity,
	crossingSide,
} from "../composition/crossings";
import type { IdentityChampion } from "../composition/identities";

/** What the measure reads of a snapshot game (Leaguepedia, CC BY-SA). */
export type ProGame = Pick<
	RealSnapshot["games"][number],
	"id" | "teams" | "winner" | "lines"
>;

/** The 2026 games of the six leagues. */
export const LEAGUES: readonly {
	games: readonly (ProGame &
		Pick<RealSnapshot["games"][number], "lengthSeconds">)[];
}[] = [
	cblol as never,
	lck as never,
	lcp as never,
	lcs as never,
	lec as never,
	lpl as never,
];

/** A row of plan 41, §3.3: front-to-back over dive splits by protectors. */
export type ProRow = CrossingRow | "backlineVsDiveGuarded";

/** One pro game as the crossing reads it. */
export interface ProLine {
	readonly teams: Record<Side, string>;
	readonly winner: Side;
	readonly roles: Record<Side, Record<Role, string>>;
	readonly sides: Record<Side, CrossingSide>;
	/** Each row that applies, with its side and largest weight per 10,000. */
	readonly rows: ReadonlyMap<ProRow, { side: Side; weight: number }>;
	/** The side the table favours (plan 41, §3.3), or `null` when even. */
	readonly favoured: Side | null;
}

const CONTESTS = ["fight", "objective", "siege"] as const;
const PHASES = ["early", "mid", "late"] as const;
/** Tempo and scaling cancel across phases: left out of the favoured side. */
const PHASED = new Set<CrossingRow>(["tempoVsScaling", "scalingVsTempo"]);

/** Rows that apply, their weights and the favoured side of a lineup pair. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function crossingsOf(blue: CrossingSide, red: CrossingSide) {
	const rows = new Map<ProRow, { side: Side; weight: number }>();
	const points = new Map<string, number>();
	for (const contest of CONTESTS) {
		for (const phase of PHASES) {
			const result = compIdentity(blue, red, contest, phase);
			for (const side of ["blue", "red"] as const) {
				const own = side === "blue" ? blue : red;
				for (const c of result[side].crossings) {
					const row: ProRow =
						c.row === "backlineVsDive" && own.protectors >= 2
							? "backlineVsDiveGuarded"
							: c.row;
					const seen = rows.get(row);
					if (!seen || c.weight > seen.weight)
						rows.set(row, { side, weight: c.weight });
					const key = `${row}:${side}`;
					const value = PHASED.has(c.row) ? 0 : c.weight * c.points;
					points.set(key, max(points.get(key) ?? 0, value));
				}
			}
		}
	}
	// A row both sides have cancels out: it favours neither.
	for (const row of rows.keys())
		if (points.has(`${row}:blue`) && points.has(`${row}:red`)) {
			rows.delete(row);
			points.delete(`${row}:blue`);
			points.delete(`${row}:red`);
		}
	let score = 0;
	for (const [key, value] of points)
		score += key.endsWith(":blue") ? value : -value;
	const favoured: Side | null = score > 0 ? "blue" : score < 0 ? "red" : null;
	return { rows, favoured };
}

/**
 * Classifies pro games with the detector of the match (plan 41, P1). A game
 * with a champion out of the content or a role nobody played is skipped.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function classify(
	games: readonly ProGame[],
	champions: ReadonlyMap<string, IdentityChampion>,
) {
	const lines: ProLine[] = [];
	let skipped = 0;
	for (const game of games) {
		const blue = game.teams.find((t) => t.side === "blue")?.id;
		const red = game.teams.find((t) => t.side === "red")?.id;
		const roles = { blue: {}, red: {} } as Record<
			Side,
			Partial<Record<Role, string>>
		>;
		const teams: Record<Side, Partial<Record<Role, IdentityChampion>>> = {
			blue: {},
			red: {},
		};
		for (const line of game.lines) {
			const side = line.team === blue ? "blue" : "red";
			const id = line.champion;
			const champion = id === undefined ? undefined : champions.get(id);
			if (line.role && id && champion) {
				roles[side][line.role] = id;
				teams[side][line.role] = champion;
			}
		}
		const full = (side: Side) => ROLES.every((role) => teams[side][role]);
		if (!blue || !red || !full("blue") || !full("red")) {
			skipped++;
			continue;
		}
		const sides = {
			blue: crossingSide(teams.blue as Record<Role, IdentityChampion>),
			red: crossingSide(teams.red as Record<Role, IdentityChampion>),
		};
		lines.push({
			teams: { blue, red },
			winner: game.winner === blue ? "blue" : "red",
			roles: roles as Record<Side, Record<Role, string>>,
			sides,
			...crossingsOf(sides.blue, sides.red),
		});
	}
	return { lines, skipped };
}

/** The 2026 games of the six leagues, with the real champions. */
export function proLines() {
	const champions = new Map(
		loadRealContent().draft.champions.map((c) => [
			c.id,
			{ ...c, positions: c.positions.map((p) => p.role) },
		]),
	);
	return classify(
		LEAGUES.flatMap((league) => league.games),
		champions,
	);
}
