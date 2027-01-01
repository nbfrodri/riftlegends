import type { PastTitle } from "../../packages/contracts/draft/real-past-titles.ts";
import { parseRiotPhotoUrl } from "../../packages/contracts/draft/real-photos.ts";
import { tournamentOf } from "../../packages/core/pipeline.ts";
import { presentClub } from "./club-names.ts";
import { type ApiTeam, httpsOf } from "./logos.ts";
import { groupBy } from "./normalization.ts";
import { handleKey } from "./official-starters.ts";
import { compare } from "./queries.ts";

// The photos of who won or lost a real final (plan 27, R7): lolesports.com
// keeps many in teams that are no longer in a league. Its handles say little,
// as several people may use the same one, so the team has to confirm it.

const placeholder =
	/^(?:\d+_)?(?:default-headshot|download|silhouette(?:_transparent)?|placeholder_?|eSports_male_NoPlayer)\./i;

export function photoUrl(image: string | null) {
	const url = image && parseRiotPhotoUrl(httpsOf(image));
	if (url && !placeholder.test(url.pathname.split("/").at(-1) ?? ""))
		return url;
}

/** Its showmatch teams with the best of a league: «LPL Legends». */
const legendsOf = (team: string) =>
	/^(.+) (?:Legends|All-Stars)$/.exec(team)?.[1];

/** An id with a mark after `~` has a nick that others have too. */
const sharesNick = (id: string) => id.includes("~");

interface Finalist {
	id: string;
	handle: string;
	/** Of his finals: the clubs, by their present names, and the leagues. */
	club: string;
	league: string;
}

const finalistsOf = (titles: readonly PastTitle[]): Finalist[] =>
	titles.flatMap((title) =>
		[title.champion, title.runnerUp].flatMap((finalist) =>
			(finalist?.squad ?? []).map(([id, nick]) => ({
				...{ id, handle: handleKey(nick) },
				club: presentClub(finalist?.name ?? "").toLowerCase(),
				league: tournamentOf(title),
			})),
		),
	);

/** The only one of `named` that `team` can be talking about. */
function confirmedBy(team: string, named: readonly Finalist[]) {
	const club = presentClub(team).toLowerCase();
	const league = legendsOf(team);
	const ids = new Set(
		named
			.filter(
				(row) =>
					row.club === club || (row.league === league && !sharesNick(row.id)),
			)
			.map(({ id }) => id),
	);
	return ids.size === 1 ? [...ids][0] : undefined;
}

/** One photo of each finalist whom a team confirms, by id. */
export function championPhotos(
	titles: readonly PastTitle[],
	teams: readonly ApiTeam[],
) {
	const byHandle = groupBy(finalistsOf(titles), ({ handle }) => handle);
	const photos = new Map<string, URL>();
	for (const team of teams)
		for (const player of team.players) {
			const named = byHandle.get(handleKey(player));
			const id = named && confirmedBy(team.name, named);
			const url = photoUrl(player.image);
			if (id && url && !photos.has(id)) photos.set(id, url);
		}
	return [...photos]
		.map(([player, url]) => ({ player, url }))
		.sort((a, b) => compare(a.player, b.player));
}
