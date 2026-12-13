import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import {
	Boxes,
	Database,
	Flag,
	Layers3,
	Power,
	Settings,
	Swords,
	Trophy,
} from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
	canOpen,
	openListed,
	useCareerList,
	useOpenCareer,
} from "./careers/careers";
import { CoreErrorMessage } from "./core";
import type { SettingsSearch } from "./settings/settings-screen";
import { startMusic } from "./sound";
import { useWindowControls } from "./title-bar";

const modes = [
	{ label: "draft.crumb.root", path: "/draft", icon: Layers3 },
	{ label: "shell.nav.tournament", path: "/torneo", icon: Trophy },
	{ label: "menu.sandbox", path: "/sandbox", icon: Boxes },
] as const;

const tools = [
	{ label: "shell.nav.champions", path: "/campeones", icon: Swords },
	{ label: "shell.nav.database", path: "/base-de-datos", icon: Database },
	{ label: "shell.nav.settings", path: "/ajustes", icon: Settings },
	// #862: no confirmation, everything is already saved.
	{ label: "menu.quit", path: null, icon: Power },
] as const;

const tile =
	"relative flex min-w-0 flex-col items-start justify-between overflow-hidden border border-line p-[clamp(16px,1.8vw,32px)]";
const label =
	"relative font-display font-bold text-[clamp(18px,2vw,36px)] leading-tight tracking-heading";

/** Three actions fit the career tile at the minimum window. */
const compact = "py-[6px]";

/**
 * «Continuar» opens the last opened career that can be opened (L4), «Nueva»
 * starts one (N1) and «Cargar» lists the saved ones.
 */
function CareerActions() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const open = useOpenCareer();
	const list = useCareerList();
	const careers = list.data ?? [];
	const last = careers.find(canOpen);
	return (
		<div className="relative mt-3 flex flex-col gap-2">
			{/* «Continuar» fills the first row; «Nueva» and «Cargar» share the second. */}
			<div className="grid grid-cols-2 gap-2">
				{last && (
					<Button
						// Not while the list refreshes: it may hold an older «last opened».
						disabled={open.isPending || list.isFetching}
						focusableWhenDisabled
						onClick={() => open.mutate(openListed(last))}
						className={cn(compact, "col-span-2")}
					>
						{t("menu.continue")}
					</Button>
				)}
				<Button
					variant={last ? "secondary" : "default"}
					onClick={() => void navigate({ to: "/nueva-carrera" })}
					className={compact}
				>
					{t("menu.new")}
				</Button>
				{careers.length > 0 && (
					<Button
						variant="secondary"
						onClick={() => void navigate({ to: "/cargar" })}
						className={compact}
					>
						{t("menu.load")}
					</Button>
				)}
			</div>
			{open.error && (
				<div className="text-bad">
					<CoreErrorMessage error={open.error} />
				</div>
			)}
		</div>
	);
}

export function MainMenu({ settings }: { settings: SettingsSearch }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const controls = useWindowControls();
	// #1326: the music starts with the main menu, not on the loading screen.
	useEffect(startMusic, []);
	return (
		<div className="menu-stage flex min-h-full items-center px-[clamp(20px,5vw,110px)] py-gutter">
			<div className="mx-auto w-full max-w-[1600px]">
				<header className="mb-[clamp(20px,5vh,60px)] flex items-center gap-5">
					{/* Only the Pulso pieces, without the icon's dark tile: on the page's own dark it would vanish and shrink the mark. */}
					<img
						src="./mark.svg"
						alt=""
						className="h-auto w-[clamp(48px,5.6vw,92px)]"
					/>
					<div>
						{/* The big R of the title starts a little in from its box: the kicker starts where it does. */}
						<p className="pl-[clamp(1.3px,0.19vw,3.2px)] font-semibold text-action text-sm uppercase tracking-[0.16em]">
							{t("menu.title")}
						</p>
						<h1 className="font-display font-bold text-[clamp(32px,4.7vw,80px)] leading-none tracking-[-0.06em]">
							{t("shell.title")}
						</h1>
					</div>
				</header>
				<nav aria-label={t("menu.title")}>
					<div className="grid grid-cols-4 gap-gap">
						<section
							className={cn(tile, "menu-tile h-[clamp(180px,35vh,360px)]")}
							aria-labelledby="career-heading"
						>
							<span className="menu-icon">
								<Flag
									aria-hidden="true"
									strokeWidth={1.25}
									className="size-[clamp(40px,4.2vw,72px)] text-action"
								/>
							</span>
							<div className="relative w-full">
								<h2 id="career-heading" className={label}>
									{t("menu.career")}
								</h2>
								<CareerActions />
							</div>
						</section>
						{modes.map(({ label: key, path, icon: Icon }) => (
							<button
								type="button"
								key={path}
								onClick={() => void navigate({ to: path })}
								className={cn(
									tile,
									"menu-tile menu-tile-live press h-[clamp(180px,35vh,360px)] cursor-pointer text-left",
								)}
							>
								<span className="menu-icon">
									<Icon
										aria-hidden="true"
										strokeWidth={1.25}
										className="size-[clamp(40px,4.2vw,72px)] text-action"
									/>
								</span>
								<span className={label}>{t(key)}</span>
							</button>
						))}
					</div>
					<div className="mt-gap grid grid-cols-4 gap-gap">
						{tools.map(({ label: key, path, icon: Icon }) => (
							<button
								type="button"
								key={key}
								onClick={() => {
									// Quit goes through the window's X, so the core closes cleanly.
									if (path === null) void controls?.close();
									else
										void navigate(
											path === "/ajustes"
												? { to: path, search: settings }
												: { to: path },
										);
								}}
								className="menu-tile menu-tile-live menu-tile-small press relative flex cursor-pointer items-center gap-4 overflow-hidden border border-line px-[clamp(14px,1.4vw,24px)] py-[clamp(10px,1.8vh,18px)] text-left"
							>
								<span className="menu-icon menu-icon-small">
									<Icon
										aria-hidden="true"
										strokeWidth={1.5}
										className="size-[clamp(18px,1.6vw,26px)] text-action"
									/>
								</span>
								<span className="relative font-display font-bold text-[clamp(16px,1.4vw,24px)] leading-tight tracking-heading">
									{t(key)}
								</span>
							</button>
						))}
					</div>
				</nav>
			</div>
		</div>
	);
}
