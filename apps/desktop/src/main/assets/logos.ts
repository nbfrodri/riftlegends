import { parseRiotLogoUrl } from "@rift-legends/contracts";
import { createRiotImageCache, imageSlugs } from "./riot-images";

export {
	type RiotImageSource as TeamLogoSource,
	sniffImage,
} from "./riot-images";

export const {
	file: logoFile,
	readImage: readLogo,
	readPaths: readTeamLogos,
	readEntries: readTeamEntries,
	sync: syncTeamLogos,
} = createRiotImageCache("teams", parseRiotLogoUrl);

export const teamLogoSlugs = (ids: readonly string[]) =>
	imageSlugs(ids, "team");

export const {
	readImage: readLeagueLogo,
	readEntries: readLeagueEntries,
	sync: syncLeagueLogos,
} = createRiotImageCache("leagues", (value) =>
	parseRiotLogoUrl(value, "league"),
);
