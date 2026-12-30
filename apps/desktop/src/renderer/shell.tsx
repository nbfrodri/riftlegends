import { cn } from "@rift-legends/ui-kit/lib/utils";
import {
	Outlet,
	useCanGoBack,
	useNavigate,
	useRouter,
	useRouterState,
} from "@tanstack/react-router";
import { PanelsTopLeft, SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";

// Each mode's page bar, under the window title bar (#833): the first row of
// the page, on its canvas and gutters. «Menú principal» on the left, the
// mode's sections on the right as tabs, the active one filled.

const sandboxSections = [
	{ to: "/sandbox", label: "shell.nav.competition" },
	{ to: "/sandbox/calendario", label: "shell.nav.calendar" },
	{ to: "/sandbox/mercado", label: "shell.nav.market" },
] as const;

type SectionPath = (typeof sandboxSections)[number]["to"];

/** The Sandbox section of a path: its hubs, series and teams are Competición. */
function sandboxSection(pathname: string): SectionPath | undefined {
	if (!pathname.startsWith("/sandbox")) return undefined;
	return (
		sandboxSections.find(({ to }) => to !== "/sandbox" && to === pathname)
			?.to ?? "/sandbox"
	);
}

/** The bar follows the side padding of the page under it. */
const pageX = (pathname: string) =>
	/^\/(draft|torneo|campeones)/.test(pathname)
		? "px-gutter"
		: "px-[clamp(14px,1.35vw,28px)]";

/** Menu button and section tabs share one box: 32 px, on the bar's line. */
const item =
	"press -mb-px whitespace-nowrap rounded-t-control border px-[clamp(10px,1vw,16px)] py-[5px] text-[14px] leading-5 select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action";

/** A closed box, unlike the tabs: it leaves the mode. */
const leaves = cn(
	item,
	"flex items-center gap-2 border-line font-medium text-text hover:bg-surface",
);

export function Shell() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const router = useRouter();
	const canGoBack = useCanGoBack();
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const settings = pathname === "/ajustes";
	const active = sandboxSection(pathname);
	// The career has «Menú principal» in its sidebar (plan 14, M3).
	const career = pathname === "/carrera" || pathname.startsWith("/carrera/");

	return (
		<>
			{pathname !== "/" && !career && (
				<nav
					aria-label={t("shell.modeNav")}
					className={cn(
						"shrink-0 pt-[clamp(4px,0.8vh,10px)] short:pt-0",
						pageX(pathname),
					)}
				>
					{/* Browser-style tabs on a line, like the Settings tabs: the
					    menu button is a closed box, the active section opens
					    into the page under it. */}
					<div className="flex h-10 items-end gap-1 border-line border-b short:h-9">
						<button
							type="button"
							className={cn("cursor-pointer", leaves)}
							onClick={() =>
								settings && canGoBack
									? router.history.back()
									: void navigate({ to: "/", replace: true })
							}
						>
							{!settings && <PanelsTopLeft aria-hidden="true" size={15} />}
							{t(settings ? "menu.back" : "menu.title")}
						</button>
						{/* A series of the user waits behind them, as the career's (#2254). */}
						{pathname.startsWith("/torneo") && (
							<button
								type="button"
								className={cn("cursor-pointer", leaves, "ml-auto")}
								onClick={() => void navigate({ to: "/ajustes" })}
							>
								<SlidersHorizontal aria-hidden="true" size={15} />
								{t("shell.nav.settings")}
							</button>
						)}
						{active && (
							<div className="ml-auto flex gap-1">
								{sandboxSections.map(({ to, label }) => (
									<button
										key={to}
										type="button"
										aria-current={to === active ? "page" : undefined}
										className={cn(
											"cursor-pointer",
											item,
											to === active
												? "border-line border-b-canvas bg-canvas font-medium text-text"
												: "border-transparent text-muted hover:bg-surface hover:text-text",
										)}
										onClick={() => void navigate({ to })}
									>
										{t(label)}
									</button>
								))}
							</div>
						)}
					</div>
				</nav>
			)}
			<main className="min-h-0 min-w-0 flex-1 overflow-auto">
				<Outlet />
			</main>
		</>
	);
}
