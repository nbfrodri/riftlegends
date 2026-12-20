import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { attributeProfiles, playerLevel, type Role } from "./attributes.ts";
import { groupBy } from "./normalization.ts";
import { compare } from "./queries.ts";
import { leagues, secondDivisions } from "./scope.ts";

// Plan 53, D7: players with 10 or more games in both leagues of a region the
// same year are rated twice, once in each league. The gap between the two
// levels checks the league points of the second division.

const minGames = 10;

interface BridgePlayer {
	player: string;
	second: string;
	topLevel: number;
	secondLevel: number;
}

export interface BridgeRegion {
	/** The top league of the region. */
	region: string;
	players: BridgePlayer[];
}

function rolesPlayed(snapshot: RealSnapshot) {
	const lines = snapshot.games.flatMap((game) =>
		game.lines.flatMap((line) => (line.role ? [line] : [])),
	);
	return new Map(
		Array.from(
			groupBy(lines, (line) => line.player),
			([player, rows]) => {
				const [role] = [...groupBy(rows, (row) => row.role ?? "")].sort(
					(a, b) => b[1].length - a[1].length || compare(a[0], b[0]),
				)[0] ?? [""];
				return [player, { games: rows.length, role: role as Role }];
			},
		),
	);
}

function levelIn(snapshot: RealSnapshot) {
	const profileOf = attributeProfiles(snapshot);
	return (player: string, role: Role) =>
		playerLevel(profileOf(player, role).attributes, role);
}

/** Both ratings of each bridge player, career left out, by region. */
export function bridgePlayers(
	top: readonly RealSnapshot[],
	second: readonly RealSnapshot[],
): BridgeRegion[] {
	return leagues.map(({ id }) => {
		const league = top.find((snapshot) => snapshot.league.id === id);
		const divisions = secondDivisions.flatMap(({ id: division, top }) =>
			top === id
				? second.filter((snapshot) => snapshot.league.id === division)
				: [],
		);
		if (!league) return { region: id, players: [] };
		const inTop = rolesPlayed(league);
		const topLevel = levelIn(league);
		const players = divisions.flatMap((division) => {
			const secondLevel = levelIn(division);
			return [...rolesPlayed(division)].flatMap(([player, { games }]) => {
				const main = inTop.get(player);
				if (!main || main.games < minGames || games < minGames) return [];
				return [
					{
						player,
						second: division.league.id,
						topLevel: topLevel(player, main.role),
						secondLevel: secondLevel(player, main.role),
					},
				];
			});
		});
		return {
			region: id,
			players: players.sort((a, b) => compare(a.player, b.player)),
		};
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
				`- ${p.player}: ${p.topLevel} en ${region}, ${p.secondLevel} en ${p.second}`,
		),
	);
	return [
		"### Jugadores puente (plan 53, D7)",
		"",
		"Nivel de cada jugador con 10 o más partidas en las dos ligas de su región, sin trayectoria.",
		"",
		"| Región | Jugadores | Diferencia media (segunda menos top) |",
		"| --- | ---: | ---: |",
		...regions.map(row),
		...(details.length ? ["", ...details] : []),
	].join("\n");
}
