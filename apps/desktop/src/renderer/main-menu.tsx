import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import {
	Boxes,
	Database,
	Flag,
	Layers3,
	Settings,
	Swords,
	Trophy,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { SettingsSearch } from "./settings/settings-screen";

const modes = [
	{ label: "draft.crumb.root", path: "/draft", icon: Layers3 },
	{ label: "shell.nav.tournament", path: "/torneo", icon: Trophy },
	{ label: "menu.sandbox", path: "/sandbox", icon: Boxes },
] as const;

const tools = [
	{ label: "shell.nav.champions", path: "/campeones", icon: Swords },
	{ label: "shell.nav.database", path: "/base-de-datos", icon: Database },
	{ label: "shell.nav.settings", path: "/ajustes", icon: Settings },
] as const;

const tile =
	"relative flex min-w-0 flex-col items-start justify-between overflow-hidden border border-line p-[clamp(16px,1.8vw,32px)]";
const label =
	"relative font-display font-bold text-[clamp(18px,2vw,36px)] leading-tight tracking-heading";

export function MainMenu({ settings }: { settings: SettingsSearch }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	return (
		<div className="menu-stage flex min-h-full items-center px-[clamp(20px,5vw,110px)] py-gutter">
			<div className="mx-auto w-full max-w-[1600px]">
				<header className="mb-[clamp(20px,5vh,60px)] flex items-center gap-5">
					<img
						src="./icon-small.svg"
						alt=""
						className="size-[clamp(48px,5.6vw,92px)]"
					/>
					<div>
						<p className="font-semibold text-action text-sm uppercase tracking-[0.16em]">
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
							className={cn(tile, "bg-panel")}
							aria-labelledby="career-heading"
						>
							<Flag aria-hidden="true" size={32} className="text-muted" />
							<div>
								<h2 id="career-heading" className={label}>
									{t("menu.career")}
								</h2>
								<Button
									disabled
									variant="secondary"
									className="mt-3"
									aria-describedby="career-status"
								>
									{t("menu.newCareer")}
								</Button>
								<p id="career-status" className="mt-1 text-sm text-muted">
									{t("shell.comingSoon")}
								</p>
							</div>
						</section>
						{modes.map(({ label: key, path, icon: Icon }) => (
							<button
								type="button"
								key={path}
								onClick={() => void navigate({ to: path })}
								className={cn(
									tile,
									"menu-tile press h-[clamp(180px,35vh,360px)] cursor-pointer bg-panel text-left hover:border-action hover:bg-surface",
								)}
							>
								<Icon
									aria-hidden="true"
									strokeWidth={1}
									className="relative size-[clamp(48px,5.8vw,96px)] text-action"
								/>
								<span className={label}>{t(key)}</span>
							</button>
						))}
					</div>
					<div className="mt-gap grid grid-cols-3 gap-gap">
						{tools.map(({ label: key, path, icon: Icon }) => (
							<button
								type="button"
								key={path}
								onClick={() =>
									void navigate(
										path === "/ajustes"
											? { to: path, search: settings }
											: { to: path },
									)
								}
								className="press flex cursor-pointer items-center gap-4 border border-line bg-panel px-[clamp(16px,1.8vw,32px)] py-[clamp(14px,2.4vh,24px)] text-left hover:border-action hover:bg-surface"
							>
								<Icon
									aria-hidden="true"
									strokeWidth={1.5}
									className="size-[clamp(24px,2.2vw,36px)] text-action"
								/>
								<span className="font-display font-bold text-[clamp(16px,1.4vw,24px)] leading-tight tracking-heading">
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
