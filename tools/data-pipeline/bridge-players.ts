import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { attributeProfiles, playerLevel, type Role } from "./attributes.ts";
import { compare } from "./queries.ts";
import { leagues, secondDivisions } from "./scope.ts";

// Plan 53, D7: players with 10 or more games in the same role in both leagues
// of a region the same year are rated twice, once in each league, without
// their career. The gap between the two levels sets the league points of the
// second division (`league-points.ts`).

const minGames = 10;

interface BridgePlayer {
	player: string;
	role: Role;
	second: string;
	topLevel: number;
	secondLevel: number;
}

export interface BridgeRegion {
	/** The top league of the region. */
	region: string;
	players: BridgePlayer[];
}

/** Games of each player in each role. */
function gamesByRole(snapshot: RealSnapshot) {
	const counts = new Map<string, number>();
	for (const game of snapshot.games)
		for (const { player, role } of game.lines)
			if (role) {
				const key = JSON.stringify([player, role]);
				counts.set(key, (counts.get(key) ?? 0) + 1);
			}
	return counts;
}

/** Who played 10 or more games in one role in both leagues. */
export function bridgePairs(top: RealSnapshot, second: RealSnapshot) {
	const inTop = gamesByRole(top);
	return [...gamesByRole(second)]
		.filter(
			([key, games]) => games >= minGames && (inTop.get(key) ?? 0) >= minGames,
		)
		.map(([key]) => {
			const [player, role] = JSON.parse(key) as [string, Role];
			return { player, role };
		})
		.sort((a, b) => compare(a.player, b.player) || compare(a.role, b.role));
}

/** The level of a player in a role of the league, career left out. */
export function levelIn(snapshot: RealSnapshot, points?: number) {
	const profileOf = attributeProfiles(snapshot, [], points);
	return (player: string, role: Role) =>
		playerLevel(profileOf(player, role).attributes, role);
}

/** Both levels of each bridge player, by region, with these league points. */
export function bridgePlayers(
	top: readonly RealSnapshot[],
	second: readonly RealSnapshot[],
	points: ReadonlyMap<string, number>,
): BridgeRegion[] {
	return leagues.map(({ id }) => {
		const league = top.find((snapshot) => snapshot.league.id === id);
		if (!league) return { region: id, players: [] };
		const topLevel = levelIn(league);
		const divisions = second.filter((snapshot) =>
			secondDivisions.some(
				(division) => division.top === id && division.id === snapshot.league.id,
			),
		);
		const players = divisions.flatMap((division) => {
			const secondLevel = levelIn(division, points.get(division.league.id));
			return bridgePairs(league, division).map(({ player, role }) => ({
				player,
				role,
				second: division.league.id,
				topLevel: topLevel(player, role),
				secondLevel: secondLevel(player, role),
			}));
		});
		return { region: id, players };
	});
}

/** The section of the data PR summary. */
export function bridgeSection(regions: readonly BridgeRegion[]) {
	const row = ({ region, players }: BridgeRegion) => {
		if (!players.length) return `| ${region} | Sin jugadores puente | — |`;
		const gap =
			players.reduce((sum, p) => sum + p.secondLevel - p.topLevel, 0) /
			players.length;
		return `| ${region} | ${players.length} | ${Math.round(gap * 10) / 10} |`;
	};
	const details = regions.flatMap(({ region, players }) =>
		players.map(
			(p) =>
				`- ${p.player} (${p.role}): ${p.topLevel} en ${region}, ${p.secondLevel} en ${p.second}`,
		),
	);
	return [
		"### Jugadores puente (plan 53, D7)",
		"",
		"Nivel, sin trayectoria, de cada jugador con 10 o más partidas en el mismo rol en las dos ligas de su región.",
		"",
		"| Región | Jugadores | Diferencia media (segunda menos top) |",
		"| --- | ---: | ---: |",
		...regions.map(row),
		...(details.length ? ["", ...details] : []),
	].join("\n");
}
