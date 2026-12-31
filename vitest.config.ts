import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
	defaultExclude,
	defineConfig,
	type TestProjectInlineConfiguration,
} from "vitest/config";

type Project = NonNullable<TestProjectInlineConfiguration["test"]> & {
	name: string;
};

// Two groups of projects (#651). The fast group runs first with Vitest's
// default workers; the slow one (Monte Carlo, real-core screens, season
// replays) runs after it with few workers, so its long tests do not starve
// the short ones. `RIFT_SLOW_WORKERS` sets how many.
const slowWorkers = Number(process.env.RIFT_SLOW_WORKERS ?? 2);
const root = import.meta.dirname;

// DOM tests that mount the real core through the draft, season, career or market
// harness, or through the core host itself (#1304, #2136).
const realCoreScreens = globSync("apps/desktop/test/**/*.test.tsx", {
	cwd: root,
})
	.map((path) => path.replaceAll("\\", "/"))
	.filter((path) =>
		/from "\.\/(draft-core|season-core|open-career|open-market)"|from "\.\.\/src\/core-host\/host"/.test(
			readFileSync(join(root, path), "utf8"),
		),
	);

const slow: Record<string, string[]> = {
	"data-pipeline": [
		// Builds the real players twice, with and without history: 1.3 s of CPU (#1461).
		"tools/data-pipeline/content.test.ts",
		// 50 property runs of the region styles: 0.9 s of CPU (#1461).
		"tools/data-pipeline/region-styles.test.ts",
		// Builds the real content twice, with and without the second divisions.
		"tools/data-pipeline/second-division-content.real.test.ts",
	],
	core: [
		"packages/core/match/calibration/**/*.test.ts",
		"packages/core/calibration/**/*.test.ts",
		"packages/core/match/risk.test.ts",
		"packages/core/match/multikills.test.ts",
		"packages/core/match/grubs.test.ts",
		"packages/core/match/map.test.ts",
		"packages/core/match/snapshot.test.ts",
		// Whole games: 150 with their snapshots, and the pits over seeded games (#1205).
		"packages/core/match/nexus-fallen.test.ts",
		"packages/core/match/pits.test.ts",
		"packages/core/match/attribution/played.test.ts",
		// A hundred matches for the steal property (#852).
		"packages/core/match/events.test.ts",
		// 300 and 200 whole games for the calendar and the hunts (plan 45).
		"packages/core/match/hunt.test.ts",
		"packages/core/match/schedule.test.ts",
		// 120 and 60 whole games for the sieges and the plates: 3.4 s and 2.6 s
		// idle, past 5 s with the CPU busy (E3, #1397).
		"packages/core/match/siege.test.ts",
		"packages/core/match/plates.test.ts",
		// 200 seeds of base turrets twice, 20 pushes each: 1.2 s idle, past 5 s
		// with the CPU busy (#1951).
		"packages/core/match/base-turrets-pushes.test.ts",
		// 24 whole games with their maps: 1.2 s idle, 4 s with the CPU busy (#1332).
		"packages/core/match/ended-marks.test.ts",
		// 60 whole games and 10,000-draw contests for the plates before 15:00
		// (#2028).
		"packages/core/match/early-plates.test.ts",
		// 140 whole games and 4,000 dive contests (plan 45, E4).
		"packages/core/match/dive.test.ts",
		// 120 whole games and thousands of invade contests (plan 45, E5).
		"packages/core/match/invade.test.ts",
		// 160 whole games and 2,000-seed lane contests (plan 45, E6).
		"packages/core/match/roam.test.ts",
		// 120 whole games, as the siege tests (#1597).
		"packages/core/match/structures-at-second.test.ts",
		// Up to 3,000 matches per case, and 2,000 minutes played through the loop:
		// 3.5 s idle (#2136).
		"packages/core/match/contests/nexus-siege.test.ts",
		// 60 whole games, 4,000 marks under a tower and 20,000-draw victims
		// (#1548).
		"packages/core/match/champion-deaths.test.ts",
		// Lane contests over 4,000 seeds per kind; 40 seeded games for the
		// respawn timers; 150 seeds of lane contests; hundreds of property runs
		// and 40 seeds of fights. Past 5 s with the CPU busy (#1304).
		"packages/core/match/contests/lane.test.ts",
		"packages/core/match/deaths.test.ts",
		"packages/core/match/loop.test.ts",
		"packages/core/match/presence.test.ts",
		// 300 seeds at two skirmishing values and 800 property runs (#1590).
		"packages/core/match/skirmishing.test.ts",
		// The whole real content loaded, saved and read back; a real sample formatted
		// as the report: ~0.6 s idle, past 5 s under load (#1781).
		"packages/core/career/saved-career-real.test.ts",
		// Careers of one to five seasons that ask for decisions, and 16 of two for
		// their properties (#2087); their promises, bets and the board's rows, too.
		"packages/core/career/dilemmas/cycle.test.ts",
		"packages/core/career/dilemmas/cycle-season.test.ts",
		"packages/core/career/dilemmas/promises.test.ts",
		"packages/core/career/dilemmas/bets.test.ts",
		"packages/core/career/dilemmas/board.test.ts",
		// A real career up to its first draft, and one of two seasons (#1625).
		"packages/core/career/draft-advice-meta.test.ts",
		// Two years of the real calendar and the news of each week (#2234).
		"packages/core/career/news/weeks-real.test.ts",
		"packages/core/career/news/exits-real.test.ts",
		// Creates careers with the whole real content and reads one back (#993).
		"packages/core/career/meta-state.test.ts",
		"packages/core/meta/patch-seasons.test.ts",
		"packages/core/test/calibration-report-coverage.test.ts",
		// Parses the whole real content for the versions of its goldens (#1950).
		"packages/core/test/golden-coherence.test.ts",
		// Three AI series per seed.
		"packages/core/test/natures-unread.test.ts",
		// 12,000 fights: ~1.5 s idle, past 5 s under load (#1773).
		"packages/core/match/trades-sample.test.ts",
		// Three samples of 12,000 fights against the pro tables (#1950).
		"packages/core/match/trades.test.ts",
		"packages/core/draft/properties.test.ts",
		// Whole series and seasons checked against their own facts (plan 44).
		"packages/core/draft/consistency.test.ts",
		"packages/core/competition/consistency.test.ts",
		// 80 property runs of the AI over the real content (#1304).
		"packages/core/ai/memo.test.ts",
		"packages/core/draft/ai-turn.test.ts",
		// 6,000 decisions of the draft AI, 2,000 per difficulty (#352).
		"packages/core/draft/crossings.test.ts",
		"packages/core/competition/season-replay.test.ts",
		// A whole year played once (#429).
		"packages/core/competition/season-year.test.ts",
		// A season played and each AI series replayed twice (#852).
		"packages/core/competition/season-compact.test.ts",
		// Plays a season of AI series and replays them (#1776).
		"packages/core/competition/season-map-replay.test.ts",
		"packages/core/competition/season-standings.test.ts",
		"packages/core/competition/season-exhibition.test.ts",
		// A real year without its games, played on from each open draw (#1927).
		"packages/core/competition/season-kept-draw.test.ts",
		// Twelve real years without their games, with other results each (#2032, #2035).
		"packages/core/competition/region-seats-year.test.ts",
		// Asks for every team after every day of a real year (#2232).
		"packages/core/competition/stage-race.test.ts",
		// Two real years without their games, their dates read each day (#2233).
		"packages/core/competition/stage-dates-real.test.ts",
		// Seasons played to rebuild their draws, some from the real content (#852).
		"packages/core/competition/draw-view.test.ts",
		"packages/core/career/saved-season.test.ts",
		"packages/core/career/objectives-real.test.ts",
		"packages/core/career/split-reopen.test.ts",
		// A season or two played to their end: 1 to 2 s idle, past 5 s with the CPU
		// busy (#2136).
		"packages/core/career/board-view.test.ts",
		"packages/core/career/manager-history-played.test.ts",
		"packages/core/career/requests-off.test.ts",
		// Four years of the real market with three seeds (#1619, #1742).
		"packages/core/career/market-years.test.ts",
		// A whole season before each offseason, and real ones (#1741).
		"packages/core/career/offseason-days.test.ts",
		"packages/core/career/offseason-real.test.ts",
		"packages/core/career/market-stops.test.ts",
		// Twenty-five sequences of purchases in four real markets (#1742).
		"packages/core/career/market-cover-real.test.ts",
		// The search of a club of the real content with 15 substitutes (#1763).
		"packages/core/career/market-releasing.test.ts",
		// Offers to a sixth of the real players, and a week of their market (#1620).
		"packages/core/career/market-opinions-real.test.ts",
		// Careers played to the end of their season (#1205, #1304).
		"packages/core/career/career-queries.test.ts",
		"packages/core/career/career-sacking.test.ts",
		"packages/core/career/career-season.test.ts",
		"packages/core/career/career-objectives.test.ts",
		"packages/core/career/projections.test.ts",
		"packages/core/career/trajectory.test.ts",
		// Builds the real season twice: 1.2 s idle, past 5 s with the CPU busy (#1716).
		"packages/core/career/history.test.ts",
		// Careers played to the end of their second season (#1429).
		"packages/core/career/career-next-season.test.ts",
		"packages/core/career/ai-boards.test.ts",
		// Two seasons played to a sacking, and the wait after it (#1102).
		"packages/core/career/career-waiting.test.ts",
		// Seasons played to their end for their budgets, and the real content (#1612).
		"packages/core/career/finances.test.ts",
		// Up to two seasons played to their end for each decision of a club (#2086).
		"packages/core/career/club-objectives-seasons.test.ts",
		// A season played to its end, and the real content for two years without
		// their games (#2015).
		"packages/core/career/prestige.test.ts",
		"packages/core/career/prestige-real.test.ts",
		// A change of club in the middle of a season played to its end (#1101).
		"packages/core/career/career-club-change.test.ts",
		// A season with two internationals played to its end, and a hundred random
		// markets with their days (#1617).
		"packages/core/career/market-calendar.test.ts",
		"packages/core/career/market-invariants.test.ts",
		// 240 random markets, each offer quoted and sent (#1881).
		"packages/core/career/market-quote-invariants.test.ts",
		"packages/core/career/market-saves.test.ts",
		// A season played to its end twice, with and without reading the mail (#2121).
		"packages/core/career/mail/mail-season.test.ts",
		// Plays a season to its end and opens the next: past 5 s with the CPU busy.
		"packages/core/career/mail/kept-offseason.test.ts",
		// Creates a career with the whole real content, for its leagues (#1617).
		"packages/core/career/market-leagues.test.ts",
		"packages/core/career/contract-end-real.test.ts",
		// Creates a career with the whole real content, for its regions (#2046).
		"packages/core/career/residency.test.ts",
		"packages/core/soloq/ladder.test.ts",
		// Creates six careers of each real league, to compare their clubs (#2007).
		"packages/core/career/clubs-real.test.ts",
		// Each plays a season until its end or until a club sacks its manager:
		// 1 s idle, past 5 s with the CPU busy (#1618).
		"packages/core/career/contract-end.test.ts",
		"packages/core/career/manager-news.test.ts",
		"packages/core/career/in-danger.test.ts",
		// Plays the real content to its first window between splits (#1618).
		"packages/core/career/request-windows-real.test.ts",
		// Plays 36 days of the real content and replays their series (#1595).
		"packages/core/career/series-replay-real.test.ts",
		// Two seasons of the short league to their end; two of the real content,
		// with four days of games played and replayed (#1432).
		"packages/core/career/player-years.test.ts",
		"packages/core/career/player-years-real.test.ts",
		// A season played to its end for each personality or club (#1618).
		"packages/core/career/requests.test.ts",
		"packages/core/career/request-windows.test.ts",
		"packages/core/career/staff-invariants.test.ts",
		"packages/core/career/staff-outlook-invariants.test.ts",
		"packages/core/career/staff-leagues.test.ts",
		// Creates a career with the whole real content (plan 52, G3; #1758).
		"packages/core/career/managers-real.test.ts",
		"packages/core/career/club-years-real.test.ts",
		// Parses the whole real content, and 30 years of its regens (#1690).
		"packages/core/players/regens-real.test.ts",
		// Values the whole real content with 20 career seeds (plan 30, M2; #1678).
		"packages/core/market/value-bands.test.ts",
		// About 1,200 whole games of sampled series (plan 37, #1656).
		"packages/core/odds/estimate.test.ts",
	],
	persistence: [
		// Exports and imports a played career: 5.9 s on Windows (#810).
		"packages/persistence/test/transfer.test.ts",
		"packages/persistence/test/projections.test.ts",
		"packages/persistence/test/ai-boards.test.ts",
		// Opens a v2 career with the real content: 5.6 s on Windows (#928).
		"packages/persistence/test/attributes.test.ts",
		// Opens a v3 career with the real content: 4 to 5 s on Linux (#934).
		"packages/persistence/test/rules.test.ts",
		// Opens a v2 and a v3 career with the real content: 2 s each on an idle Linux (#1119).
		"packages/persistence/test/migrations.test.ts",
		// Migrates a copy of the real content to its staff (#1438).
		"packages/persistence/test/staff-real.test.ts",
		// Plays a season, saving and reopening the career after each command (#1304).
		"packages/persistence/test/season.test.ts",
		// Saves each command of two series of the user, a checkpoint before each (#2050).
		"packages/persistence/test/save-pages.test.ts",
		// Kills a career at each of its writes, over random runs of saves, copies, exports and restores (#975).
		"packages/persistence/test/crash.test.ts",
		// Kills a migration of each frozen career at each of its writes (#975).
		"packages/persistence/test/crash-migrate.test.ts",
	],
	desktop: [
		"apps/desktop/src/core-host/career-reopen.test.ts",
		// Two seasons of a career, played three times (#1429).
		"apps/desktop/src/core-host/career-seasons.test.ts",
		// Two careers played to their second season (#1595).
		"apps/desktop/src/core-host/career-closed-series.test.ts",
		"apps/desktop/src/core-host/career-history.test.ts",
		// Real careers opened with a draw made by another build (#1927).
		"apps/desktop/src/core-host/career-kept-draw.test.ts",
		// A career sacked in its second season, played on in SQLite (#1105).
		"apps/desktop/src/core-host/career-sacked.test.ts",
		// Careers played to their next budget in SQLite, closed and not (#1612).
		"apps/desktop/src/core-host/career-finances.test.ts",
		// The rest of a season for the career of each schema (#2014).
		"apps/desktop/src/core-host/career-frozen-seasons.test.ts",
		// A whole season, whose champions have their titles (#1721).
		"apps/desktop/src/core-host/career-player-honours.test.ts",
		// Two seasons played twice in SQLite, reading the past in each command (#2085).
		"apps/desktop/src/core-host/career-past.test.ts",
		// A signing kept into the second season in SQLite (#1617).
		"apps/desktop/src/core-host/career-market.test.ts",
		"apps/desktop/src/core-host/career-staff-market.test.ts",
		// A season and the start of the next, in a real file (#1625).
		"apps/desktop/src/core-host/career-draft-advice.test.ts",
		// Two seasons played to read their news (#2043).
		"apps/desktop/src/core-host/career-news.test.ts",
		// Whole series read as the result screen reads them (plan 44).
		"apps/desktop/test/result-consistency.test.ts",
	],
	"desktop-dom": [
		...realCoreScreens,
		// Imports the renderer's entry and its providers, cold (#852, #940).
		"apps/desktop/test/startup.test.tsx",
		// Imports the router cold in each test, for a fresh music player (#1326).
		"apps/desktop/test/music-start.test.tsx",
	],
};

const packages: Project[] = [
	{
		name: "data-pipeline",
		include: ["tools/data-pipeline/**/*.test.ts"],
	},
	{
		name: "ui-kit",
		include: ["packages/ui-kit/**/*.test.ts"],
	},
	{
		name: "ui-kit-dom",
		include: ["packages/ui-kit/**/*.test.tsx"],
		environment: "happy-dom",
		setupFiles: [
			"packages/ui-kit/test/layout.ts",
			"packages/ui-kit/test/animation.ts",
		],
	},
	{
		name: "desktop",
		include: ["apps/desktop/**/*.test.ts"],
		// The asset cache tests write real files; on Windows CI the
		// split files run in parallel and pass 5 s (#441).
		testTimeout: 20_000,
	},
	{
		name: "desktop-dom",
		include: ["apps/desktop/**/*.test.tsx"],
		environment: "happy-dom",
		setupFiles: [
			"packages/ui-kit/test/layout.ts",
			"packages/ui-kit/test/animation.ts",
		],
	},
	{
		name: "i18n",
		include: ["packages/i18n/**/*.test.{ts,tsx}"],
		environment: "happy-dom",
	},
	{
		name: "contracts",
		include: ["packages/contracts/**/*.test.ts"],
	},
	{
		name: "core",
		include: ["packages/core/**/*.test.ts"],
	},
	{
		name: "persistence",
		include: ["packages/persistence/**/*.test.ts"],
	},
	{
		// The merge queue scripts, run with bash and a fake `gh` (#921).
		name: "scripts",
		include: ["scripts/**/*.test.ts"],
		testTimeout: 60_000,
	},
];

// A slow file only changes group: it keeps its package's environment, setup
// and timeout. The `-slow` projects are the slow group.
const projects = packages.flatMap((test): TestProjectInlineConfiguration[] => {
	const files = slow[test.name];
	if (!files) return [{ test }];
	return [
		{ test: { ...test, exclude: [...defaultExclude, ...files] } },
		{
			test: {
				...test,
				name: `${test.name}-slow`,
				include: files,
				maxWorkers: slowWorkers,
				sequence: { groupOrder: 1 },
			},
		},
	];
});

export default defineConfig({ test: { projects } });
