import type {
	ContentSet,
	PlayerContract,
	StaffContract,
} from "@rift-legends/contracts";
import type { RunningSeason } from "../competition/handlers";
import { contractEndsOf } from "../content/contract-ends";
import { openingContracts } from "../market/opening-contracts";
import type { Career } from "./career";

// The contracts of a career (plan 30, H2 and H4; #1613): one list in its state
// with everyone of every club, the user's and the AI's. The buyout is fixed on
// signing, so they are saved and never worked out again.

/** What the contracts read of the season they are signed in. */
interface OpeningSeason extends Pick<RunningSeason, "year" | "content"> {
	readonly graph: Pick<RunningSeason["graph"], "teams">;
}

/** The contracts of a career, and whoever is in each club now. */
export interface ContractsHolder extends Pick<Career, "contracts"> {
	readonly season: {
		readonly season?: Pick<RunningSeason, "content"> | undefined;
	};
}

/**
 * What everyone in a club of `season` signs on the first day of a career. One
 * saved before the contracts signs when it is read, as of its season in play.
 */
export function signContracts(
	{ year, graph, content }: OpeningSeason,
	set: ContentSet,
): Career["contracts"] {
	const inSeason = ({ team }: { readonly team: string }) =>
		graph.teams.has(team);
	const attributes = new Map(
		content.match.players.map((player) => [player.id, player.attributes]),
	);
	const { players, staff } = openingContracts({
		season: year,
		players: content.content.players.filter(inSeason).map((player) => {
			const own = attributes.get(player.id);
			if (!own) throw new RangeError(`${player.id} has no attributes`);
			return { ...player, attributes: own };
		}),
		staff: (content.match.staff ?? []).filter(inSeason),
		teams: [...graph.teams.values()].map(({ id, competition }) => ({
			id,
			league: competition,
		})),
		ends: contractEndsOf(set),
	});
	return [...players, ...staff];
}

/** Who is in `team` now, with or without a contract. */
export function clubPeople(
	{ season }: Pick<ContractsHolder, "season">,
	team: string,
) {
	const copy = season.season?.content;
	const idsIn = (
		people: readonly { readonly id: string; readonly team: string | null }[],
	): ReadonlySet<string> =>
		new Set(
			people.filter((person) => person.team === team).map(({ id }) => id),
		);
	return {
		players: idsIn(copy?.roster?.players ?? copy?.content.players ?? []),
		staff: idsIn(copy?.roster?.staff ?? copy?.match.staff ?? []),
	};
}

/**
 * The contracts of whoever is in `team` now, finished ones too: `wagesOf`
 * leaves those out.
 */
export function clubContracts(
	holder: ContractsHolder,
	team: string,
): (PlayerContract | StaffContract)[] {
	const { players, staff } = clubPeople(holder, team);
	return holder.contracts.filter((contract) =>
		"player" in contract
			? players.has(contract.player)
			: staff.has(contract.staff),
	);
}
