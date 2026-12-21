import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { maxPlayerPhotoBytes } from "@rift-legends/contracts/real-logos";
import {
	parseStaffPhotoUrl,
	staffPhotoBase,
	staffPhotoSchema,
	staffPhotosSchema,
} from "@rift-legends/contracts/real-photos";
import {
	type CargoRow,
	Client,
	type ClientOptions,
	OfflineCacheMiss,
} from "./client.ts";
import { writeLogoMetadata } from "./logos.ts";
import { groupBy } from "./normalization.ts";
import { compare, inList } from "./queries.ts";
import { leagues, snapshotFile } from "./scope.ts";
import { hashLink } from "./staff-acquire.ts";

// MediaWiki shards originals by the MD5 of the UTF-8 title with underscores.
function original(file: string) {
	const name = file.trim().replaceAll(" ", "_");
	if (/[()\p{Surrogate}]/u.test(name)) return;
	const digest = createHash("md5").update(name).digest("hex");
	return parseStaffPhotoUrl(
		`${staffPhotoBase}${digest[0]}/${digest.slice(0, 2)}/${encodeURIComponent(name)}`,
	);
}

// Approximate ordering only. Never publish an inferred date.
const phases = [
	[/worlds|world championship/i, "10"],
	[/summer|split[ _-]?3/i, "08"],
	[/msi|mid.season/i, "06"],
	[/split[ _-]?2/i, "05"],
	[/spring/i, "03"],
	[/winter|cup|split[ _-]?1/i, "01"],
] as const;

// SortDate is often blank. Only the image's tournament (not the current
// coaching tournament) and filename give clues to the season in that case.
function imageDate(row: CargoRow) {
	const date = row.SortDate?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
	if (date) return date;
	const label = [row.Tournament, row.FileName].join(" ");
	const year = label.match(/20\d\d/)?.[0] ?? "0000";
	const month = phases.find(([pattern]) => pattern.test(label))?.[1] ?? "00";
	return `${year}-${month}-00`;
}

// Client applies this projection on both fresh and cached pages.
function cacheImage(row: CargoRow): CargoRow {
	const { Link } = hashLink(row);
	const url = row.url
		? parseStaffPhotoUrl(row.url)
		: original(row.FileName ?? "");
	if (!Link || !url) return {};
	return { Link, url: url.href, SortDate: imageDate(row) };
}

async function profiles(client: Client, pages: string[]) {
	const fields = "TP.Link,PI.FileName,PI.Tournament,PI.SortDate";
	const rows = await client.cargo(
		"TournamentPlayers=TP,PlayerImages=PI",
		"TP.Link=Link,PI.FileName=FileName,PI.Tournament=Tournament,PI.SortDate=SortDate",
		`${inList("TP.OverviewPage", pages)} AND TP.Role LIKE '%Coach%' AND PI.IsProfileImage='1'`,
		fields,
		{ join_on: "TP.Link=PI.Link", group_by: fields, cacheRow: cacheImage },
	);
	const candidates = rows.flatMap(({ Link, url, SortDate }) =>
		Link && url && SortDate ? [{ id: Link, url, date: SortDate }] : [],
	);
	const owners = groupBy(candidates, (c) => c.url);
	const unique = new Set(
		[...owners]
			.filter(([, list]) => new Set(list.map((c) => c.id)).size === 1)
			.map(([url]) => url),
	);
	return groupBy(
		candidates
			.filter((c) => unique.has(c.url))
			.sort((a, b) => compare(b.date, a.date) || compare(a.url, b.url)),
		(c) => c.id,
	);
}

async function newestPhoto(client: Client, staff: string, urls: Set<string>) {
	for (const url of urls) {
		try {
			const digest = await client.imageDigest(url, maxPlayerPhotoBytes);
			return staffPhotoSchema.parse({ staff, url, ...digest });
		} catch (error) {
			if (error instanceof OfflineCacheMiss) throw error;
			// An unavailable or invalid image does not rule out an earlier profile.
		}
	}
}

export async function writeStaffPhotos(
	options: ClientOptions & { outputDir: string },
) {
	const { outputDir } = options;
	const read = async (file: string) =>
		JSON.parse(await readFile(join(outputDir, file), "utf8"));
	const staff: { id: string }[] = await read("staff.json");
	const pages: string[] = [];
	for (const league of leagues) {
		const { tournaments } = await read(snapshotFile(league.id));
		for (const { id } of tournaments) pages.push(id);
	}
	const client = new Client(options);
	const byId = await profiles(client, pages.sort(compare));
	const retrievedAt = [...client.queries.values()].sort(compare).at(-1);
	const photos = [];
	for (const [id, members] of [...groupBy(staff, (m) => m.id)].sort(
		([a], [b]) => compare(a, b),
	)) {
		const rows = byId.get(id);
		if (!rows || members.length !== 1) continue;
		const photo = await newestPhoto(
			client,
			id,
			new Set(rows.map((row) => row.url)),
		);
		if (photo) photos.push(photo);
	}
	const file = staffPhotosSchema.parse({
		provenance: {
			source: "Leaguepedia",
			endpoint: "https://lol.fandom.com/api.php",
			retrievedAt,
			note: "Leaguepedia PlayerImages profile photos belong to their owners. The app downloads them at runtime.",
		},
		photos,
	});
	await writeLogoMetadata(
		outputDir,
		"staff-photos.json",
		file,
		"photos",
		staffPhotosSchema,
	);
	return { photos: photos.length, staff: staff.length };
}
