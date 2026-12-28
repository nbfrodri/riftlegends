import {
	createMemoryHistory,
	createRootRouteWithContext,
	createRoute,
	createRouter,
	redirect,
	retainSearchParams,
} from "@tanstack/react-router";
import { StartupGate } from "./assets/startup-gate";
import { CareerEntryProvider } from "./careers/career-entry";
import { CareerHome, parseCareerSearch } from "./careers/career-home";
import { CareerLayout } from "./careers/career-layout";
import { FinancesScreen, parseFinancesSearch } from "./careers/finances-screen";
import { HistoryScreen } from "./careers/history/history-screen";
import { parseHistorySearch } from "./careers/history/history-search";
import { LoadScreen } from "./careers/load-screen";
import { MailScreen, parseMailSearch } from "./careers/mail/mail-screen";
import { ManagerScreen } from "./careers/manager-screen";
import { NewCareerScreen } from "./careers/new-career-screen";
import { NewsScreen, parseNewsSearch } from "./careers/news/news-screen";
import { parseSquadSearch, SquadScreen } from "./careers/squad-screen";
import { StaffScreen } from "./careers/staff-screen";
import { TrajectoryScreen } from "./careers/trajectory";
import { RankingScreen } from "./careers/world-ranking";
import { ChampionsScreen } from "./champions-screen";
import { CalendarScreen } from "./competition/calendar-screen";
import { CompetitionHub, parseHubSearch } from "./competition/competition-hub";
import { CompetitionScreen } from "./competition/competition-screen";
import { parseCalendarSearch } from "./competition/schedule-view";
import { parseSeriesSearch, SeriesScreen } from "./competition/series-screen";
import { TeamScreen } from "./competition/team/team-screen";
import { DatabaseScreen } from "./database/database-screen";
import { MainMenu } from "./main-menu";
import { DraftScreen, MarketScreen, parseMarketSearch } from "./screens";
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
			<CareerEntryProvider>
				<Shell />
			</CareerEntryProvider>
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

// The career (plan 14, #813): its screens keep the session in their search,
// so Ajustes and back return to the same one.
const careerRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "carrera",
	validateSearch: parseCareerSearch,
	search: { middlewares: [retainSearchParams(["session"])] },
	beforeLoad: ({ search }) => {
		if (search.session === undefined) throw redirect({ to: "/" });
	},
	component: function Career() {
		const { session } = careerRoute.useSearch();
		return <CareerLayout key={session} session={session as number} />;
	},
});

const careerHomeRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "/",
	component: CareerHome,
});

const careerCalendarRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "calendario",
	validateSearch: parseCalendarSearch,
	component: function Calendar() {
		const search = careerCalendarRoute.useSearch();
		const navigate = careerCalendarRoute.useNavigate();
		return (
			<CalendarScreen
				search={search}
				onSearch={(next) => void navigate({ search: next, replace: true })}
			/>
		);
	},
});

const careerRankingRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "ranking",
	component: RankingScreen,
});

const careerNewsRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "noticias",
	validateSearch: parseNewsSearch,
	component: function News() {
		const search = careerNewsRoute.useSearch();
		const navigate = careerNewsRoute.useNavigate();
		return (
			<NewsScreen
				search={search}
				onSearch={(next) => void navigate({ search: next, replace: true })}
			/>
		);
	},
});

const careerMailRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "correo",
	validateSearch: parseMailSearch,
	component: function Mail() {
		const search = careerMailRoute.useSearch();
		const navigate = careerMailRoute.useNavigate();
		return (
			<MailScreen
				search={search}
				onSearch={(next) => void navigate({ search: next, replace: true })}
			/>
		);
	},
});

const careerCompetitionRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "competicion",
	component: CompetitionScreen,
});

const careerHubRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "competicion/$competition",
	validateSearch: parseHubSearch,
	component: function Hub() {
		const { competition } = careerHubRoute.useParams();
		const search = careerHubRoute.useSearch();
		const navigate = careerHubRoute.useNavigate();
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

const careerSeriesRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "serie/$series",
	validateSearch: parseSeriesSearch,
	component: function Series() {
		const { series } = careerSeriesRoute.useParams();
		const { season } = careerSeriesRoute.useSearch();
		return (
			<SeriesScreen
				key={`${season} ${series}`}
				series={series}
				season={season}
			/>
		);
	},
});

const careerHistoryRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "historial",
	validateSearch: parseHistorySearch,
	component: function History() {
		const search = careerHistoryRoute.useSearch();
		const navigate = careerHistoryRoute.useNavigate();
		return (
			<HistoryScreen
				search={search}
				onSearch={(next) => void navigate({ search: next, replace: true })}
			/>
		);
	},
});

const careerTeamRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "equipo/$team",
	component: function Team() {
		const { team } = careerTeamRoute.useParams();
		return <TeamScreen key={team} team={team} />;
	},
});

const careerSquadRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "plantilla",
	validateSearch: parseSquadSearch,
	component: function Squad() {
		return <SquadScreen {...careerSquadRoute.useSearch()} />;
	},
});

const careerStaffRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "staff",
	component: StaffScreen,
});

const careerFinancesRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "finanzas",
	validateSearch: parseFinancesSearch,
	component: function Finances() {
		const { view = "money" } = careerFinancesRoute.useSearch();
		const navigate = careerFinancesRoute.useNavigate();
		return (
			<FinancesScreen
				view={view}
				onView={(next) =>
					void navigate({
						search: next === "fans" ? { view: next } : {},
						replace: true,
					})
				}
			/>
		);
	},
});

const careerTrajectoryRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "trayectoria",
	component: TrajectoryScreen,
});

const careerManagerRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "manager/$manager",
	component: function Manager() {
		const { manager } = careerManagerRoute.useParams();
		return <ManagerScreen key={manager} manager={manager} />;
	},
});

// The career's session answers them with its copy of the content (K2).
const careerMarketRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "mercado",
	validateSearch: parseMarketSearch,
	component: function CareerMarket() {
		const { view } = careerMarketRoute.useSearch();
		return <MarketScreen view={view} />;
	},
});

const careerChampionsRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "campeones",
	component: ChampionsScreen,
});

const careerDatabaseRoute = createRoute({
	getParentRoute: () => careerRoute,
	path: "base-de-datos",
	component: DatabaseScreen,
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
	component: () => <MarketScreen />,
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
	careerRoute.addChildren([
		careerHomeRoute,
		careerCalendarRoute,
		careerCompetitionRoute,
		careerMailRoute,
		careerNewsRoute,
		careerRankingRoute,
		careerHubRoute,
		careerSeriesRoute,
		careerTeamRoute,
		careerSquadRoute,
		careerStaffRoute,
		careerFinancesRoute,
		careerHistoryRoute,
		careerTrajectoryRoute,
		careerManagerRoute,
		careerMarketRoute,
		careerChampionsRoute,
		careerDatabaseRoute,
	]),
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
