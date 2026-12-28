import type {
	AiContent,
	MatchContent,
	Role,
	SoloqParams,
} from "@rift-legends/contracts";
import { ageOn } from "@rift-legends/contracts/age";
import { ROLES } from "@rift-legends/contracts/roles";
import { drawRegenNick, nickKey } from "../identity/nick";
import { ceilDiv, max, min, roundHalfEven } from "../math/int";
import { int, pick } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { soloqRegion } from "../soloq/region";
import {
	type Champion,
	type ChampionStyle,
	drawAttributes,
	drawLevels,
	drawPool,
} from "./regen-birth";
import { drawNature, drawSecondRole } from "./regen-traits";

// Plan 16, §5 (G1–G8 and N1–N6; #1690) and plan 50, G1 and G2 (#1708): the
// youngsters who reach the solo queue of a region each year. Pure: a batch
// depends on the seed, the season and its own region, never on another one.

type ContentPlayer = AiContent["players"][number];
type MatchPlayer = MatchContent["players"][number];

/** A player of the region's league, whom the regens take after. */
export type RegionPlayer = Pick<
	ContentPlayer,
	"role" | "sub" | "level" | "nationality" | "personality"
> &
	Pick<MatchPlayer, "attributes">;

export interface RegenRegion {
	readonly region: SoloqParams["region"];
	/** The squads of its league at the start of the career: its size and its level. */
	readonly players: readonly RegionPlayer[];
	/** Who plays there now, with a club or as a free agent, by main position. */
	readonly active: Readonly<Record<Role, number>>;
	readonly champions: readonly Champion[];
	readonly style: ChampionStyle;
}

export interface Regen {
	readonly player: Omit<ContentPlayer, "team"> & { readonly team: null };
	readonly match: MatchPlayer;
	/** The level he can reach. Hidden: a view may only give a range (D9). */
	readonly potential: number;
}

interface BatchKey {
	readonly careerSeed: number;
	/** The season they can first play in. */
	readonly season: number;
	readonly region: SoloqParams["region"];
}

/** Active players a region wants, for each 100 places in its squads. */
const TARGET_PERCENT = 125;
const SMALLEST_BATCH = 6;

/** How many are born where the squads hold `places` and `active` play (G1). */
export const batchSize = (places: number, active: number) =>
	max(SMALLEST_BATCH, ceilDiv(places * TARGET_PERCENT, 100) - active);

/** Each draw of the batch has its own stream; the number 0 is the positions'. */
const POSITIONS = 0;
const streamOf = (
	scope: number,
	{ careerSeed, season, region }: BatchKey,
	n: number,
) => createRng(deriveSeed(careerSeed, scope, season, n, ...idWords(region)));

/** The position of each of `count` regens: the emptiest one each time (G2). */
export function regenRoles(
	key: BatchKey,
	active: Readonly<Record<Role, number>>,
	count: number,
): Role[] {
	const rng = streamOf(SCOPES.regen, key, POSITIONS);
	const players = { ...active };
	return Array.from({ length: count }, () => {
		const fewest = ROLES.map((role) => players[role]).reduce((a, b) =>
			min(a, b),
		);
		const role = pick(
			rng,
			ROLES.filter((candidate) => players[candidate] === fewest),
		);
		players[role]++;
		return role;
	});
}

/** Youngest age in a league that does not say another (plan 16, G4). */
const LEAGUE_MINIMUM_AGE = 17;

/** Whether he can play a league on `today` (`YYYY-MM-DD`). */
export function meetsLeagueAge(
	birthDate: string | undefined,
	today: string,
	minimum = LEAGUE_MINIMUM_AGE,
) {
	const age = ageOn(birthDate, today);
	return age === undefined || age >= minimum;
}

const AGE = { min: 16, max: 18 } as const;
const two = (value: number) => String(value).padStart(2, "0");

/** From the 2nd to the 28th, so the age on January 1st needs no calendar. */
function drawBirthDate(rng: ReturnType<typeof createRng>, season: number) {
	const year = season - 1 - int(rng, AGE.min, AGE.max);
	return `${year}-${two(int(rng, 1, 12))}-${two(int(rng, 2, 28))}`;
}

function medianLevel(starters: readonly RegionPlayer[]) {
	const levels = starters.map(({ level }) => level).sort((a, b) => a - b);
	const half = levels.length >> 1;
	const upper = levels[half] ?? 0;
	const lower = levels.length % 2 ? upper : (levels[half - 1] ?? upper);
	return roundHalfEven(lower + upper, 2);
}

/** What the regens of a region take from it, read once for the whole batch. */
function readRegion({ region, players }: RegenRegion) {
	const starters = players.filter(({ sub }) => !sub);
	const byRole = new Map(
		ROLES.map((role) => [role, starters.filter((row) => row.role === role)]),
	);
	return {
		median: medianLevel(starters),
		startersIn: (role: Role) => {
			const inRole = byRole.get(role);
			if (!inRole?.length) throw new RangeError(`${region} has no ${role}`);
			return inRole;
		},
		// The imports of its league come through the market (D6).
		nationalities: players.flatMap(({ nationality }) =>
			nationality && soloqRegion(undefined, nationality) === region
				? [nationality]
				: [],
		),
		personalities: players.map(({ personality }) => personality),
	};
}

/**
 * The regens of a region for `season`. `taken` has the `nickKey` of every nick
 * they cannot have: the real ones, legends included, and the career's (N2).
 */
export function regenBatch({
	careerSeed,
	season,
	taken,
	...input
}: RegenRegion & BatchKey & { readonly taken: ReadonlySet<string> }): Regen[] {
	const { region, players, active, champions, style } = input;
	const key = { careerSeed, season, region };
	const home = readRegion(input);
	const nicks = new Set(taken);
	const playing = ROLES.reduce((sum, role) => sum + active[role], 0);

	const born = (role: Role, index: number): Regen => {
		const n = index + 1;
		const id = `regen-${season}-${region}-${n}`;
		const rng = streamOf(SCOPES.regen, key, n);
		const { level, potential } = drawLevels(rng, home.median);
		const { attributes, noise } = drawAttributes(
			rng,
			role,
			level,
			home.startersIn(role),
		);
		const pool = drawPool(rng, role, champions, style);
		const mains = pool.mains.map(({ champion }) => champion);
		const nature = drawNature(rng, role, noise, mains);
		const personality = pick(rng, home.personalities);
		const birthDate = drawBirthDate(rng, season);
		const nationality = home.nationalities.length
			? pick(rng, home.nationalities)
			: undefined;
		const second = drawSecondRole(streamOf(SCOPES.regenRoles, key, n), role);
		// The last draw: a nick already taken changes nothing else of him.
		const handle = drawRegenNick(rng, region, nicks);
		nicks.add(nickKey(handle));
		return {
			player: {
				id,
				team: null,
				role,
				...(second && { roles: [second] }),
				handle,
				...(nationality && { nationality }),
				birthDate,
				personality,
				nature,
				level,
				mains: mains.map((champion) => champion.id),
				secondary: pool.secondary.map(({ champion }) => champion.id),
				weak: [],
			},
			match: {
				id,
				attributes: { ...attributes },
				leader: false,
				mastery: [...pool.mains, ...pool.secondary].map(
					({ champion, value }) => ({ champion: champion.id, value }),
				),
			},
			potential,
		};
	};

	const count = batchSize(players.length, playing);
	return regenRoles(key, active, count).map(born);
}
