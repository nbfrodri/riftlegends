import {
	SearchSelect,
	type SearchSelectGroup,
	type SearchSelectItem,
} from "@rift-legends/ui-kit/components/search-select";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import { PlayerPortrait } from "../draft/board/player-card";
import { CountryFlag } from "../draft/country-flag";
import { TeamCrest } from "../draft/team-crest";
import { levelColor, levelOf } from "../level-scale";
import { PlayerAge } from "../player-age";
import type { DatabasePlayer } from "./database-filters";
import { CARD_COLUMNS, STATS_COLUMNS } from "./player-stats";
export type Person = Pick<
	DatabasePlayer,
	| "id"
	| "handle"
	| "nationality"
	| "team"
	| "teamName"
	| "league"
	| "birthDate"
	| "level"
>;
/** A player in the comparison search: crest, name, team and rating (#858). */
export const compareItem = (other: Person): SearchSelectItem => ({
	value: other.id,
	label: other.handle,
	icon: other.team && (
		<TeamCrest id={other.team} name={other.teamName} className="size-4" />
	),
	detail: (
		<>
			{other.teamName}{" "}
			<span
				className={`font-semibold tabular-nums ${levelColor[levelOf(other.level)]}`}
			>
				{other.level}
			</span>
		</>
	),
});

function PlayerTeam({ player }: { player: Person }) {
	const { t } = useTranslation();
	return (
		<span className="inline-flex items-center gap-2 text-text">
			{player.team && (
				<TeamCrest
					id={player.team}
					name={player.teamName}
					className="size-[1.4em]"
				/>
			)}
			<span>{player.teamName || t("status.freeAgent")}</span>
		</span>
	);
}

export function PersonDialog({
	player,
	name,
	trigger,
	label,
	closeLabel,
	searchLabel,
	role,
	details,
	rows,
	standing,
	controls,
	options,
	compareId,
	setCompareId,
	stats,
	children,
	radar,
	onClose,
}: {
	player: Person;
	name?: ReactNode;
	trigger: HTMLElement | null;
	label: string;
	closeLabel: string;
	searchLabel: string;
	/** What the person does, on the line of their data. */
	role?: ReactNode;
	details: ReactNode;
	/** Rows of their own under the data: a player's positions (plan 50) and honours (plan 27). */
	rows?: ReactNode;
	/** Under their level: how popular a player is in a career (plan 16). */
	standing?: ReactNode;
	controls?: ReactNode;
	options: { groups: SearchSelectGroup[]; suggestions?: SearchSelectGroup[] };
	compareId: string;
	setCompareId: (value: string) => void;
	stats?: ReactNode;
	children: ReactNode;
	radar: ReactNode;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const dialog = useRef<HTMLDialogElement>(null);
	// Only a press that starts and ends on the backdrop closes (not a drag out).
	const pressedBackdrop = useRef(false);
	const close = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		const current = dialog.current;
		current?.showModal();
		// Escape reaches the dialog from inside it.
		close.current?.focus({ preventScroll: true });
		return () => {
			current?.close();
			trigger?.focus({ preventScroll: true });
		};
	}, [trigger]);
	const level = levelOf(player.level);
	return (
		<dialog
			ref={dialog}
			aria-label={label}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onPointerDown={(event) => {
				pressedBackdrop.current = event.target === event.currentTarget;
			}}
			onClick={(event) => {
				if (pressedBackdrop.current && event.target === event.currentTarget)
					onClose();
			}}
			onKeyDown={(event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					onClose();
				}
			}}
			className="m-auto h-[min(84dvh,820px)] max-h-none w-[min(90vw,1360px)] max-w-none overflow-y-auto border border-line bg-panel p-0 text-text backdrop:bg-black/65"
		>
			<div className="flex min-h-full flex-col justify-between gap-[clamp(12px,2.2vh,32px)] px-[clamp(18px,2.4vw,44px)] py-[clamp(16px,3vh,36px)]">
				<header className="flex items-center gap-[clamp(16px,2vw,32px)]">
					<PlayerPortrait
						id={player.id}
						handle={player.handle}
						size="h-[clamp(112px,19vh,220px)] w-[clamp(90px,15.2vh,176px)]"
					/>
					<div className="min-w-0 flex-1">
						<h2 className="flex items-baseline gap-[0.3em] font-bold font-display text-[clamp(30px,6vh,64px)] leading-none tracking-heading">
							{name ?? player.handle}
							<CountryFlag
								country={player.nationality}
								className="h-[0.42em] w-[0.63em]"
							/>
						</h2>
						<p className="mt-[clamp(10px,2vh,20px)] flex flex-wrap items-center gap-x-[clamp(16px,2vw,32px)] gap-y-1 text-[clamp(14px,2.3vh,20px)] text-muted">
							<PlayerTeam player={player} />
							{player.league && (
								<span className="inline-flex items-center gap-2">
									<span aria-hidden="true" className="inline-flex">
										<LeagueLogo
											id={player.league}
											name={player.league}
											className="size-[1.25em]"
										/>
									</span>
									{player.league}
								</span>
							)}
							{role}
							<PlayerAge birthDate={player.birthDate} withUnit />
							{details}
						</p>
						{rows}
					</div>
					<div className="grid justify-items-center gap-[clamp(4px,0.9vh,10px)] self-center">
						<p className="text-center">
							<span className="block text-[clamp(13px,2vh,17px)] text-muted">
								{t("market.column.rating")}
							</span>
							<span
								className={`block font-bold font-display text-[clamp(44px,9vh,96px)] leading-none tabular-nums ${levelColor[level]}`}
							>
								{player.level}
							</span>
							<span className="sr-only">
								{" "}
								{t(`draft.board.level.${level}`)}
							</span>
						</p>
						{standing}
					</div>
					<button
						ref={close}
						type="button"
						aria-label={closeLabel}
						onClick={onClose}
						className="press grid size-9 shrink-0 cursor-pointer place-items-center self-start rounded-control text-muted hover:bg-surface hover:text-action"
					>
						<X size={20} aria-hidden />
					</button>
				</header>
				{/* "Compare with" has a row of its own, above the stats and over the radar's column (#1076). */}
				<div
					className={`-mb-[clamp(4px,1vh,16px)] ${stats ? STATS_COLUMNS : CARD_COLUMNS}`}
				>
					{controls}
					<div className="col-start-2 flex items-center gap-2 text-[clamp(13px,2vh,17px)]">
						<span aria-hidden="true" className="shrink-0 text-muted">
							{t("playerRadar.compare")}
						</span>
						<SearchSelect
							label={t("playerRadar.compare")}
							searchLabel={searchLabel}
							empty={t("database.filters.noMatch")}
							groups={options.groups}
							suggestions={options.suggestions}
							value={compareId}
							onChange={setCompareId}
							className="min-w-0 flex-1"
						/>
					</div>
				</div>
				{stats ?? (
					<div className={`flex-1 ${CARD_COLUMNS}`}>
						<div className="flex flex-col justify-between gap-[clamp(12px,2.2vh,32px)]">
							{children}
						</div>
						{/* The radar takes the height of the attributes and pool beside it,
					    never more, so the card still fits without scrolling (#858). */}
						<div className="relative min-h-[clamp(220px,36vh,420px)]">
							<div className="absolute inset-0">{radar}</div>
						</div>
					</div>
				)}
			</div>
		</dialog>
	);
}
