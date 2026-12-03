import {
	createMemoryHistory,
	createRootRouteWithContext,
	createRoute,
	createRouter,
	redirect,
} from "@tanstack/react-router";
import { StartupGate } from "./assets/startup-gate";
import { CareerHome, parseCareerSearch } from "./careers/career-home";
import { LoadScreen } from "./careers/load-screen";
import { NewCareerScreen } from "./careers/new-career-screen";
import { ChampionsScreen } from "./champions-screen";
import { CalendarScreen } from "./competition/calendar-screen";
import { CompetitionHub, parseHubSearch } from "./competition/competition-hub";
import { CompetitionScreen } from "./competition/competition-screen";
import { parseCalendarSearch } from "./competition/schedule-view";
import { SeriesScreen } from "./competition/series-screen";
import { TeamScreen } from "./competition/team/team-screen";
import { DatabaseScreen } from "./database/database-screen";
import { MainMenu } from "./main-menu";
import { DraftScreen, MarketScreen } from "./screens";
import {
	parseSettingsSearch,
	SettingsScreen,
	type SettingsSearch,
} from "./settings/settings-screen";
import { Shell } from "./shell";
import {
	TournamentScreen,
	TournamentSeriesScreen,
} from "./tournament/tournament-screen";

// A desktop app has no URLs: the router keeps its history in memory, so the
// window location never changes (plan 02, T7).

const rootRoute = createRootRouteWithContext<{
	lastSettings: SettingsSearch;
}>()({
	component: () => (
		<StartupGate>
			<Shell />
		</StartupGate>
	),
});

const indexRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/",
	component: function Menu() {
		const { lastSettings } = indexRoute.useRouteContext();
		return <MainMenu settings={lastSettings} />;
	},
});

const loadRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "cargar",
	component: LoadScreen,
});

const newCareerRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "nueva-carrera",
	component: NewCareerScreen,
});

const careerRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "carrera",
	validateSearch: parseCareerSearch,
	beforeLoad: ({ search }) => {
		if (search.session === undefined) throw redirect({ to: "/" });
	},
	component: CareerHome,
});

const calendarRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "sandbox/calendario",
	validateSearch: parseCalendarSearch,
	component: function Calendar() {
		const search = calendarRoute.useSearch();
		const navigate = calendarRoute.useNavigate();
		return (
			<CalendarScreen
				search={search}
				onSearch={(next) => void navigate({ search: next, replace: true })}
			/>
		);
	},
});

const draftRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "draft",
	component: DraftScreen,
});

const tournamentRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "torneo",
	validateSearch: parseHubSearch,
	component: function Tournament() {
		const search = tournamentRoute.useSearch();
		const navigate = tournamentRoute.useNavigate();
		return (
			<TournamentScreen
				search={search}
				onSearch={(next) => navigate({ search: next, replace: true })}
			/>
		);
	},
});

const tournamentSeriesRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "torneo/serie/$series",
	component: function Series() {
		const { series } = tournamentSeriesRoute.useParams();
		return <TournamentSeriesScreen key={series} series={series} />;
	},
});

const championsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "campeones",
	component: ChampionsScreen,
});

const databaseRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "base-de-datos",
	component: DatabaseScreen,
});

const marketRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "sandbox/mercado",
	component: MarketScreen,
});

const competitionRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "sandbox",
	component: CompetitionScreen,
});

const competitionHubRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "sandbox/$competition",
	validateSearch: parseHubSearch,
	component: function Hub() {
		const { competition } = competitionHubRoute.useParams();
		const search = competitionHubRoute.useSearch();
		const navigate = competitionHubRoute.useNavigate();
		return (
			<CompetitionHub
				key={competition}
				competition={competition}
				search={search}
				onSearch={(next) => navigate({ search: next, replace: true })}
			/>
		);
	},
});

const seriesRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "sandbox/serie/$series",
	component: function Series() {
		const { series } = seriesRoute.useParams();
		return <SeriesScreen key={series} series={series} />;
	},
});

const teamRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "sandbox/equipo/$team",
	component: function Team() {
		const { team } = teamRoute.useParams();
		return <TeamScreen key={team} team={team} />;
	},
});

const settingsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "ajustes",
	validateSearch: parseSettingsSearch,
	onLeave: ({ context, search }) => {
		context.lastSettings.tab = search.tab;
	},
	component: function Settings() {
		const search = settingsRoute.useSearch();
		const navigate = settingsRoute.useNavigate();
		return (
			<SettingsScreen
				search={search}
				onSearch={(next) => void navigate({ search: next, replace: true })}
			/>
		);
	},
});

const creditsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "ajustes/creditos",
	beforeLoad: () => {
		throw redirect({ to: "/ajustes", search: { tab: "credits" } });
	},
});

const routeTree = rootRoute.addChildren([
	indexRoute,
	loadRoute,
	newCareerRoute,
	careerRoute,
	calendarRoute,
	draftRoute,
	tournamentRoute,
	tournamentSeriesRoute,
	championsRoute,
	databaseRoute,
	marketRoute,
	competitionRoute,
	competitionHubRoute,
	seriesRoute,
	teamRoute,
	settingsRoute,
	creditsRoute,
]);

export function createAppRouter(initialPath = "/") {
	return createRouter({
		routeTree,
		context: { lastSettings: {} },
		history: createMemoryHistory({ initialEntries: [initialPath] }),
	});
}

type AppRouter = ReturnType<typeof createAppRouter>;

declare module "@tanstack/react-router" {
	interface Register {
		router: AppRouter;
	}
}
