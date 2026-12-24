import { ROLES, type Role } from "@rift-legends/contracts";
import {
	type Champion,
	indexContent,
	selectedChampions,
} from "../content/content-index";
import { DRAFT_ORDER } from "../draft-rules/order";
import {
	type CrossingSide,
	compIdentity,
	crossingSide,
} from "../match/composition/crossings";
import type { IdentityChampion } from "../match/composition/identities";
import { type Fixed, mul } from "../math/fixed";
import { max, min, roundHalfEven } from "../math/int";
import type { Scored } from "./choose";
import type { AiContext } from "./context";
import { lanesOf } from "./positions";
import { recentValues } from "./recent";

/**
 * What a point of the crossing is worth in tier points: what it nets in the
 * match, 0.18 ± 0.11 pp of games with all that is given up for it, against
 * the 0.41 ± 0.06 pp of a point of the AI (plan 08, #352). The 1.6 of the
 * crossing alone made the better coach win 0.32 ± 0.07 pp less. It is not in
 * the profiles: the pro drafts cannot tell it.
 */
const CROSSING_POINT = 4_000 as Fixed;

/**
 * How many of the best options, ties by id, read the crossing: the detector is
 * too dear for every free champion. No coach ranks more than 8.
 */
export const CROSSING_SHORTLIST = 12;

/** A lane without a pick: no traits, and a kit nobody knows, so never blind. */
const NO_PICK: IdentityChampion = { id: "", archetypes: [], power: "mid" };

type Index = ReturnType<typeof indexContent>;

/** What the match reads of a team that may still lack picks. */
type SideOf = (picks: readonly Champion[]) => CrossingSide;

const readers = new WeakMap<Index, SideOf>();

/** Reads the teams of a content, and keeps the recent ones: the rival picks among what the bans weighed. */
function sidesIn(index: Index): SideOf {
	const known = readers.get(index);
	if (known) return known;
	// The lane is known, so the detector needs no positions.
	const champions = new Map(
		[...index.champions.values()].map(
			(champion): [string, IdentityChampion] => [
				champion.id,
				{ ...champion, positions: undefined },
			],
		),
	);
	const recent = recentValues<CrossingSide>(256);
	const sideOf: SideOf = (picks) => {
		const team = [...picks].sort((a, b) => (a.id < b.id ? -1 : 1));
		return recent(team.map((pick) => pick.id).join(), () => {
			const lanes = lanesOf(team);
			const inRole = (role: Role) =>
				champions.get(lanes.get(role)?.id ?? "") ?? NO_PICK;
			return crossingSide({
				top: inRole("top"),
				jungle: inRole("jungle"),
				mid: inRole("mid"),
				bot: inRole("bot"),
				support: inRole("support"),
			});
		});
	};
	readers.set(index, sideOf);
	return sideOf;
}

/**
 * The crossing `own` wins or loses against `rival`, in points of the match.
 * Fights and sieges after the lanes count each row of the table once, except
 * the ones that barely move a game: pick over a blind team, and tempo and
 * scaling (plan 41, §4.1).
 */
const crossing = (own: CrossingSide, rival: CrossingSide) =>
	compIdentity(own, rival, "fight", "mid").points +
	compIdentity(own, rival, "siege", "mid").points;

/**
 * Adds to each candidate what it does to the crossing of both compositions
 * (plan 08, C9): a pick, how much it improves or worsens the team's; a ban,
 * what the rival would gain with it. It counts by the picks the team with
 * fewer has shown, out of five, so nothing counts before both have some.
 */
export function withCrossings(
	ctx: AiContext,
	candidates: readonly Scored[],
): readonly Scored[] {
	const index = indexContent(ctx.content);
	const { champions } = index;
	const own = selectedChampions(ctx.picks[ctx.team] ?? [], champions);
	const rival = selectedChampions(ctx.picks[ctx.rival] ?? [], champions);
	const denies = DRAFT_ORDER[ctx.step]?.action === "ban";
	const [picking, facing] = denies ? [rival, own] : [own, rival];
	const shown = min(picking.length + 1, facing.length);
	if (shown === 0) return candidates;
	const sideOf = sidesIn(index);
	const against = sideOf(facing);
	// No row without an identity on each side.
	if (against.primary === null) return candidates;
	const before = crossing(sideOf(picking), against);
	return candidates.map((candidate) => {
		const champion = champions.get(candidate.champion);
		if (!champion) return candidate;
		const change = crossing(sideOf([...picking, champion]), against) - before;
		const counted = roundHalfEven(
			(denies ? max(0, change) : change) * shown,
			ROLES.length,
		);
		const points = mul(counted as Fixed, CROSSING_POINT);
		if (points === 0) return candidate;
		return {
			...candidate,
			components: [...candidate.components, { key: "crossing", points }],
		};
	});
}
