import type { SeriesOptions } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { SeriesScreen } from "../src/renderer/competition/series-screen";
import { renderInLocale } from "./render-in-locale";

// #1499: a series reopened from the calendar shows the teams in the order of
// the series' end: the user's team on the left, else the series' own order.

const roles = ["top", "jungle", "mid", "bot", "support"] as const;
const options = {
	champions: [],
	teams: ["forge", "shoal"].map((id) => ({
		id,
		name: id === "forge" ? "Forge" : "Shoal",
		players: roles.map((role) => ({ id: `${id[0]}-${role}`, handle: id })),
	})),
} as unknown as SeriesOptions;

/** Map `n` as `match.view` gives it: Forge blue in odd maps, the winner given. */
const matchView = (n: number, winner: string) => {
	const blue = n % 2 ? "forge" : "shoal";
	const red = blue === "forge" ? "shoal" : "forge";
	const players = [blue, red].flatMap((team) =>
		roles.map((role) => ({
			player: `${team[0]}-${role}`,
			team,
			champion: "ahri",
			kills: 0,
			deaths: 0,
			assists: 0,
			gold: 0,
			damage: 0,
			participation: 0,
			vision: 0,
			rating: 50,
		})),
	);
	return {
		game: n,
		snapshots: [],
		facts: [
			{ type: "match.started", blue, red },
			{
				type: "match.event",
				minute: 20,
				second: 0,
				kind: "baron",
				side: winner === blue ? "blue" : "red",
				kills: [],
				causes: [{ key: "vision", points: 10 }],
			},
			{
				type: "match.ended",
				winner,
				duration: 1800,
				players,
				multikills: [],
				decisive: [{ event: 0 }],
			},
		],
	};
};

const winners = ["forge", "shoal", "forge"];
const slot = {
	id: "s1",
	competition: "lck",
	stage: "rounds-1-2",
	day: 40,
	teams: ["forge", "shoal"],
	bestOf: 3,
	status: "played",
	winner: "forge",
	score: [2, 1],
	round: { kind: "matchday", n: 1 },
	order: { index: 1, count: 1 },
};

const season = vi.hoisted(() => ({ mine: undefined as string | undefined }));

vi.mock("../src/renderer/core", async (original) => ({
	...(await original<typeof import("../src/renderer/core")>()),
	useCoreQuery: (query: { kind: string }) => ({
		error: null,
		data:
			query.kind === "season.seriesSummary"
				? {
						mvp: null,
						lanes: winners.map((_, i) => ({ game: i + 1, lines: [] })),
					}
				: [slot],
	}),
	useCoreQueries: (queries: { params: { game: number } }[]) =>
		queries.map(({ params }) => ({
			error: null,
			data: matchView(params.game, winners[params.game - 1] as string),
		})),
}));
vi.mock("../src/renderer/competition/active-season", async (original) => ({
	...(await original<
		typeof import("../src/renderer/competition/active-season")
	>()),
	useActiveSeason: () => ({
		data: { sessionId: 1, position: { current: 0 } },
		error: null,
		routes: { home: "/carrera/competicion" },
		mine: season.mine,
	}),
}));
vi.mock("../src/renderer/competition/season", async (original) => ({
	...(await original<typeof import("../src/renderer/competition/season")>()),
	useSeasonOverview: () => ({ data: undefined }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
	...(await original<typeof import("@tanstack/react-router")>()),
	useRouter: () => ({ history: { back: vi.fn() } }),
	useNavigate: () => vi.fn(),
	useCanGoBack: () => false,
}));
vi.mock("../src/renderer/draft/session", async (original) => ({
	...(await original<typeof import("../src/renderer/draft/session")>()),
	SeriesContentProvider: ({ children }: { children: ReactNode }) => children,
	useSeriesOptions: () => options,
	useDraftContent: () => "real",
}));
vi.mock("../src/renderer/assets", async (original) => ({
	...(await original<typeof import("../src/renderer/assets")>()),
	useTeamLogoSrc: () => undefined,
	usePlayerPhotos: () => () => undefined,
	useAssetSrc: () => undefined,
}));

afterEach(cleanup);

test.each([
	["shoal", "Shoal vs Forge", "Series: Shoal 1 to 2 Forge", "1 – 2"],
	[undefined, "Forge vs Shoal", "Series: Forge 2 to 1 Shoal", "2 – 1"],
] as const)(
	"a reopened series puts the user's team (%s) on the left, as at its end",
	async (mine, title, name, digits) => {
		season.mine = mine;
		await renderInLocale(<SeriesScreen series="s1" />);
		expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
		const banner = screen.getByRole("region", { name: "Series winner" });
		expect(within(banner).getByRole("img", { name }).textContent).toBe(digits);
		const heads = within(
			screen.getByRole("table", { name: "Differences by role" }),
		)
			.getAllByRole("columnheader")
			.filter((head) => head.hasAttribute("data-side"));
		expect(heads.map((head) => head.textContent)).toEqual(title.split(" vs "));
	},
);

test.each([
	["forge", "Why you won"],
	["shoal", "Why Forge won"],
	[undefined, "Why Forge won"],
] as const)(
	"a reopened map says why it ended so to the user's team (%s), without its draft",
	async (mine, heading) => {
		season.mine = mine;
		await renderInLocale(<SeriesScreen series="s1" />);
		await userEvent.click(screen.getByRole("tab", { name: "Map 1" }));
		const why = screen.getByRole("region", { name: heading });
		expect(within(why).getByText("Better vision")).toBeTruthy();
		expect(screen.queryByText(/Your draft/)).toBeNull();
	},
);
