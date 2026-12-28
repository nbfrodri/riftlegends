import {
	type MatchContent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { packagedDraftContent, packagedMatchContent } from "../../content";
import { indexContent } from "../../content/content-index";
import { loadRealContent } from "../../content/real";
import { clamp } from "../../math/int";
import { shuffle } from "../../rng/helpers";
import { SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { syntheticContent } from "../../test/synthetic-content";
import { earlyMarks } from "../ended-marks";
import { MATCH_CONTESTS, matchDuration, playMatch } from "../loop";
import { mentalEdge } from "../mental";
import { playerStats } from "../player-stats";
import type { MatchSetup } from "../state";
import { championDeathsOf, picksOf } from "./champion-deaths";
import { goldAhead } from "./gold-at-15";
import { takersOf } from "./killer-fit";
import { levelsAt } from "./levels";
import { paceOf } from "./pace";
import { pitCounts } from "./sides";
import { soulResult } from "./souls";
import { playsOf } from "./special-plays";
import {
	deathTimes,
	fightOutcomes,
	objectiveTimes,
	structureTakes,
} from "./takes";
import { varietyOf } from "./variety";

const POOL = Array.from({ length: 10 }, (_, i) => `c${i}`);
const lineup = (team: string, champions: readonly (string | undefined)[]) => ({
	team,
	roles: Object.fromEntries(
		ROLES.map((role, i) => {
			const champion = champions[i];
			if (!champion)
				throw new Error(`Missing calibration champion for ${role}`);
			return [role, champion];
		}),
	) as MatchSetup["blue"]["roles"],
});
export type Pool = "control" | "packaged" | "real-champions" | "real";
const laneOf = (role: Role) => (role === "support" ? "bot" : role);
/** The champions each role draws: those whose first position it is. */
export const primaryPools = (draft: typeof packagedDraftContent) =>
	ROLES.map((role) =>
		draft.champions
			.filter((champion) => champion.positions[0]?.role === role)
			.map((champion) => champion.id),
	);

const opening = {
	game: 1,
	decisive: false,
	stage: "regular",
	results: [],
} as const;

export function setup(
	seed: number,
	draft: MatchSetup["draft"],
	match: MatchContent,
	blue: MatchSetup["blue"],
	red: MatchSetup["red"],
): MatchSetup {
	return {
		seed,
		game: 1,
		draft,
		match,
		blue,
		red,
		mental: {
			blue: mentalEdge(draft, match, blue, "blue", opening),
			red: mentalEdge(draft, match, red, "red", opening),
		},
	};
}

function realScenario(edge: number, seed: number): MatchSetup {
	const { draft, match } = loadRealContent();
	const { rosters } = indexContent(draft);
	const teams = match.teams.filter(
		({ id }) => rosters.get(id)?.size === ROLES.length,
	);
	// Play each pairing in both side assignments, with distinct match streams.
	const side = seed % 2;
	const rng = createRng(deriveSeed((seed - side) / 2, SCOPES.draft));
	const [first, second] = shuffle(rng, teams);
	if (!first || !second) throw new Error("Real calibration needs two rosters");
	const pairs = primaryPools(draft).map((choices) => shuffle(rng, choices));
	const lineups = [
		lineup(
			first.id,
			pairs.map(([champion]) => champion),
		),
		lineup(
			second.id,
			pairs.map(([, champion]) => champion),
		),
	] as const;
	const blue = lineups[side === 0 ? 0 : 1];
	const red = lineups[side === 0 ? 1 : 0];
	const boostedIds = new Set(
		Array.from(rosters.get(blue.team)?.values() ?? [], ({ id }) => id),
	);
	const boosted =
		edge === 0
			? match
			: {
					...match,
					players: match.players.map((player) =>
						boostedIds.has(player.id)
							? {
									...player,
									attributes: Object.fromEntries(
										Object.entries(player.attributes).map(([key, value]) => [
											key,
											clamp(value + edge, 0, 100),
										]),
									) as typeof player.attributes,
								}
							: player,
					),
				};
	return setup(seed, draft, boosted, blue, red);
}

/** With an edge, add attribute points to the blue lineup. */
export function scenario(edge: number, seed: number, pool: Pool): MatchSetup {
	if (pool === "real") return realScenario(edge, seed);
	const { draft: control, match } = syntheticContent(POOL, ["a", "b"]);
	const packaged = pool !== "control";
	const source =
		pool === "real-champions"
			? loadRealContent()
			: { draft: packagedDraftContent, match: packagedMatchContent };
	// Hold player strength and team strategy constant while sampling the real
	// champion profiles, matchups and synergies across both sides.
	const draft = packaged
		? {
				...source.draft,
				players: control.players.map((player) => ({ ...player, mains: [] })),
			}
		: control;
	const boosted: MatchContent = {
		...match,
		champions: packaged ? source.match.champions : match.champions,
		players: match.players.map((p) =>
			p.id.startsWith("a-")
				? {
						...p,
						attributes: Object.fromEntries(
							Object.entries(p.attributes).map(([k, v]) => [k, v + edge]),
						) as typeof p.attributes,
					}
				: p,
		),
	};
	const rng = createRng(deriveSeed(seed, SCOPES.draft));
	const pairs = packaged
		? primaryPools(source.draft).map((choices) =>
				shuffle(rng, choices).slice(0, 2),
			)
		: ROLES.map((_, i) => [POOL[i], POOL[i + ROLES.length]]);
	const blue = lineup(
		"a",
		pairs.map(([first]) => first),
	);
	const red = lineup(
		"b",
		pairs.map(([, second]) => second),
	);
	return setup(seed, draft, boosted, blue, red);
}

/** Many games of a scenario, with what the calibration bands read. */
export function sample(games: number, edge: number, pool: Pool, from = 0) {
	return Array.from({ length: games }, (_, index) => {
		const seed = from + index;
		const setup = scenario(edge, seed, pool);
		const { state, events, snapshots, marked } = playMatch(
			setup,
			MATCH_CONTESTS,
		);
		const at20 = snapshots.find((s) => s.minute === 20);
		const seconds = matchDuration(events.at(-1));
		const stats = playerStats(
			events.map((e, i) => ({ ...e, position: i + 1 })),
			{
				blue: { ...state.context.blue, champions: setup.blue.roles },
				red: { ...state.context.red, champions: setup.red.roles },
			},
			state.context.rules,
			seconds,
		);
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
		const teams = (["blue", "red"] as const).map((side) => {
			const roleOf = new Map(
				ROLES.map((role) => [state.context[side].players[role], role]),
			);
			const empty = {
				kills: 0,
				deaths: 0,
				assists: 0,
				laneWins: 0, // Lane trades won in its lane (the support: the bot's).
				goldShare: 0,
				damageShare: 0,
				takenShare: 0, // Share of the damage the team takes (K60).
				dpm: 0, // Damage per minute (#1132).
				rating: 0,
				vision: 0, // Vision score per 30 minutes.
				csPerMinute: 0, // From the map at the nexus' second (#1174).
			};
			const line = Object.fromEntries(
				ROLES.map((role) => [role, { ...empty }]),
			) as Record<Role, typeof empty>;
			let kills = 0;
			for (const e of events.filter((e) => e.kind === "lane"))
				for (const role of ROLES)
					if (e.side === side && e.zone === `lane-${laneOf(role)}`)
						line[role].laneWins++;
			for (const k of events.flatMap((e) => e.kills)) {
				const victim = roleOf.get(k.victim);
				if (victim) line[victim].deaths++;
				const killer = roleOf.get(k.killer);
				if (!killer) continue;
				kills++;
				line[killer].kills++;
				for (const id of k.assists) {
					const helper = roleOf.get(id);
					if (helper) line[helper].assists++;
				}
			}
			// Gold and damage by role, as a share of the team (plan 08, K7).
			const teamStats = stats.filter(
				(p) => p.team === state.context[side].team,
			);
			const total = (key: "gold" | "damage" | "damageTaken") =>
				teamStats.reduce((sum, p) => sum + p[key], 0);
			for (const role of ROLES) {
				const mine = teamStats.find(
					(p) => p.player === state.context[side].players[role],
				);
				if (!mine) throw new Error(`Missing calibration stats for ${role}`);
				line[role].goldShare = (mine.gold / total("gold")) * 100;
				line[role].damageShare = (mine.damage / total("damage")) * 100;
				line[role].takenShare = (mine.damageTaken / total("damageTaken")) * 100;
				line[role].dpm = (mine.damage * 60) / seconds;
				line[role].rating = mine.rating;
				line[role].vision = (mine.vision * 1800) / seconds;
				line[role].csPerMinute = (mine.cs * 60) / seconds;
			}
			return { kills, line, kinds: state.context[side].kinds };
		});
		const sideOfPlayer = new Map(
			(["blue", "red"] as const).flatMap((side) =>
				ROLES.map((role) => [state.context[side].players[role], side] as const),
			),
		);
		const roleOfPlayer = new Map(
			(["blue", "red"] as const).flatMap((side) =>
				ROLES.map((role) => [state.context[side].players[role], role] as const),
			),
		);
		const streaks = events.flatMap((e) =>
			e.kills.flatMap(({ killer, multikill }) => {
				const role = roleOfPlayer.get(killer);
				return role && multikill ? [{ role, count: multikill }] : [];
			}),
		);
		return {
			takes: structureTakes(state, events),
			pace: paceOf(state, events, snapshots),
			objectives: objectiveTimes(state, events),
			pits: pitCounts(events),
			...fightOutcomes(state, events),
			deaths: deathTimes(events),
			levels: levelsAt(snapshots),
			streaks,
			takers: takersOf(state.context, events),
			plays: playsOf(events, roleOfPlayer),
			variety: varietyOf(events, roleOfPlayer, sideOfPlayer),
			championDeaths: championDeathsOf(events, picksOf(state)),
			teams,
			goldAhead: goldAhead(earlyMarks(events, marked, state.context.rules)),
			soul: soulResult(state),
			winner: state.winner as Side,
			minutes: state.minute,
			kills: state.blue.kills + state.red.kills,
			towers: events.filter((event) => event.kind === "tower").length,
			dragons: state.blue.drakes.length + state.red.drakes.length,
			/** Total gold, as the pros' frame at 20:00; 0 if it ended before. */
			goldAt20: { blue: at20?.blue.gold ?? 0, red: at20?.red.gold ?? 0 },
			finalGold: { blue: state.blue.gold, red: state.red.gold },
		};
	});
}
