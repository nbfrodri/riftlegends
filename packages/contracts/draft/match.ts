import { z } from "zod";
import { position } from "../envelope";
import { staffMember } from "../staff";
import { PERSONALITIES } from "./ai";
import { checkChampionReference, checkDuplicates } from "./content-validation";
import { teamStrategy } from "./plan";
import { PLAYER_ATTRIBUTES, type PlayerAttribute } from "./player-attributes";
import { snapshotLogo } from "./snapshot-content";

export {
	LOW_RELEVANCE,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "./player-attributes";

// Match simulation of plan 08: its facts and the content it reads. Points
// and chances are fixed point (scale 10,000, plan 05).

export const MATCH_EVENTS = [
	"lane",
	"gank",
	"kill",
	"fight",
	"siege",
	"dive",
	"invade",
	"roam",
	"tower",
	"inhibitor",
	"grub",
	"dragon",
	"herald",
	"baron",
	"elder",
	"nexus",
] as const;

/** Where an event happens, for the minimap (plan 23). */
export const MAP_ZONES = [
	"lane-top",
	"lane-mid",
	"lane-bot",
	"jungle-blue-top",
	"jungle-blue-bot",
	"jungle-red-top",
	"jungle-red-bot",
	"dragon-pit",
	"baron-pit",
	"base-blue",
	"base-red",
] as const;

const id = z.string().min(1).max(64);
const side = z.enum(["blue", "red"]);
const points = z.int();
/** Per 10,000. */
const share = z.int().min(0).max(10000);
const multikillCount = z.union([
	z.literal(2),
	z.literal(3),
	z.literal(4),
	z.literal(5),
]);
const MATCH_ROLES = ["top", "jungle", "mid", "bot", "support"] as const;

const perSide = <T extends z.ZodType>(item: T) =>
	z.strictObject({ blue: item, red: item });

/** Summoner spells of Summoner's Rift, as the match names them (#374). */
export const SPELLS = [
	"barrier",
	"cleanse",
	"exhaust",
	"flash",
	"ghost",
	"heal",
	"ignite",
	"smite",
	"teleport",
] as const;
export type Spell = (typeof SPELLS)[number];
const spell = z.enum(SPELLS);

/**
 * Generic items a player buys with his gold (#338): one per kind of champion,
 * boots and three that answer the rival. Not the whole shop.
 */
const ITEMS = [
	"boots",
	"crit",
	"fighter",
	"mage",
	"tank",
	"utility",
	"armor",
	"magicResist",
	"antiHeal",
] as const;
export type Item = (typeof ITEMS)[number];
/** Levels of a champion and the items he can carry. */
const level = z.int().min(1).max(18);
const carried = z.array(z.enum(ITEMS)).max(6);

/** Mental attributes that count per player in a contest (#767). */
export const MENTAL_CAUSES = [
	"composure",
	"experience",
	"resilience",
	"focus",
] as const;
export type MentalCause = (typeof MENTAL_CAUSES)[number];
/** Why a living player took the most from a contest: his mental or his communication (#768). */
const STRUGGLE_CAUSES = [...MENTAL_CAUSES, "communication"] as const;
export type StruggleCause = (typeof STRUGGLE_CAUSES)[number];
/** The two spells a player carries, different. */
const spellPair = z
	.tuple([spell, spell])
	.refine(([a, b]) => a !== b, "two different spells");
/** Smite goes with the jungler, and only with him. */
const smiteRule = (
	role: (typeof MATCH_ROLES)[number],
	pair: readonly Spell[],
) => pair.includes("smite") === (role === "jungle");
const rolePairs = (required: boolean) =>
	z
		.strictObject(
			Object.fromEntries(
				MATCH_ROLES.map((role) => [
					role,
					required ? spellPair : spellPair.optional(),
				]),
			) as Record<(typeof MATCH_ROLES)[number], typeof spellPair>,
		)
		.refine(
			(pairs) =>
				MATCH_ROLES.every((role) => {
					const pair = pairs[role] as readonly Spell[] | undefined;
					return !pair || smiteRule(role, pair);
				}),
			"Smite goes with the jungler only",
		);

/** Resources a player spends in a contest and recovers with time (#339, #374). */
const resource = z.enum(["ult", ...SPELLS]);
/** One list per side, present only when one of them has something. */
const listedPerSide = <T extends z.ZodType>(item: T, what: string) =>
	z
		.strictObject({
			// Five players with an ultimate and two spells each.
			blue: z.array(item).max(15),
			red: z.array(item).max(15),
		})
		.refine(
			({ blue, red }) => blue.length + red.length > 0,
			`list ${what} only when there is any`,
		);

const struggle = z.strictObject({
	role: z.enum(MATCH_ROLES),
	cause: z.enum(STRUGGLE_CAUSES),
});

const teamProfile = z.strictObject({
	phases: z.strictObject({ early: points, mid: points, late: points }),
	contests: z.strictObject({
		lane: points,
		jungle: points,
		fight: points,
		objective: points,
		siege: points,
	}),
});

export const matchStartedFact = {
	game: position,
	blue: id,
	red: id,
	profiles: perSide(teamProfile),
	/**
	 * The Farming of both junglers and how much faster blue's clears for it, per
	 * 10,000; red's, as much slower (#2247). Games before version 90 lack it.
	 */
	jungle: z
		.strictObject({ farming: perSide(z.int()), edge: z.int() })
		.optional(),
};

/** The elements of the dragons (plan 35, #910). */
export const DRAKES = [
	"infernal",
	"mountain",
	"ocean",
	"cloud",
	"hextech",
	"chemtech",
] as const;
export type Drake = (typeof DRAKES)[number];

const finisher = z.strictObject({ role: z.enum(MATCH_ROLES), gold: position });

export const matchEventFact = {
	game: position,
	minute: position,
	second: z.int().min(0).max(59),
	kind: z.enum(MATCH_EVENTS),
	/** The side that won the event. */
	side,
	zone: z.enum(MAP_ZONES),
	kills: z.array(
		z.strictObject({
			killer: id,
			victim: id,
			assists: z.array(id),
			/** Seconds since the opening kill of this fight. */
			fightSecond: position.optional(),
			/** Highest tier of the chain, on the kill that completed it. */
			multikill: multikillCount.optional(),
			firstBlood: z
				.strictObject({
					killerGold: position,
					assistGold: position,
				})
				.optional(),
			/** Consecutive kills without dying, recorded at each tier reached. */
			spree: z
				.union([
					z.literal(3),
					z.literal(4),
					z.literal(5),
					z.literal(6),
					z.literal(7),
					z.literal(8),
				])
				.optional(),
			/**
			 * What the victim's level adds to the kill's gold, when it adds any; those
			 * who assisted share half as much on top of their own (#1301).
			 */
			levelGold: z.int().positive().optional(),
			/** Additional gold paid to the killer for ending the victim's spree. */
			shutdown: z.int().positive().optional(),
			soloKill: z.literal(true).optional(),
			/** Second of the game the victim comes back; absent in older logs. */
			respawnAt: position.optional(),
			/** The casualty that left all five opponents down in this fight. */
			ace: z.literal(true).optional(),
		}),
	),
	/**
	 * Roles of each side that were down when the contest started, listed only
	 * when someone was (issue #529); absent in older logs.
	 */
	down: z
		.strictObject({
			blue: z.array(z.enum(MATCH_ROLES)).max(5),
			red: z.array(z.enum(MATCH_ROLES)).max(5),
		})
		.refine(
			({ blue, red }) => blue.length + red.length > 0,
			"list who was down only when someone was",
		)
		.optional(),
	/**
	 * Living players of each side whose own mental or communication took the
	 * most from the contest, with the cause that took the most, listed only
	 * when someone did (#767, #768); absent in older logs.
	 */
	struggled: z
		.strictObject({
			blue: z.array(struggle).max(5),
			red: z.array(struggle).max(5),
		})
		.refine(
			({ blue, red }) => blue.length + red.length > 0,
			"list who struggled only when someone did",
		)
		.optional(),
	/**
	 * Resources that counted in the contest and went on cooldown, win or lose,
	 * with the second of the game each is ready again (#339); absent in older logs.
	 */
	spent: listedPerSide(
		z.strictObject({
			role: z.enum(MATCH_ROLES),
			resource,
			readyAt: position,
		}),
		"what was spent",
	).optional(),
	/** Who took part with a resource on cooldown (#339); absent in older logs. */
	onCooldown: listedPerSide(
		z.strictObject({ role: z.enum(MATCH_ROLES), resource }),
		"what was on cooldown",
	).optional(),
	/** Gold each side earned from the event. */
	gold: perSide(z.int().nonnegative()),
	/** Chance `side` had of winning the event. */
	chance: share,
	causes: z.array(z.strictObject({ key: id, points })),
	/**
	 * Towers: 1 to 3 along the lane, 4 the nexus towers. A siege or a dive
	 * says the tower it went at; a gank, lane, hunt or fight, the loser's
	 * outer (1) or inner (2) tower it was played under (plan 45, E4).
	 */
	tier: z.int().min(1).max(4).optional(),
	/**
	 * The side that started the play, when it may differ from the one that
	 * won it: a dive the defender denies (plan 45, E4).
	 */
	initiator: side.optional(),
	/** The role that left its lane in a roam (plan 45, E6). */
	roamer: z.enum(MATCH_ROLES).optional(),
	/** Void grubs: how many each side took of the group of three. */
	grubs: perSide(z.int().nonnegative()).optional(),
	/**
	 * Plates the winner took of the loser's standing lane tower: in a lane or
	 * a siege, and the ones left as the tower falls (plan 45, #1395, #1397).
	 */
	plates: perSide(z.int().nonnegative()).optional(),
	/**
	 * Who killed the objective of a pit and the gold it paid him alone, by
	 * side; the rest is the five players' (#893). A split of the grubs has one
	 * on each side. None for a side with its five players down, and absent in
	 * older logs.
	 */
	finishers: z
		.strictObject({
			blue: finisher.optional(),
			red: finisher.optional(),
		})
		.optional(),
	/** Gold of the first tower of the game over any other (#893); part of `gold`. */
	firstTower: z.int().positive().optional(),
	/** A dragon's element (plan 35, #910); absent in older logs. */
	drake: z.enum(DRAKES).optional(),
	/** The opposing jungler took the objective from the side controlling the pit. */
	steal: z
		.strictObject({
			jungler: id,
			controllingSide: side,
			defenders: z.int().min(2).max(5),
			opposingSmite: z.boolean(),
		})
		.optional(),
};

export const matchEndedFact = {
	game: position,
	winner: id,
	/** In seconds. */
	duration: position,
	players: z.array(
		z.strictObject({
			player: id,
			team: id,
			champion: id,
			kills: position,
			deaths: position,
			assists: position,
			gold: position,
			damage: position,
			participation: share,
			/** Simulated vision score of the game. */
			vision: position,
			rating: z.int().min(0).max(100),
			/** Level at the end of the game (#338); absent in older logs. */
			level: level.optional(),
			/** Items at the end of the game, in the order bought (#338). */
			items: carried.optional(),
			// Plan 42 (#1332, #1374); all absent in older logs.
			cs: position.optional(),
			/** At 10:00 and 15:00; absent if the game ended before. */
			gold10: position.optional(),
			cs10: position.optional(),
			xp10: position.optional(),
			gold15: position.optional(),
			cs15: position.optional(),
			xp15: position.optional(),
			/** Estimated, like the damage dealt. */
			damageTaken: position.optional(),
			/** Kills nobody assisted, only with some. */
			soloKills: z.int().positive().optional(),
			/** His part in the first kill of the game. */
			firstBlood: z.enum(["kill", "assist"]).optional(),
			/** Estimated from the vision score. */
			wardsPlaced: position.optional(),
			wardsCleared: position.optional(),
			controlWards: position.optional(),
		}),
	),
	/** The side that took the first of each; absent in older logs (#1332). */
	firsts: z
		.strictObject({
			tower: side.nullable(),
			dragon: side.nullable(),
			herald: side.nullable(),
			baron: side.nullable(),
		})
		.optional(),
	/** Dragons each side took, without the elder; absent in older logs. */
	dragons: perSide(position).optional(),
	/** Events that swung the chance the most, by their index among this game's `match.event` facts. */
	decisive: z.array(z.strictObject({ event: position, swing: points })).max(3),
	/** Each completed streak and its fight's index among this game's events. */
	multikills: z
		.array(
			z.strictObject({ event: position, killer: id, count: multikillCount }),
		)
		.optional(),
};

export type MatchEndedLine = Readonly<
	z.infer<typeof matchEndedFact.players>[number]
>;

const rating = z.int().min(0).max(100);
const stat = z.int().min(0).max(10);
const seconds = position;
/** Gold of an objective: its killer's own, and the global one of each player (#893). */
const pitGold = z.strictObject({ killer: position, each: position });
const timer = z.strictObject({ first: seconds, respawn: seconds });
const perRole = <T extends z.ZodType>(item: T) =>
	z.strictObject({
		top: item,
		jungle: item,
		mid: item,
		bot: item,
		support: item,
	});

/**
 * Experience of a game (#338): what each player earns and the total that
 * takes him to each level.
 */
const experience = z.strictObject({
	/** Total experience to reach levels 2 to 18, growing. */
	levels: z
		.array(z.int().positive())
		.length(17)
		.refine(
			(levels) => levels.every((xp, i) => i === 0 || xp > (levels[i - 1] ?? 0)),
			"each level takes more experience than the one before",
		),
	/** What each role farms in a minute alive. */
	farm: perRole(position),
	/** What the killer earns per level of the victim. */
	kill: position,
	/** What the assistants share per level of the victim. */
	assist: position,
	/** What each player of the side that takes an objective earns. */
	objectives: z.strictObject({
		grub: position,
		dragon: position,
		herald: position,
		baron: position,
		elder: position,
	}),
});

/** Price and ability haste of each generic item (#338). */
const items = z.strictObject(
	Object.fromEntries(
		ITEMS.map((id) => [
			id,
			z.strictObject({
				cost: z.int().min(1),
				haste: z.int().min(0).max(100),
			}),
		]),
	) as Record<
		Item,
		z.ZodObject<{ cost: z.ZodInt; haste: z.ZodInt }, z.core.$strict>
	>,
);

/**
 * Death time of the wiki (issue #528): `BRW + BRW × TIF`. `brw` is the base
 * in tenths of a second for levels 1 to 18; each `tif` step starts at `from`
 * seconds, adds `perStep` thousandths of a point every `step` seconds on top
 * of `base`, and the sum never passes `cap` (of 100,000).
 */
const deathTimer = z.strictObject({
	brw: z.array(z.int().min(1)).length(18),
	step: z.int().min(1),
	tif: z
		.array(
			z.strictObject({
				from: seconds,
				base: position,
				perStep: position,
			}),
		)
		.min(1),
	cap: z.int().min(0).max(100_000),
});

/** Fixed-point points of an edge: far below what exact arithmetic needs. */
const edgePoints = z.int().min(0).max(100_000_000);
/** What a trait or a tempo moves a chance by, per 10,000 of it. */
const shift = z.int().min(-10_000).max(10_000);

/**
 * How often the plays of a map happen and what decides them (#1347; plan 35
 * and plan 45). Chances are per 10,000.
 */
const plays = z.strictObject({
	/**
	 * Chance that a spawned dragon is contested without a fight won before it,
	 * in a whole minute: the first of the game and the rest. From how long the
	 * 2026 pros leave each one up (`timelines.json`, K35 `dragonWait`).
	 */
	dragon: z.strictObject({ first: share, later: share }),
	grub: z.strictObject({
		/** Chance that they are contested in a whole minute they are up (K67). */
		contest: share,
		/** Chance that the loser still takes one (2-1). */
		split: share,
	}),
	gank: z.strictObject({
		/** Chance in each minute from 3 to 14, before what the teams bring (K65). */
		chance: share,
		/** What each point of the jungler's above 50 adds to it. */
		skirmishing: shift,
		lanePressure: shift,
		/** What each team's tempo adds to it. */
		tempo: z.strictObject({ slow: shift, balanced: shift, fast: shift }),
	}),
	/**
	 * Chance that a won bot lane ends in a kill (K63 and K6). A top or mid duel
	 * takes the pros' share of it (`laneKills`, #540).
	 */
	soloKill: share,
	/** Scale of the pros' chance of a roam after a kill in a lane (0.38 a game). */
	roam: share,
	/** Points of the tower for the defender of a dive (K68). */
	diveTurret: edgePoints,
	siege: z.strictObject({
		/** Points at the pit for who sieged a lane next to it (61 % take it). */
		pitPriority: edgePoints,
		/** Points per point above 50 of a side's mean lane pressure. */
		lanePressure: z.int().min(0).max(1_000_000),
	}),
});

/** Points of a cause in each kind of contest, in fixed-point points. */
const byContest = z.strictObject({
	lane: edgePoints,
	jungle: edgePoints,
	fight: edgePoints,
	objective: edgePoints,
	siege: edgePoints,
});
type ByContest = z.infer<typeof byContest>;
const byDrake = z.strictObject(
	Object.fromEntries(DRAKES.map((drake) => [drake, byContest])) as Record<
		Drake,
		typeof byContest
	>,
);
const totalOf = (points: ByContest) =>
	points.lane + points.jungle + points.fight + points.objective + points.siege;

/**
 * What each drake type and its soul are worth, by contest (plan 35, #911, and
 * #912). Every type is worth the same in all and only where it weighs
 * changes; hextech's ultimate haste is part of that worth (`hasteWorth`, per
 * point of haste), so its points are lower by it. So is every soul.
 */
const drakes = z
	.strictObject({
		/** Per dragon of the type a side has. */
		dragon: byDrake,
		/** For the soul of the type. */
		soul: byDrake,
		/** Ultimate haste per hextech dragon (5 to 20 in the patch). */
		hextechHaste: z.int().min(0).max(20),
		/** Points one point of ultimate haste is worth, by contest (measured). */
		hasteWorth: byContest,
		/** Points a side loses in a dragon's contest per dragon it has (#912). */
		vengeance: edgePoints,
	})
	.superRefine((rules, ctx) => {
		const worth = (drake: Drake) =>
			totalOf(rules.dragon[drake]) +
			(drake === "hextech"
				? rules.hextechHaste * totalOf(rules.hasteWorth)
				: 0);
		for (const drake of DRAKES) {
			if (worth(drake) !== worth(DRAKES[0]))
				ctx.addIssue({
					code: "custom",
					path: ["dragon", drake],
					message: "Every drake type is worth the same in all",
				});
			if (totalOf(rules.soul[drake]) !== totalOf(rules.soul[DRAKES[0]]))
				ctx.addIssue({
					code: "custom",
					path: ["soul", drake],
					message: "Every soul is worth the same in all",
				});
		}
	});

/** How much each role counts in a contest, per 10,000 (issue #529). */
const presenceWeight = z.int().min(0).max(10_000);
const presenceTable = z
	.strictObject({
		top: presenceWeight,
		jungle: presenceWeight,
		mid: presenceWeight,
		bot: presenceWeight,
		support: presenceWeight,
	})
	.refine(
		(table) =>
			Object.values(table).reduce((sum, value) => sum + value, 0) === 10_000,
		"the weights of a contest add up to 10,000",
	);

/**
 * What a won fight lets its winner take before the rival is level (plan 08,
 * #530). Times are in seconds; chances are per 10,000.
 */
const conversion = z.strictObject({
	/**
	 * Unused since #1396: how long after the fight the winner starts comes
	 * from the pros (plan 45). Careers saved with it must still load (#968).
	 */
	delay: seconds.optional(),
	/** What each thing taken costs the winner in seconds. */
	cost: z.strictObject({
		tower: seconds,
		inhibitor: seconds,
		nexus: seconds,
		dragon: seconds,
		herald: seconds,
		baron: seconds,
		elder: seconds,
	}),
	/** Chance that a winner up 1 to 5 players more goes for what he can take. */
	commit: z.array(z.int().min(0).max(10_000)).length(5),
	/** The nexus falls to a window only against this many up or fewer. */
	closeWithUp: z.int().min(0).max(4),
	/** No window takes the nexus before this minute. */
	nexusFrom: z.int().min(1),
});

/** Everything the simulation reads besides the draft content (plan 07). */
export const matchContent = z
	.strictObject({
		players: z.array(
			z.strictObject({
				id,
				attributes: z.strictObject(
					Object.fromEntries(
						PLAYER_ATTRIBUTES.map((key) => [key, rating]),
					) as Record<PlayerAttribute, typeof rating>,
				),
				/** Calls the plays in game. */
				leader: z.boolean(),
				mastery: z.array(z.strictObject({ champion: id, value: rating })),
			}),
		),
		teams: z.array(
			z.strictObject({
				id,
				/** Proper name shown in the UI; it is not translated. */
				name: z.string().min(1).max(64),
				short: id.optional(),
				league: id.optional(),
				logo: snapshotLogo.optional(),
				/** Seeding order, with 1 as the best seed. */
				seed: z.int().positive(),
				/** Starting Elo offset. Older careers and fictional teams omit it. */
				rating: z.int().optional(),
				/** Decides the team's draft AI. */
				coach: z.strictObject({
					name: z.string().min(1).max(64),
					personality: z.enum(PERSONALITIES),
					/** In tenths: 0 to 50 (0.0 to 5.0), as `coachRating` of the AI. */
					rating: z.int().min(0).max(50),
				}),
				/** Between two players of the team. */
				chemistry: z.array(z.strictObject({ a: id, b: id, value: rating })),
				strategy: teamStrategy,
				/** How well the coach adapts between games. */
				adaptation: rating,
			}),
		),
		champions: z.array(
			z.strictObject({
				id,
				cc: stat,
				mobility: stat,
				frontline: stat,
				/** A basic attack of Riot's range 250 or less (#1548). */
				melee: z.boolean(),
				/** The usual spells of the champion in a role, over the role's (#374). */
				spells: rolePairs(false).optional(),
			}),
		),
		/**
		 * The staff of the teams (plan 29, #1437). Nothing reads it yet, so it
		 * changes no game; content without it has no staff.
		 */
		staff: z.array(staffMember).optional(),
		/** Cooldown of each summoner spell in seconds, from the game data (#374). */
		spellCooldowns: z.strictObject(
			Object.fromEntries(
				SPELLS.map((id) => [id, z.int().min(1).max(600)]),
			) as Record<Spell, z.ZodInt>,
		),
		rules: z.strictObject({
			objectives: z.strictObject({
				/** One group of three, up from `first` until `despawn`; no respawn. */
				grub: z.strictObject({ first: seconds, despawn: seconds }),
				dragon: timer,
				/** Up from `first` until `despawn`, once: it does not respawn (#904). */
				herald: z.strictObject({ first: seconds, despawn: seconds }),
				baron: timer,
				/** Up `respawn` after the soul and after each take; no time of its own (#905). */
				elder: z.strictObject({ respawn: seconds }),
			}),
			inhibitorRespawn: seconds,
			/** Nexus towers are back this long after they fall (#883). */
			nexusTowerRespawn: seconds,
			deathTimer,
			conversion,
			/**
			 * Weight of each role among the players up in each contest, so that
			 * a missing player costs what he is worth there (issue #529). In a
			 * lane only its laners count.
			 */
			presence: z.strictObject({
				lane: z.strictObject({
					top: presenceTable,
					mid: presenceTable,
					bot: presenceTable,
				}),
				jungle: presenceTable,
				fight: presenceTable,
				objective: presenceTable,
				siege: presenceTable,
			}),
			experience,
			items,
			/**
			 * What a level and an item more than the rival of the same role are
			 * worth in a contest, per 10,000 of one player of that role (#338).
			 */
			spikes: z.strictObject({ level: share, item: share }),
			/**
			 * What a resource ready is worth in a contest (plan 08, #339). Points
			 * are per 10,000 of one player up of the carrier's role in that contest.
			 */
			cooldowns: z.strictObject({
				ult: z.strictObject({
					/** Worth of each ultimate that counts. */
					points: share,
					/** Worth of one whose champion is `engage` or has `wombo`. */
					keyPoints: share,
					/** Cap of the difference between sides, of the contest's top player. */
					cap: share,
					/** Most ultimates per side in a fight or an objective. */
					team: z.int().min(0).max(5),
					/** Most per side in a lane, a gank or a siege. */
					local: z.int().min(0).max(5),
					/** Rise of the fight and pit chance, in %, per ultimate ready of difference. */
					window: z.int().min(0).max(100),
					/** Cap of that rise, in %. */
					windowCap: z.int().min(0).max(300),
				}),
				/**
				 * Worth of each summoner spell ready in the contests it helps
				 * (#374), as the ultimate's; Smite and Ghost add nothing yet.
				 */
				spells: z.strictObject({
					flash: share,
					teleport: share,
					ignite: share,
					exhaust: share,
					heal: share,
					barrier: share,
					cleanse: share,
					/** Worth, in %, of a spell against the traits it answers. */
					boost: z.int().min(100).max(300),
				}),
			}),
			/** The usual two spells of each role; a champion may bring his own (#374). */
			summoners: rolePairs(true),
			economy: z.strictObject({
				/** Per team and minute. */
				passive: position,
				kill: position,
				assist: position,
				/**
				 * What a kill pays more per level of the victim over `after`; its
				 * assists, half of it (#1301).
				 */
				killLevel: z.strictObject({ after: position, gold: position }),
				/**
				 * Outer with its plates, inner, inhibitor's and nexus tower, the
				 * last one each time it falls (#1301).
				 */
				tower: z.tuple([position, position, position, position]),
				inhibitor: position,
				/** What the first tower of the game pays over any other (#893). */
				firstTower: z.int().positive(),
				/** Each of the three grubs. */
				grub: pitGold,
				dragon: pitGold,
				herald: pitGold,
				baron: pitGold,
				elder: pitGold,
			}),
			/** Gold of a full build per player: above it gold helps little (G3). */
			fullBuildGold: z.int().min(1),
			/** Share of the gold above the full build that still counts, per 10,000. */
			goldOverflow: share,
			/** Points of a full relative gold lead (G2), by contest (#1926). */
			goldLeadPoints: byContest,
			/** Cap of the gold cause. */
			goldMaxPoints: byContest,
			/** Relative gold lead that converts an early game, per 10,000 (V2). */
			earlyConvertLead: share,
			/** Minute the conversion is settled and the fade starts. */
			earlyFadeFrom: z.int().min(1),
			/** Minute the fade is complete. */
			earlyFadeTo: z.int().min(1),
			/** What a complete fade takes per early champion, in fixed-point points. */
			earlyFadePoints: edgePoints,
			/** How often the plays of a map happen (#1347). */
			plays,
			/** What each drake type and soul weigh in each contest (#911, #912). */
			drakes,
			/** Edge of the blue side, in fixed-point points (30,000 = 3 points). */
			blueSide: points,
		}),
	})
	.superRefine((content, ctx) => {
		checkDuplicates(ctx, "champions", content.champions, (row) => row.id, "id");
		checkDuplicates(ctx, "players", content.players, (row) => row.id, "id");
		checkDuplicates(ctx, "teams", content.teams, (row) => row.id, "id");
		checkDuplicates(ctx, "teams", content.teams, (row) => row.seed, "seed");
		checkDuplicates(ctx, "staff", content.staff ?? [], (row) => row.id, "id");

		const teams = new Set<string>(content.teams.map((row) => row.id));
		content.staff?.forEach(({ team }, index) => {
			if (!teams.has(team))
				ctx.addIssue({
					code: "custom",
					path: ["staff", index, "team"],
					message: `Unknown team: ${team}`,
				});
		});

		const { earlyFadeFrom, earlyFadeTo } = content.rules;
		if (earlyFadeTo <= earlyFadeFrom)
			ctx.addIssue({
				code: "custom",
				path: ["rules", "earlyFadeTo"],
				message: "The early fade ends after it starts",
			});

		const champions = new Set(content.champions.map((row) => row.id));
		content.players.forEach(({ mastery }, index) => {
			mastery.forEach(({ champion }, slot) => {
				checkChampionReference(ctx, champions, champion, [
					"players",
					index,
					"mastery",
					slot,
					"champion",
				]);
			});
		});
	});

export type MatchContent = z.infer<typeof matchContent>;
export type MatchEvent = z.infer<z.ZodObject<typeof matchEventFact>>;

/**
 * Last minute, 14:00 to 15:00, in which the outer towers lose their plates in
 * the lanes: from 15:00 the pushes and the sieges take over (#2028).
 */
export const LAST_LANE_PLATES = 15;

/** Whether a side only took plates in its lane, before the sieges begin (#2028). */
export const isLanePlates = ({
	kind,
	minute,
}: Pick<MatchEvent, "kind" | "minute">) =>
	kind === "siege" && minute <= LAST_LANE_PLATES;

const lanes = z.strictObject({
	top: position,
	mid: position,
	bot: position,
});
const lanesBack = z.strictObject({
	top: position.nullable(),
	mid: position.nullable(),
	bot: position.nullable(),
});

/**
 * One side of the map at the end of a minute (plan 09, Q4); the last snapshot
 * is the map at the second the nexus falls (#1073).
 */
const mapSide = z.strictObject({
	gold: position,
	kills: position,
	/** Towers this side has lost in each lane (0 to 3). */
	towers: lanes,
	/** Nexus towers this side has down (0 to 2); they rebuild (#883). */
	nexusTowers: position,
	/** Second of the game each nexus tower that is down is back, soonest first. */
	nexusRespawns: z.array(position).max(2),
	/** Second of the game each lost inhibitor is back; null while it stands (#904). */
	inhibitors: lanesBack,
	/** Dragons this side has taken. */
	dragons: position,
	/** Their elements, in the order taken (#910); absent in older games. */
	drakes: z.array(z.enum(DRAKES)).optional(),
	/** The side has the soul: four dragons. */
	soul: z.boolean(),
	/** The element of its soul (#910); absent without one and in older games. */
	soulType: z.enum(DRAKES).optional(),
	/** Void grubs taken: each is a permanent stack against structures. */
	grubs: position,
	heralds: position,
	barons: position,
	elders: position,
	/** Minute each active buff wears off; null if it is not active. */
	buffs: z.strictObject({
		herald: position.nullable(),
		baron: position.nullable(),
		elder: position.nullable(),
	}),
});

/**
 * What a pit holds next, by the rules the simulation plays (#886): the
 * objective, the second of the game from which it can be contested (up once
 * that second has come) and the second it leaves the pit untaken, if it does.
 */
const pitTimer = <const T extends readonly [string, ...string[]]>(kinds: T) =>
	z.strictObject({
		objective: z.enum(kinds),
		at: position,
		until: position.nullable(),
	});

/** The next objective of each pit; games recorded before #886 have none. */
const pitTimers = z.strictObject({
	dragon: pitTimer(["dragon", "elder"]),
	baron: pitTimer(["grub", "herald", "baron"]),
});

export type PitTimers = z.infer<typeof pitTimers>;

/** The map after `minute`; minute 0 is the start. */
export const mapSnapshot = z.strictObject({
	minute: position,
	blue: mapSide,
	red: mapSide,
	pits: pitTimers.optional(),
	/** Blue then red, each in role order. CS comes from the gold farmed (#1174). */
	players: z.array(
		z.strictObject({
			player: id,
			kills: position,
			deaths: position,
			assists: position,
			gold: position,
			cs: position,
			/** Second of the game the player comes back; alive when it is not ahead. */
			respawnAt: position.optional(),
			/** Second of the game the ultimate is ready again, once learned (#339). */
			ultReadyAt: position.optional(),
			/** The two summoner spells and the second each is ready again (#374). */
			spells: z
				.tuple([
					z.strictObject({ id: spell, readyAt: position }),
					z.strictObject({ id: spell, readyAt: position }),
				])
				.optional(),
			/** The player's level and items, in the order bought (#338). */
			level: level.optional(),
			items: carried.optional(),
		}),
	),
});

export type MapSnapshot = z.infer<typeof mapSnapshot>;

/**
 * What `match.view` answers: the facts a game emitted, without positions, the
 * state of the map at each minute and the pair its chemistry cause names.
 */
export const matchView = z.strictObject({
	game: position,
	facts: z.array(
		z.discriminatedUnion("type", [
			z.strictObject({ type: z.literal("match.started"), ...matchStartedFact }),
			z.strictObject({ type: z.literal("match.event"), ...matchEventFact }),
			z.strictObject({ type: z.literal("match.ended"), ...matchEndedFact }),
		]),
	),
	snapshots: z.array(mapSnapshot),
	/**
	 * The pair behind the chemistry cause, and the side the cause favours: a good
	 * pair of that side, or a bad one of its rival (#1784). Absent when even.
	 */
	chemistry: z
		.strictObject({ favored: side, side, pair: z.tuple([id, id]) })
		.optional(),
});

export type MatchView = z.infer<typeof matchView>;

/** Rating points of difference in a lane from which it counts as a gap (plan 09, Q5). */
export const GAP_RATING = 15;

const lineGap = z.strictObject({
	role: z.enum(MATCH_ROLES),
	/** Blue rating minus red rating. */
	rating: z.int(),
	/** Blue gold minus red gold. */
	gold: z.int(),
	/** Side with the better rating; null if tied. */
	favored: side.nullable(),
	/** The rating difference passes the threshold. */
	gap: z.boolean(),
});

/** What `series.summary` answers (plan 09, Q5). */
export const seriesSummary = z.strictObject({
	mvp: z
		.strictObject({
			player: id,
			team: id,
			champions: z.array(id),
			/** Mean rating over the games played, in tenths. */
			rating: position,
			kills: position,
			deaths: position,
			assists: position,
			/** Mean participation per 10,000. */
			participation: share,
			games: position,
		})
		.nullable(),
	lanes: z.array(z.strictObject({ game: position, lines: z.array(lineGap) })),
});

export type SeriesSummary = z.infer<typeof seriesSummary>;
