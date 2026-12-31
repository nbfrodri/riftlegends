import {
	type CareerNews,
	type CareerNewsSeason,
	type NewsItem,
	newsSeasonView,
	newsView,
} from "@rift-legends/contracts";
import { DRAWING } from "../src/renderer/assets/photo-framing";
import type { careersCore } from "./careers-core";
import { withView } from "./with-view";

// News of a made-up career for the tests of its screen (#2044).

let position = 0;

/** An item of the clubs `Forge` and `Shoal`, with `change`. */
export function newsItem(change: object): NewsItem {
	position += 1;
	return {
		id: `ranking:${position}`,
		class: "ranking",
		template: "ranking",
		variant: 0,
		values: { club: "forge", rival: "shoal" },
		figure: null,
		fives: [],
		people: [],
		clubs: ["forge", "shoal"],
		importance: 1,
		closeness: "world",
		day: 40,
		link: { to: "ranking" },
		...change,
	} as NewsItem;
}

/** Whether someone without a photo is drawn in a suit and not in a jersey. */
export const isInSuit = (drawn: Element) =>
	drawn.querySelector("foreignObject")?.getAttribute("x") ===
	String(DRAWING.crest.staff.x);

interface Season {
	readonly year: number;
	/** The Monday of its week 0. */
	readonly monday: number;
	/** The items of each week that is over. */
	readonly weeks: readonly (readonly NewsItem[])[];
	/** When play returns after a week without news, if nothing was played. */
	readonly resumes?: CareerNews["resumes"];
}

type Apis = ReturnType<ReturnType<typeof careersCore>["apis"]>;

/** The core tells these seasons, the last one in play. */
export function withNews(
	apis: Pick<Apis, "core">,
	seasons: readonly Season[],
	notice: string | null = null,
) {
	const weeks = seasons.flatMap(({ year, weeks }) =>
		weeks.map((_, week) => ({ year, week })),
	);
	const last = weeks.at(-1);
	const seasonOf = (year?: number) =>
		seasons.find((season) => season.year === year) ?? seasons.at(-1);
	withView(apis, "career.news", (_, params): CareerNews | null => {
		const { at = last } = params as { at?: (typeof weeks)[number] };
		const season = seasonOf(at?.year);
		if (!at || !season) return null;
		return newsView.parse({
			...at,
			monday: season.monday + 7 * at.week,
			items: season.weeks[at.week],
			notice: at === last ? notice : null,
			resumes: (!season.weeks[at.week]?.length && season.resumes) || null,
			weeks,
		});
	});
	withView(apis, "career.newsSeason", (_, params): CareerNewsSeason | null => {
		const season = seasonOf((params as { year?: number }).year);
		return season
			? newsSeasonView.parse({
					year: season.year,
					weeks: season.weeks.map((items, week) => ({
						week,
						monday: season.monday + 7 * week,
						weight: items.reduce((sum, item) => sum + item.importance, 0),
					})),
				})
			: null;
	});
}
