import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	type RealPhotos,
	realPhotoSchema,
	realPhotosSchema,
} from "@rift-legends/contracts/real-photos";
import { championPhotos, photoUrl } from "./champion-photos.ts";
import {
	Client,
	type ClientOptions,
	OfflineCacheMiss,
	StaleCache,
} from "./client.ts";
import { Permanent } from "./client-image.ts";
import {
	type ApiTeam,
	matchTeam,
	parseApiTeams,
	type SnapshotTeam,
	teamsUrl,
} from "./logos.ts";
import { groupBy } from "./normalization.ts";
import { handleKey } from "./official-starters.ts";
import { correctedHeads } from "./photo-heads.ts";
import { compare } from "./queries.ts";

interface SnapshotPlayer {
	id: string;
	team: string;
	handle: string;
	placeholder?: boolean;
}

/** `photos.json`, one photo in each line. */
function photosText({ provenance, photos }: RealPhotos): string {
	const rows = photos.map((photo) => `\t\t${JSON.stringify(photo)}`);
	const list = rows.length ? `[\n${rows.join(",\n")}\n\t]` : "[]";
	return `{\n\t"provenance": ${JSON.stringify(provenance)},\n\t"photos": ${list}\n}\n`;
}

/** The rows of the last `photos.json`, by player; none the first time. */
async function lastPhotos(file: string) {
	const text = await readFile(file, "utf8").catch(() => "null");
	const photos = realPhotosSchema.safeParse(JSON.parse(text)).data?.photos;
	return new Map(photos?.map((photo) => [photo.player, photo]));
}

/** The same bytes for two people are a drawing in place of their photos. */
const isShared = (photos: RealPhotos["photos"], sha256: string) =>
	photos.filter((photo) => photo.sha256 === sha256).length > 1;

const withoutPhoto = (candidate: unknown) =>
	candidate ? "no usable photo URL" : "no handle in the team";

function ambiguous(
	candidates: readonly unknown[],
	snapshotMatches: SnapshotPlayer[] | undefined,
) {
	return candidates.length > 1 || (snapshotMatches?.length ?? 0) > 1;
}

/** Metadata from the same getTeams cache as logos, with no stored image bytes. */
export async function writePhotos(
	options: ClientOptions & { outputDir: string },
) {
	const { outputDir } = options;
	const read = async (file: string) =>
		JSON.parse(await readFile(join(outputDir, file), "utf8"));
	const teams: SnapshotTeam[] = await read("teams.json");
	const players: SnapshotPlayer[] = await read("players.json");
	const client = new Client(options);
	const apiTeams = await client.get(teamsUrl, parseApiTeams);
	const retrievedAt = client.queries.get(teamsUrl);
	const eligible = players.filter((p) => !p.placeholder);
	const playersByTeam = groupBy(eligible, (p) => p.team);
	const photos: RealPhotos["photos"] = [];
	const target = join(outputDir, "photos.json");
	const last = await lastPhotos(target);
	const unmatched: { player: string; reason: string }[] = [];
	const kept: typeof unmatched = [];
	const matches = new Map(
		teams.map((team) => [team.id, matchTeam(team, apiTeams)]),
	);
	const leagueName = (team: ApiTeam) => team.homeLeague?.name.toLowerCase();
	const leagueCandidate = (match: ApiTeam, handle: string) => {
		const league = leagueName(match);
		if (!league) return undefined;
		const found = apiTeams
			.filter((team) => leagueName(team) === league)
			.flatMap((team) => team.players)
			.filter((candidate) => handleKey(candidate) === handle);
		const mine = eligible.filter((p) => {
			const other = matches.get(p.team);
			return (
				other &&
				typeof other !== "string" &&
				leagueName(other) === league &&
				handleKey(p) === handle
			);
		});
		return found.length === 1 && mine.length === 1 ? found[0] : undefined;
	};
	/** What fails says nothing of the photo, if there was one: it stays. */
	function keepLast(player: string, reason: string) {
		const before = last.get(player);
		if (before) photos.push(before);
		(before ? kept : unmatched).push({ player, reason });
	}

	function recordFailure(id: string, error: unknown) {
		if (error instanceof OfflineCacheMiss || error instanceof StaleCache)
			throw error;
		const reason = error instanceof Error ? error.message : String(error);
		if (error instanceof Permanent) unmatched.push({ player: id, reason });
		else keepLast(id, reason);
	}

	async function downloadPhoto(id: string, url: URL) {
		try {
			const {
				measured: _,
				head: found,
				...digest
			} = await client.photoDigest(url.href);
			const head = correctedHeads.get(digest.sha256) ?? found;
			photos.push(
				realPhotoSchema.parse({ player: id, url: url.href, ...digest, head }),
			);
		} catch (error) {
			recordFailure(id, error);
		}
	}

	for (const player of eligible.sort((a, b) => compare(a.id, b.id))) {
		const { id, team } = player;
		const match = matches.get(team);
		if (!match || typeof match === "string") {
			keepLast(id, match ?? "no snapshot team");
			continue;
		}
		const handle = handleKey(player);
		const candidates = match.players.filter(
			(candidate) => handleKey(candidate) === handle,
		);
		const snapshotMatches = playersByTeam
			.get(team)
			?.filter((p) => handleKey(p) === handle);
		if (ambiguous(candidates, snapshotMatches)) {
			unmatched.push({ player: id, reason: "ambiguous handle" });
			continue;
		}
		// A moved player: only when the handle is unique in the whole league, both
		// in the API and in the snapshot. Never a guess between several.
		const candidate = candidates[0] ?? leagueCandidate(match, handle);
		const url = candidate && photoUrl(candidate.image);
		if (!url) {
			unmatched.push({
				player: id,
				reason: withoutPhoto(candidate),
			});
			continue;
		}
		await downloadPhoto(id, url);
	}
	const { titles } = await read("past-titles.json");
	const ofPlayers = new Set(photos.map(({ player }) => player));
	const ofFinals = championPhotos(titles, apiTeams).filter(
		({ player }) => !ofPlayers.has(player),
	);
	for (const { player, url } of ofFinals) await downloadPhoto(player, url);
	const rows = photos
		.filter(
			({ player, sha256 }) =>
				ofPlayers.has(player) || !isShared(photos, sha256),
		)
		.sort((a, b) => compare(a.player, b.player));
	const file = realPhotosSchema.parse({
		provenance: {
			source: "lolesports.com",
			endpoint: teamsUrl,
			retrievedAt,
			note: "Player photo URLs from the public lolesports.com web API (getTeams). The app downloads official images at runtime. Image bytes are never committed.",
		},
		photos: rows,
	});
	const has = (id: string) => rows.some(({ player }) => player === id);
	const body = photosText(file);
	const temp = `${target}.${randomUUID()}.tmp`;
	try {
		await writeFile(temp, body);
		await rename(temp, target);
	} finally {
		await rm(temp, { force: true });
	}
	return {
		photos: rows.length,
		/** Of them, those who only come from a past final. */
		past: rows.length - ofPlayers.size,
		unmatched: unmatched.filter(({ player }) => !has(player)),
		/** Their club or their download failed: they keep the row they had. */
		kept,
		/** The app shows these whole and small until someone corrects them. */
		unmeasured: rows.filter(({ head }) => !head).map(({ player }) => player),
		players: players.length,
	};
}
