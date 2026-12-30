import { z } from "zod";
import { ROLES } from "../draft/index";
import {
	competitionCriterion,
	drawKind,
	drawnRule,
	drawRule,
	seriesId,
	stageNameSchema,
} from "./format";

// What the view queries of plan 31 answer (#481).

const id = z.string().min(1).max(64);
const count = z.int().min(0);
const status = z.enum(["pending", "live", "finished"]);

const extraWinner = {
	/** Absent if its league had no team in the event that gives the place. */
	team: id.optional(),
	champion: z.boolean(),
};

/**
 * Something of the market that stops a career's «Continuar» (plan 17, P8 and
 * P9). It stops once for each kind and `id`.
 */
const seasonStop = z.discriminatedUnion("kind", [
	/** The window of the user's league is open; `id` is the day it opened. */
	z.strictObject({ kind: z.literal("opens"), id }),
	/** A search delivered while the user's window is open. */
	z.strictObject({ kind: z.literal("search"), id: z.string() }),
	/** An offer for a player of the user's, by its id and round. */
	z.strictObject({ kind: z.literal("offer"), id: z.string() }),
	/** An offer of the user's that is over, by its id and round. */
	z.strictObject({ kind: z.literal("answer"), id: z.string() }),
	/** What lapses before the next day: that offer, or a player's request. */
	z.strictObject({ kind: z.literal("due"), id: z.string() }),
	/**
	 * The window closes today with a negotiation open or positions `missing`,
	 * without which the season does not go on; `id` is the day.
	 */
	z.strictObject({
		kind: z.literal("lastDay"),
		id,
		missing: z.array(z.enum(ROLES)).exactOptional(),
		/** Nobody the user is waiting for can fill one of them. */
		blocked: z.literal(true).exactOptional(),
	}),
]);
export type SeasonStop = z.infer<typeof seasonStop>;

const seasonOverview = z.strictObject({
	year: z.int(),
	/**
	 * The next day `season.playDay` plays, or `null` when the season is over.
	 * In a career it can be a market day without series, before 1 January too.
	 */
	day: z.int().nullable(),
	/**
	 * The day a career is on if it has no series left to play, such as a market
	 * day it rests on; if absent, it is at `day`.
	 */
	today: z.int().exactOptional(),
	/** What of the market stops a career today; absent if nothing does. */
	stops: z.array(seasonStop).exactOptional(),
	competitions: z.array(
		z.strictObject({
			id,
			status,
			/** Top of the table of the stage being played; only while it is live. */
			leader: z
				.strictObject({ team: id, seriesWins: count, seriesLosses: count })
				.optional(),
			/** Winner of the last stage, once the competition is finished. */
			champion: id.optional(),
			/**
			 * The leagues with an extra place here from the result of the event
			 * `by`, the champion's first, once it is known (plan 12, D1).
			 */
			extraPlaces: z
				.strictObject({
					by: id,
					/** The day the last series of `by` was played. */
					day: count,
					leagues: z.array(
						z.strictObject({
							league: id,
							...extraWinner,
							/** How many it sends, the extra one included. */
							places: count,
							/** The league of the user's club. */
							mine: z.boolean(),
						}),
					),
				})
				.optional(),
			/** In play order: the last stage gives the champion. */
			stages: z.array(
				z.strictObject({
					stage: id,
					/** How the stage is played: a bracket has `competition.bracket`. */
					play: z.enum([
						"roundRobin",
						"groups",
						"swiss",
						"singleElim",
						"doubleElim",
					]),
					name: stageNameSchema.optional(),
					status,
					/**
					 * The days of its first and last series, both included: the
					 * planned ones for those still to play (#2233).
					 */
					startDay: count,
					endDay: count,
				}),
			),
			/**
			 * Draws `competition.draw` shows, by the stage that owns each one:
			 * `waiting` until its teams are known, `ready` once drawn (plan 33).
			 * `stages` are the stages it places teams in (First Stand: both groups).
			 */
			draws: z.array(
				z.strictObject({
					stage: id,
					stages: z.array(id),
					status: z.enum(["waiting", "ready"]),
				}),
			),
		}),
	),
});

/** One series of a team, seen from the team. */
const teamSeries = z.strictObject({
	/** The id of `competition.schedule`, to open the series. */
	series: seriesId,
	competition: id,
	stage: id,
	day: count,
	opponent: id,
	/** Games won by the team, then by the opponent. */
	score: z.tuple([count, count]),
	won: z.boolean(),
});

const teamProfile = z.strictObject({
	chemistry: z.array(z.strictObject({ a: id, b: id, value: count.max(100) })),
	team: z.strictObject({
		id,
		name: z.string(),
		short: id.optional(),
		league: id.optional(),
		seed: z.int().positive(),
	}),
	players: z.array(
		z.strictObject({
			id,
			handle: z.string(),
			role: z.enum(ROLES),
			level: z.int(),
			nationality: z.string().optional(),
			sub: z.boolean(),
		}),
	),
	/** The five latest series, newest first. */
	recent: z.array(teamSeries).max(5),
	/** Every series of the season, newest first. */
	series: z.array(teamSeries),
	/** What the team has won or lost in a row, counting back from the latest series. */
	streak: z
		.strictObject({ result: z.enum(["won", "lost"]), length: z.int().min(1) })
		.nullable(),
	stats: z.strictObject({
		seriesWon: count,
		seriesLost: count,
		gamesWon: count,
		gamesLost: count,
		/** Seconds, rounded down; `null` before the first game. */
		averageDuration: count.nullable(),
		players: z.array(
			z.strictObject({
				player: id,
				games: count,
				kills: count,
				deaths: count,
				assists: count,
				/** Damage to champions in the season. */
				damage: count,
				/** Seconds of the games the player played. */
				seconds: count,
			}),
		),
		/** The five most played, most first. */
		champions: z.array(z.strictObject({ champion: id, games: count })).max(5),
	}),
});

/** Where a team of a bracket series comes from (`rank` is 1-based). */
const bracketSlot = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("seed"), rank: z.int().min(1) }),
	z.strictObject({ kind: z.enum(["winner", "loser"]), match: id }),
]);

const bracket = z.strictObject({
	/** Original regular-season rank or international qualifying seat, by team. */
	entrySeeds: z
		.record(
			id,
			z.strictObject({
				place: z.int().min(1),
				league: id.optional(),
				split: stageNameSchema.shape.split,
			}),
		)
		.optional(),
	/** In play order: every series comes after the ones that feed it. */
	matches: z.array(
		z.strictObject({
			id,
			side: z.enum(["upper", "lower", "final", "reset"]),
			/** 1-based round inside its side. */
			round: z.int().min(1),
			bestOf: z.int().min(1).max(5),
			teamA: id.nullable(),
			teamB: id.nullable(),
			priority: z
				.strictObject({ team: id, seed: z.int(), otherSeed: z.int() })
				.nullable(),
			/** `skipped`: a reset final that the upper team made unnecessary. */
			status: z.enum(["waiting", "ready", "done", "skipped"]),
			winner: id.nullable(),
			loser: id.nullable(),
			from: z.tuple([bracketSlot, bracketSlot]),
			/** The next stage of the split its winner or its loser goes on to (#2232). */
			exits: z
				.strictObject({ winner: id.optional(), loser: id.optional() })
				.optional(),
			/** Once played: the id of `competition.schedule` that opens it. */
			series: seriesId.optional(),
			/** Once played: games won by `teamA`, then by `teamB`. */
			score: z.tuple([count, count]).optional(),
		}),
	),
	champion: id.nullable(),
	/** Series lost by each team so far. */
	losses: z.record(id, count),
	/** The draw that ordered the first round, for stages that have one (#628, #648). */
	draw: z
		.strictObject({
			kind: drawKind.optional(),
			/** Teams from the best seed down, with their 1-based tier (or pot). */
			tiers: z.array(z.strictObject({ team: id, tier: z.int().min(1) })),
			/** First-round series in bracket order, better seed first. */
			pairs: z.array(z.tuple([id, id])),
			/** Constraints the draw had to break, in their order. */
			relaxed: z.array(drawnRule),
		})
		.optional(),
});

export type BracketView = z.infer<typeof bracket>;

/**
 * A draw as a ceremony (plan 33): the order of the steps is rebuilt from the
 * saved result with a fixed rule (D1). Groups by pots, or first-round series
 * by tiers.
 */
const draw = z.strictObject({
	/** The stage that owns the draw, and every stage it fills, in order. */
	stage: id,
	stages: z.array(id).min(1),
	kind: z.enum(["groups", "pairs"]),
	rule: z.union([
		z.strictObject({ avoidSameLeague: z.boolean() }),
		z.strictObject({
			meet: z.array(z.tuple([z.int().min(1), z.int().min(1)])),
			avoid: z.array(drawRule),
		}),
	]),
	/** Pots or tiers, with their teams by entry place (SV6). */
	origins: z.array(
		z.strictObject({
			number: z.int().min(1),
			/** The Swiss balance every team of the tier shares, if any (SV8). */
			record: z.strictObject({ wins: count, losses: count }).optional(),
			teams: z.array(id),
		}),
	),
	/** Groups (their stage id) or first-round series (their bracket id). */
	destinations: z.array(z.strictObject({ id, size: z.int().min(1) })),
	steps: z.array(
		z.strictObject({
			team: id,
			/** `number` of the pot or tier. */
			origin: z.int().min(1),
			destination: id,
			/** 0-based place inside the destination. */
			slot: count,
			/** Rules this step breaks for the first time (D2). */
			relaxed: z.array(drawnRule).optional(),
		}),
	),
	/** Rules the result breaks. */
	relaxed: z.array(drawnRule),
});

export type DrawView = z.infer<typeof draw>;

const standingRow = z.strictObject({
	team: id,
	rank: z.int().min(1),
	seriesWins: count,
	seriesLosses: count,
	gameWins: count,
	gameLosses: count,
	/**
	 * The criterion that split the team from the ones it was tied with (`tied`,
	 * itself included) and each one's value. `none` with teams in `tied`: a
	 * tiebreaker series is still to play.
	 */
	explanation: z.strictObject({
		criterion: z.union([competitionCriterion, z.literal("none")]),
		tied: z.array(id),
		values: z.record(id, z.int()),
	}),
});

const table = {
	rows: z.array(standingRow),
	/** Tiebreaker series still to play. */
	pending: z.array(z.strictObject({ a: id, b: id })),
};

const standings = z.strictObject({
	...table,
	/** The two group tables of a cross-group stage (LCK Cup), by group result. */
	groups: z
		.strictObject({
			winner: z.strictObject({ ...table, points: count }),
			loser: z.strictObject({ ...table, points: count }),
		})
		.optional(),
	/**
	 * A Swiss stage, round by round (#487): each series with the balance its
	 * teams brought to it, the constraints relaxed to pair the round and where
	 * each team stands.
	 */
	swiss: z
		.strictObject({
			wins: count,
			losses: count,
			/** Rounds the stage plays at most, paired or not. */
			totalRounds: z.int().min(1),
			rounds: z.array(
				z.strictObject({
					round: z.int().min(1),
					relaxed: z.array(z.enum(["region", "rematch"])),
					series: z.array(
						z.strictObject({
							teams: z.tuple([id, id]),
							/** Wins and losses of the first team before the series. */
							record: z.tuple([count, count]),
							/** Games the series is played to: Bo1, Bo3 or Bo5. */
							bestOf: z.union([z.literal(1), z.literal(3), z.literal(5)]),
							winner: id.optional(),
							/** Games won by each team, in the order of `teams`. */
							score: z.tuple([count, count]).optional(),
							/** The id of `competition.schedule` that opens it. */
							series: seriesId.optional(),
						}),
					),
				}),
			),
			teams: z.array(
				z.strictObject({
					team: id,
					wins: count,
					losses: count,
					status: z.enum(["active", "qualified", "eliminated"]),
				}),
			),
		})
		.optional(),
	/**
	 * Where the places of the table lead, from the formats: a later stage
	 * (`stage`) or an international event (`competition` alone). `group`
	 * reads the places of one group table.
	 */
	destinations: z.array(
		z.strictObject({
			from: z.int().min(1),
			to: z.int().min(1),
			competition: id,
			stage: id.optional(),
			group: z.enum(["winner", "loser"]).optional(),
			/**
			 * An extra place of the league, which the event `by` gives: at stake
			 * without `won`. Its team is the champion or the best of its league.
			 * `open` while a champion that ends below the place can still take it.
			 */
			extra: z
				.strictObject({
					by: id,
					won: z
						.strictObject({
							...extraWinner,
							open: z.literal(true).optional(),
						})
						.optional(),
				})
				.optional(),
		}),
	),
});

export type StandingsView = z.infer<typeof standings>;

/**
 * What the places of a team's table give in its split (#2232): `in`, the stage
 * that closes it (`to`); `playIn`, series that can lead there; `out`, nothing.
 */
const race = z.strictObject({
	to: id,
	/** Neighbours that give the same, from the first place to the last. */
	places: z.array(
		z.strictObject({
			from: z.int().min(1),
			to: z.int().min(1),
			reach: z.enum(["in", "playIn", "out"]),
		}),
	),
	/** What the team has: for good if `settled`, else by its place now. Absent before the first series. */
	reach: z.enum(["in", "playIn", "out"]).optional(),
	settled: z.boolean(),
});

export type StageRaceView = z.infer<typeof race>;

const ahead = z.array(z.strictObject({ competition: id, stage: id }));

export type StagesAheadView = z.infer<typeof ahead>;

/**
 * One series of `competition.schedule`. Open: the core may add detail (its
 * allocation explanation, priority) that the views do not read.
 */
const scheduleSlot = z.object({
	/** Opens the series once played (`season.seriesSummary`, `season.matchView`). */
	id: seriesId,
	competition: id,
	stage: id,
	day: count,
	/** `null` while the team is not known yet. */
	teams: z.tuple([id.nullable(), id.nullable()]),
	bestOf: z.int().min(1).max(5).optional(),
	status: z.enum(["played", "ready", "pending"]),
	winner: id.optional(),
	/** Games won by each team, in the order of `teams`. */
	score: z.tuple([count, count]).optional(),
	/** In a bracket stage, the id of its series in `competition.bracket`. */
	match: id.optional(),
	/**
	 * Its round inside the stage, as the bracket and Swiss views name it (#679):
	 * `n` numbers the round where its name has a number, `index` the series of
	 * a bracket round that has several.
	 */
	round: z
		.strictObject({
			kind: z.enum([
				"matchday",
				"swiss",
				"tiebreaker",
				"final",
				"semifinal",
				"quarterfinal",
				"round",
				"upperFinal",
				"upperRound",
				"lowerFinal",
				"lowerRound",
				"grandFinal",
				"reset",
			]),
			n: z.int().min(1).optional(),
			index: z.int().min(1).optional(),
		})
		.optional(),
	/** Its place among the series of its competition that day: 2 of 4. */
	order: z.strictObject({ index: z.int().min(1), count: z.int().min(1) }),
});

const winLoss = { won: count, lost: count };
/** Sorted by champion, then by player and champion. */
const pickRecords = z.strictObject({
	champions: z.array(z.strictObject({ champion: id, ...winLoss })),
	players: z.array(z.strictObject({ player: id, champion: id, ...winLoss })),
});

export type PickRecordsView = z.infer<typeof pickRecords>;

export type ScheduleView = z.infer<typeof scheduleSlot>[];

export const competitionViews = {
	overview: seasonOverview,
	teamProfile,
	bracket,
	draw,
	standings,
	race,
	schedule: z.array(scheduleSlot),
	pickRecords,
};
