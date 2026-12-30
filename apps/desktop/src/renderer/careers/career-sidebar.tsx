import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
	ArrowLeftRight,
	CalendarDays,
	CalendarPlus,
	ChartNoAxesColumn,
	Database,
	Dumbbell,
	History,
	House,
	type LucideIcon,
	Mail,
	Newspaper,
	PanelLeftClose,
	PanelLeftOpen,
	PanelsTopLeft,
	Play,
	Route,
	SlidersHorizontal,
	Square,
	Swords,
	Trophy,
	UserCog,
	Users,
	Wallet,
} from "lucide-react";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useId,
	useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../draft/team-crest";
import { storedSetting } from "../settings/stored-setting";

// The career's sidebar (plan 14, M3 and M4): its team and date on top, with
// «Continuar» below them (P2), the career's sections, and Ajustes and «Menú
// principal» pinned at the foot.

type SectionPath =
	| "/carrera"
	| "/carrera/correo"
	| "/carrera/calendario"
	| "/carrera/plantilla"
	| "/carrera/staff"
	| "/carrera/mercado"
	| "/carrera/finanzas"
	| "/carrera/competicion"
	| "/carrera/ranking"
	| "/carrera/historial"
	| "/carrera/trayectoria"
	| "/carrera/noticias"
	| "/carrera/campeones"
	| "/carrera/base-de-datos";

interface Section {
	label:
		| "shell.nav.home"
		| "shell.nav.mail"
		| "shell.nav.club"
		| "shell.nav.calendar"
		| "shell.nav.roster"
		| "shell.nav.staff"
		| "shell.nav.market"
		| "shell.nav.finances"
		| "shell.nav.competition"
		| "shell.nav.ranking"
		| "shell.nav.trajectory"
		| "shell.nav.champions"
		| "shell.nav.database"
		| "shell.nav.training"
		| "shell.nav.news"
		| "shell.nav.history";
	/** The club's section has none: it shows the club's crest. */
	icon?: LucideIcon;
	/** Sections without a screen yet are shown as «Próximamente». */
	to?: SectionPath;
}

const sections: readonly Section[] = [
	{ label: "shell.nav.home", icon: House, to: "/carrera" },
	{ label: "shell.nav.mail", icon: Mail, to: "/carrera/correo" },
	{ label: "shell.nav.club" },
	{
		label: "shell.nav.calendar",
		icon: CalendarDays,
		to: "/carrera/calendario",
	},
	{ label: "shell.nav.roster", icon: Users, to: "/carrera/plantilla" },
	{ label: "shell.nav.staff", icon: UserCog, to: "/carrera/staff" },
	{ label: "shell.nav.market", icon: ArrowLeftRight, to: "/carrera/mercado" },
	{ label: "shell.nav.finances", icon: Wallet, to: "/carrera/finanzas" },
	{ label: "shell.nav.competition", icon: Trophy, to: "/carrera/competicion" },
	{
		label: "shell.nav.ranking",
		icon: ChartNoAxesColumn,
		to: "/carrera/ranking",
	},
	{ label: "shell.nav.champions", icon: Swords, to: "/carrera/campeones" },
	{ label: "shell.nav.database", icon: Database, to: "/carrera/base-de-datos" },
	{ label: "shell.nav.trajectory", icon: Route, to: "/carrera/trayectoria" },
	{ label: "shell.nav.training", icon: Dumbbell },
	{ label: "shell.nav.news", icon: Newspaper, to: "/carrera/noticias" },
	{ label: "shell.nav.history", icon: History, to: "/carrera/historial" },
];

/** Kept across careers and app runs; Ajustes > Datos resets it. */
const expandedSetting = storedSetting(
	"riftlegends.sidebar.expanded",
	(value) => (typeof value === "boolean" ? value : null),
	true,
);

const isSidebarShortcut = (event: KeyboardEvent) =>
	event.altKey &&
	!event.ctrlKey &&
	!event.metaKey &&
	!event.shiftKey &&
	event.key.toLowerCase() === "b";

/** Whether the sidebar is expanded, and Alt+B to toggle it. */
function useExpanded() {
	const expanded = useSyncExternalStore(expandedSetting.subscribe, () =>
		expandedSetting.get(),
	);
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (!isSidebarShortcut(event)) return;
			event.preventDefault();
			if (!event.repeat) expandedSetting.set(!expandedSetting.get());
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);
	return expanded;
}

const icon = { "aria-hidden": true, size: 20, strokeWidth: 1.65 } as const;

/** «Continuar» and the state of the run it starts (plan 14, A1 and A2). */
export interface CareerContinue {
	/** A run is under way: the button is «Parar». */
	readonly running: boolean;
	/** Why the career cannot go on now (A4), or `null`. */
	readonly blocked: string | null;
	/** The user's series waits: «Continuar» opens its pre-series (#816). */
	readonly waiting?: string | null | undefined;
	/** From the click until the run's state is known. */
	readonly busy: boolean;
	/** «Continuar», for the focus a closed dialog leaves without a place. */
	readonly button?: RefObject<HTMLButtonElement | null>;
	readonly onContinue: () => void;
	/** «Un día»: plays only today's series, then stops (#1074). */
	readonly onDay: () => void;
	readonly onStop: () => void;
}

// At 720 px of height the sixteen sections fit without scrolling.
const row =
	"flex h-[clamp(26px,3.7vh,44px)] w-full shrink-0 items-center gap-[11px] whitespace-nowrap text-left font-[550]";

function itemAvailability(
	onClick: (() => void) | undefined,
	label: string,
	note: { id: string; text: string },
) {
	if (onClick) {
		return { heading: undefined, content: label, button: {} };
	}
	return {
		heading: label,
		content: note.text,
		button: {
			"aria-disabled": true,
			"aria-describedby": note.id,
			tabIndex: -1,
		},
	};
}

const inSection = (pathname: string, to: SectionPath) =>
	pathname === to ||
	(to === "/carrera" ? pathname === `${to}/` : pathname.startsWith(`${to}/`));

interface ClubProps {
	team: { id: string; name: string } | null | undefined;
	date: string | undefined;
}

function ClubHeader({
	team,
	date,
	expanded,
	locked,
	openClub,
}: ClubProps & {
	expanded: boolean;
	locked: string | null;
	openClub: (() => void) | undefined;
}) {
	const { t, i18n } = useTranslation();
	const crest = team && (
		<TeamCrest
			id={team.id}
			name={team.name}
			className="h-[38px] w-[38px] shrink-0"
		/>
	);

	const identity = (
		<>
			<span aria-hidden="true">{crest}</span>
			<span className="min-w-0 flex-1">
				<strong className="line-clamp-2 break-words font-bold font-display text-[15px] leading-tight tracking-[-0.02em]">
					{team === null ? t("career.noClub") : team?.name}
				</strong>
				{date && (
					<time
						dateTime={date}
						className="mt-[3px] block text-[12px] text-muted tabular-nums"
					>
						{new Intl.DateTimeFormat(i18n.language, {
							day: "numeric",
							month: "short",
							year: "numeric",
							timeZone: "UTC",
						}).format(new Date(date))}
					</time>
				)}
			</span>
		</>
	);

	return team ? (
		<Tooltip
			side="right"
			content={locked ?? team.name}
			disabled={expanded && !locked}
		>
			<button
				type="button"
				aria-label={team.name}
				disabled={!openClub}
				onClick={openClub}
				className={cn(
					"press flex cursor-default items-center gap-2.5 text-left enabled:cursor-pointer enabled:hover:bg-surface",
					expanded && "min-w-0 flex-1",
				)}
			>
				{expanded ? identity : crest}
			</button>
		</Tooltip>
	) : (
		expanded && identity
	);
}

export function CareerSidebar({
	team,
	date,
	advance,
	mail,
	locked = null,
	onMainMenu,
}: ClubProps & {
	/** How many messages wait for the user's answer. */
	mail: number;
	/** Absent until the career's season is known. */
	advance?: CareerContinue | undefined;
	/** Why the sections are off: the user's series is being played (#816). */
	locked?: string | null;
	onMainMenu: () => void;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const expanded = useExpanded();
	const navId = useId();
	const comingSoonId = useId();
	const blockedId = useId();
	const lockedId = useId();
	const comingSoon = t("shell.comingSoon");
	const toggleLabel = t(
		expanded ? "shell.sidebar.collapse" : "shell.sidebar.expand",
	);
	const ToggleIcon = expanded ? PanelLeftClose : PanelLeftOpen;

	const item = (
		key: string,
		label: string,
		glyph: ReactNode,
		{
			onClick,
			current = false,
			count = 0,
			name = label,
			note = { id: comingSoonId, text: comingSoon },
		}: {
			onClick?: (() => void) | undefined;
			current?: boolean;
			/** What waits in it, next to its name. */
			count?: number;
			/** What is said of it: its label and what waits. */
			name?: string;
			/** Why it is off. */
			note?: { id: string; text: string };
		},
	) => {
		const { heading, content, button } = itemAvailability(onClick, name, note);
		const showComingSoon = !onClick && note.id === comingSoonId;
		return (
			<Tooltip
				key={key}
				disabled={expanded && (onClick !== undefined || showComingSoon)}
				side="right"
				heading={heading}
				content={content}
			>
				<button
					type="button"
					aria-label={name}
					aria-current={current ? "page" : undefined}
					{...button}
					onClick={onClick}
					className={cn(
						"group/item",
						row,
						expanded ? "px-[18px]" : "justify-center",
						onClick
							? "press cursor-pointer text-text hover:bg-surface"
							: "cursor-default text-muted",
						current && "bg-surface text-action",
					)}
				>
					<SectionIcon glyph={glyph} count={count} />
					{expanded && (
						<span className="min-w-0">
							<span className="block text-[14px] leading-[1.15]">{label}</span>
							{showComingSoon && (
								<span className="block font-normal text-[11px] leading-none">
									{comingSoon}
								</span>
							)}
						</span>
					)}
				</button>
			</Tooltip>
		);
	};

	const openClub =
		team && !locked
			? () =>
					void navigate({
						to: "/carrera/equipo/$team",
						params: { team: team.id },
					})
			: undefined;
	const section = ({ label, icon: Icon, to }: Section) => {
		if (label === "shell.nav.club") {
			if (!team) return null;
			const crest = (
				<TeamCrest id={team.id} name={team.name} className="size-5" />
			);
			return item(label, t(label), crest, {
				onClick: openClub,
				current: pathname === `/carrera/equipo/${encodeURIComponent(team.id)}`,
				...(locked && { note: { id: lockedId, text: locked } }),
			});
		}
		return item(label, t(label), Icon && <Icon {...icon} />, {
			onClick: to && !locked ? () => void navigate({ to }) : undefined,
			...(label === "shell.nav.mail" &&
				mail > 0 && {
					count: mail,
					name: `${t(label)}, ${t("career.mail.waiting", { count: mail })}`,
				}),
			...(to && locked && { note: { id: lockedId, text: locked } }),
			current: to !== undefined && inSection(pathname, to),
		});
	};

	return (
		<aside
			aria-label={t("shell.sidebar.label")}
			className={cn(
				"flex h-full shrink-0 flex-col overflow-hidden border-line border-r bg-panel motion-safe:transition-[width] motion-safe:duration-200 motion-safe:ease-lock",
				expanded ? "w-[208px]" : "w-[58px]",
			)}
		>
			<div className="shrink-0 border-line border-b">
				<div
					className={cn(
						"flex min-h-[84px] items-center",
						expanded
							? "gap-2.5 px-3"
							: "flex-col justify-center gap-1.5 px-1.5 py-2",
					)}
				>
					<ClubHeader
						team={team}
						date={date}
						expanded={expanded}
						locked={locked}
						openClub={openClub}
					/>
					<Tooltip
						side="right"
						content={toggleLabel}
						shortcut={t("shell.sidebar.shortcut")}
					>
						<button
							type="button"
							aria-label={toggleLabel}
							aria-controls={navId}
							aria-expanded={expanded}
							aria-keyshortcuts="Alt+B"
							onClick={() => expandedSetting.set(!expanded)}
							className="press grid size-8 shrink-0 cursor-pointer place-items-center rounded-control text-muted hover:bg-surface hover:text-text"
						>
							<ToggleIcon aria-hidden="true" size={18} strokeWidth={1.65} />
						</button>
					</Tooltip>
				</div>
				{advance && (
					<ContinueButton
						advance={advance}
						expanded={expanded}
						blockedId={blockedId}
					/>
				)}
			</div>

			<nav
				id={navId}
				aria-label={t("shell.nav.label")}
				className="flex min-h-0 flex-1 flex-col"
			>
				<span id={comingSoonId} hidden>
					{comingSoon}
				</span>
				{locked && (
					<span id={lockedId} hidden>
						{locked}
					</span>
				)}
				<div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto">
					{sections.map(section)}
				</div>
				{/* Pinned below the sections, always visible (#614). */}
				<div className="flex shrink-0 flex-col border-line border-t">
					{item(
						"settings",
						t("shell.nav.settings"),
						<SlidersHorizontal {...icon} />,
						{
							onClick: () => void navigate({ to: "/ajustes" }),
						},
					)}
					{item("menu", t("menu.title"), <PanelsTopLeft {...icon} />, {
						onClick: onMainMenu,
					})}
				</div>
			</nav>
		</aside>
	);
}

/** How many messages wait, on the corner of the icon; nothing without any. */
const SectionIcon = ({ glyph, count }: { glyph: ReactNode; count: number }) => (
	// The room on the right is the count's: it takes none from the row.
	<span className="relative -mr-3 shrink-0 pr-3">
		{glyph}
		{count > 0 && (
			<span className="absolute -top-1.5 left-[11px] h-[15px] min-w-[15px] rounded-full bg-warn px-[3px] text-center font-bold text-[10.5px] text-on-action tabular-nums leading-[15px] ring-2 ring-panel group-hover/item:ring-surface group-aria-[current=page]/item:ring-surface">
				{count}
			</span>
		)}
	</span>
);

function AdvanceAction({
	label,
	Icon,
	expanded,
	reason,
	blockedId,
	disabled,
	onClick,
	variant,
	expandedClass,
	ref,
}: {
	label: string;
	Icon: LucideIcon;
	expanded: boolean;
	reason: string | null;
	blockedId: string;
	disabled: boolean;
	onClick: () => void;
	variant: "default" | "secondary";
	expandedClass: string;
	ref?: RefObject<HTMLButtonElement | null> | undefined;
}) {
	return (
		<Tooltip
			side="right"
			disabled={expanded && !reason}
			heading={expanded || !reason ? undefined : label}
			content={reason ?? label}
		>
			<Button
				ref={ref}
				variant={variant}
				aria-label={expanded ? undefined : label}
				aria-describedby={reason ? blockedId : undefined}
				disabled={disabled}
				focusableWhenDisabled
				onClick={onClick}
				className={
					expanded ? expandedClass : "size-[42px] justify-self-center p-0"
				}
			>
				{expanded ? (
					label
				) : (
					<Icon aria-hidden="true" size={18} strokeWidth={1.8} />
				)}
			</Button>
		</Tooltip>
	);
}

/**
 * «Continuar», or «Parar» while it plays (A2). Off, it stays focusable and
 * says why in its tooltip and to the screen reader (A4).
 */
function ContinueButton({
	advance,
	expanded,
	blockedId,
}: {
	advance: CareerContinue;
	expanded: boolean;
	blockedId: string;
}) {
	const { t } = useTranslation();
	const { running, blocked, waiting, busy, onContinue, onDay, onStop } =
		advance;
	const label = t(running ? "competition.advance.stop" : "career.continue");
	const off = !running && (blocked !== null || busy);
	const reason = running ? null : (blocked ?? waiting ?? null);
	const Icon = running ? Square : Play;
	// «Un día» is off for the same reasons, and while a run plays (#1074).
	const dayLabel = t("career.oneDay");
	const dayOff = running || off;
	return (
		<div
			className={cn(
				"flex flex-col gap-1 pb-2.5",
				expanded ? "px-3" : "items-center px-1.5",
			)}
		>
			{reason && (
				<span id={blockedId} hidden>
					{reason}
				</span>
			)}
			<AdvanceAction
				ref={advance.button}
				label={label}
				Icon={Icon}
				expanded={expanded}
				reason={reason}
				blockedId={blockedId}
				disabled={off}
				onClick={running ? onStop : onContinue}
				variant={running ? "secondary" : "default"}
				expandedClass="w-full"
			/>
			<AdvanceAction
				label={dayLabel}
				Icon={CalendarPlus}
				expanded={expanded}
				reason={reason}
				blockedId={blockedId}
				disabled={dayOff}
				onClick={onDay}
				variant="secondary"
				expandedClass="w-full py-1 text-[13px]"
			/>
		</div>
	);
}
