import {
	parseRiotLogoUrl,
	type RealLogo,
} from "@rift-legends/contracts/real-logos";
import { Client } from "./client.ts";
import {
	httpsOf,
	type LogosOptions,
	logosFile,
	parseApiTeams,
	readPreviousLogos,
	teamsUrl,
	writeLogoRows,
} from "./logos.ts";
import { laterBrands, pastImages } from "./past-clubs.ts";
import { compare } from "./queries.ts";

const pastLogosFile = "past-logos.json";

/** The usable URL of each image file the source lists. */
async function listedImages(client: Client) {
	const teams = await client.get(teamsUrl, parseApiTeams);
	return new Map(
		teams.flatMap(({ image }) => {
			const url = image && parseRiotLogoUrl(httpsOf(image))?.href;
			return url ? [[url.slice(url.lastIndexOf("/") + 1), url] as const] : [];
		}),
	);
}

/**
 * Writes `past-logos.json` (#2109): the logos of `logos.json`'s shape by the
 * club's name of its time. Presentation only: it is not in `content_version`.
 */
export async function writePastLogos(options: LogosOptions) {
	const client = new Client(options);
	const images = await listedImages(client);
	const present = await readPreviousLogos(options.outputDir, logosFile);
	if (!present.length) throw new Error(`${logosFile} has no logos`);
	const previous = await readPreviousLogos(options.outputDir, pastLogosFile);
	const logos: RealLogo[] = [];
	const unmatched: { team: string; reason: string }[] = [];
	const keep = (team: string, reason: string) => {
		const kept = previous.find((logo) => logo.team === team);
		if (kept) logos.push(kept);
		unmatched.push({
			team,
			reason: kept ? `${reason} (kept the previous logo)` : reason,
		});
	};
	for (const [team, later] of Object.entries(laterBrands)) {
		const logo = present.find((row) => row.team === later);
		if (logo) logos.push({ ...logo, team });
		else keep(team, `${later} has no logo`);
	}
	for (const [team, file] of Object.entries(pastImages)) {
		const url = images.get(file);
		if (!url) {
			keep(team, "the reviewed image is no longer listed");
			continue;
		}
		try {
			logos.push({ team, url, ...(await client.imageDigest(url)) } as RealLogo);
		} catch (error) {
			keep(team, error instanceof Error ? error.message : String(error));
		}
	}
	logos.sort((a, b) => compare(a.team, b.team));
	await writeLogoRows(
		options.outputDir,
		pastLogosFile,
		logos,
		client.queries.get(teamsUrl) as string,
	);
	return { logos: logos.length, unmatched };
}
