import { Button } from "@rift-legends/ui-kit/components/button";
import {
	Outlet,
	useCanGoBack,
	useNavigate,
	useRouter,
	useRouterState,
} from "@tanstack/react-router";
import { House } from "lucide-react";
import { useTranslation } from "react-i18next";

// Each mode's page bar, under the window title bar (#833): «Menú principal»
// on the left, the mode's sections on the right as tabs, the active one filled.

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

const tab =
	"press whitespace-nowrap rounded-control border px-[clamp(10px,1vw,16px)] py-[5px] font-medium select-none focus-visible:outline-2 focus-visible:outline-action focus-visible:-outline-offset-2";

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

	return (
		<>
			{pathname !== "/" && (
				<nav
					aria-label={t("shell.modeNav")}
					className="flex h-10 shrink-0 items-center gap-2 border-line border-b bg-panel px-gutter"
				>
					<Button
						variant="secondary"
						className="py-[5px]"
						onClick={() =>
							settings && canGoBack
								? router.history.back()
								: void navigate({ to: "/", replace: true })
						}
					>
						{!settings && <House aria-hidden="true" size={16} />}
						{t(settings ? "menu.back" : "menu.title")}
					</Button>
					{active && (
						<div className="ml-auto flex items-center gap-1">
							{sandboxSections.map(({ to, label }) => (
								<button
									key={to}
									type="button"
									aria-current={to === active ? "page" : undefined}
									className={`cursor-pointer ${tab} ${
										to === active
											? "border-line bg-surface text-text"
											: "border-transparent text-muted hover:border-line hover:bg-surface hover:text-text"
									}`}
									onClick={() => void navigate({ to })}
								>
									{t(label)}
								</button>
							))}
						</div>
					)}
				</nav>
			)}
			<main className="min-h-0 min-w-0 flex-1 overflow-auto">
				<Outlet />
			</main>
		</>
	);
}
