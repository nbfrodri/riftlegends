import { ROLES } from "@rift-legends/contracts";
import {
	SearchSelect,
	type SearchSelectGroup,
	type SearchSelectItem,
} from "@rift-legends/ui-kit/components/search-select";
import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { LeagueLogo } from "../assets/league-logo";
import { AttributeRadar } from "../attribute-radar";
import {
	PlayerAttributes,
	PlayerPool,
	PlayerPortrait,
} from "../draft/board/player-card";
import { CountryFlag } from "../draft/country-flag";
import { TeamCrest } from "../draft/team-crest";
import { levelColor, levelOf } from "../level-scale";
import { PlayerAge } from "../player-age";
import { compareSuggestions } from "./compare-suggestions";
import type { DatabasePlayer } from "./database-filters";

export interface OpenPlayer {
	player: DatabasePlayer;
	/** Gets the focus back when the card closes. */
	trigger: HTMLElement | null;
}

type TFunction = ReturnType<typeof useTranslation>["t"];

/** A player in the comparison search: crest, name, team and rating (#858). */
const compareItem = (other: DatabasePlayer): SearchSelectItem => ({
	value: other.id,
	label: other.handle,
	icon: <TeamCrest id={other.team} name={other.teamName} className="size-4" />,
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

/**
 * Who the radar can compare the player with (#858). Before typing, "no one"
 * and the suggested groups; typing searches everyone, own role first.
 */
function compareOptions(
	player: DatabasePlayer,
	players: readonly DatabasePlayer[],
	t: TFunction,
): { suggestions: SearchSelectGroup[]; groups: SearchSelectGroup[] } {
	const { similar, rivals, best } = compareSuggestions(player, players);
	const roles = [player.role, ...ROLES.filter((role) => role !== player.role)];
	const others = players
		.filter((other) => other.id !== player.id)
		.sort((a, b) => a.handle.localeCompare(b.handle));
	const filled = (groups: SearchSelectGroup[]) =>
		groups.filter((group) => group.items.length > 0);
	return {
		suggestions: filled([
			{ items: [{ value: "", label: t("playerRadar.none") }] },
			{ label: t("playerRadar.similar"), items: similar.map(compareItem) },
			{ label: t("playerRadar.rivals"), items: rivals.map(compareItem) },
			{ label: t("playerRadar.best"), items: best.map(compareItem) },
		]),
		groups: filled(
			roles.map((role) => ({
				label: t(`market.role.${role}`),
				items: others.filter((other) => other.role === role).map(compareItem),
			})),
		),
	};
}

/**
 * The player card (U5) as a modal: who the player is, then the attributes by
 * area and the champion pool, with the attribute radar beside them (#858). Escape or a click outside closes it. It takes
 * most of the window and its type scales with it (#544); it scrolls inside
 * only when the content does not fit.
 */
export function PlayerDialog({
	open,
	players,
	championNames,
	onClose,
}: {
	open: OpenPlayer;
	/** Who the radar can compare the player with. */
	players: readonly DatabasePlayer[];
	championNames: ReadonlyMap<string, string>;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const [compareId, setCompareId] = useState("");
	const dialog = useRef<HTMLDialogElement>(null);
	// Only a press that starts and ends on the backdrop closes (not a drag out).
	const pressedBackdrop = useRef(false);
	const close = useRef<HTMLButtonElement>(null);
	const { player, trigger } = open;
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
	const options = useMemo(
		() => compareOptions(player, players, t),
		[player, players, t],
	);
	const compared = players.find((other) => other.id === compareId);
	return (
		<dialog
			ref={dialog}
			aria-label={t("database.card.label", { handle: player.handle })}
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
			className="m-auto h-[min(84dvh,820px)] max-h-none w-[min(90vw,1360px)] max-w-none overflow-y-auto border-action border-t-2 bg-panel p-0 text-text backdrop:bg-black/65"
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
							{player.handle}
							<CountryFlag
								country={player.nationality}
								className="h-[0.42em] w-[0.63em]"
							/>
						</h2>
						<p className="mt-[clamp(10px,2vh,20px)] flex flex-wrap items-center gap-x-[clamp(16px,2vw,32px)] gap-y-1 text-[clamp(14px,2.3vh,20px)] text-muted">
							<span className="inline-flex items-center gap-2 text-text">
								<TeamCrest
									id={player.team}
									name={player.teamName}
									className="size-[1.4em]"
								/>
								<span>{player.teamName}</span>
							</span>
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
							<span className="inline-flex items-center gap-2">
								<GameRoleIcon role={player.role} size={20} />
								{t(`market.role.${player.role}`)}
							</span>
							<PlayerAge birthDate={player.birthDate} withUnit />
							<span>
								{t(
									player.sub
										? "database.status.sub"
										: "database.status.starter",
								)}
							</span>
						</p>
					</div>
					<p className="self-center text-center">
						<span className="block text-[clamp(13px,2vh,17px)] text-muted">
							{t("market.column.rating")}
						</span>
						<span
							className={`block font-bold font-display text-[clamp(44px,9vh,96px)] leading-none tabular-nums ${levelColor[level]}`}
						>
							{player.level}
						</span>
						<span className="sr-only"> {t(`draft.board.level.${level}`)}</span>
					</p>
					<button
						ref={close}
						type="button"
						aria-label={t("database.card.close")}
						onClick={onClose}
						className="press grid size-9 shrink-0 cursor-pointer place-items-center self-start rounded-control text-muted hover:bg-surface hover:text-action"
					>
						<X size={20} aria-hidden />
					</button>
				</header>
				<div className="grid flex-1 grid-cols-[minmax(0,1fr)_clamp(240px,22vw,400px)] gap-[clamp(16px,2vw,36px)]">
					<div className="flex flex-col justify-between gap-[clamp(12px,2.2vh,32px)]">
						<PlayerAttributes
							attributes={player.attributes}
							role={player.role}
							estimated={player.estimated}
							size="dialog"
						/>
						<PlayerPool
							pool={player.pool}
							names={championNames}
							size="dialog"
						/>
					</div>
					{/* The radar takes the height of the attributes and pool beside it,
					    never more, so the card still fits without scrolling (#858). */}
					<div className="relative min-h-[clamp(220px,36vh,420px)]">
						<div className="absolute inset-0 flex flex-col gap-[clamp(4px,1vh,10px)] pt-[clamp(6px,1.1vh,14px)]">
							<div className="flex items-center gap-2 text-[clamp(13px,2vh,17px)]">
								<span aria-hidden="true" className="shrink-0 text-muted">
									{t("playerRadar.compare")}
								</span>
								<SearchSelect
									label={t("playerRadar.compare")}
									searchLabel={t("playerRadar.search")}
									empty={t("database.filters.noMatch")}
									groups={options.groups}
									suggestions={options.suggestions}
									value={compareId}
									onChange={setCompareId}
									className="min-w-0 flex-1"
								/>
							</div>
							<div className="min-h-0 flex-1">
								<AttributeRadar player={player} compare={compared} />
							</div>
						</div>
					</div>
				</div>
			</div>
		</dialog>
	);
}
