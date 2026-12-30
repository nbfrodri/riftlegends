import type { DrawView } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { CircleCheck } from "lucide-react";
import { useId } from "react";
import { TeamCrest } from "../../draft/team-crest";
import type { TeamNames } from "../bracket/bracket-card";

// The pots, tiles and destinations of the draw ceremony (#713, #742).

const TILE_H = "clamp(28px,4.6vh,38px)";
const TILE = "h-[clamp(28px,4.6vh,38px)] text-[clamp(12px,1.9vh,14px)]";

/** A team as a Caja tile: logo or own crest and short name; the full name in the label and tooltip. */
function TeamTile({
	id,
	team,
	origin = false,
	last = false,
	className,
}: {
	id: string;
	team: TeamNames;
	origin?: boolean;
	last?: boolean;
	className?: string;
}) {
	return (
		<li
			{...(origin ? { "data-team": id } : { "data-placed": id })}
			{...(last && { "data-last": "" })}
			aria-label={team.name}
			data-tooltip={team.name}
			className={cn(
				"flex min-w-0 items-center gap-2 rounded-control border bg-surface px-2",
				TILE,
				last ? "border-action" : "border-line",
				className,
			)}
		>
			<TeamCrest id={id} name={team.name} className="size-5 shrink-0" />
			<span aria-hidden="true" className="min-w-0 truncate font-semibold">
				{team.short ?? team.name}
			</span>
		</li>
	);
}

const TITLE =
	"truncate font-semibold text-[clamp(11px,1.7vh,13px)] text-muted uppercase";

/**
 * A pot or tier with the teams still in it; the one the next ball comes from
 * is filled. It keeps the rows of its full size, so the dialog never moves.
 */
export function OriginPot({
	title,
	size,
	teams,
	active,
	emptyText,
}: {
	title: string;
	/** Teams the pot starts with. */
	size: number;
	teams: readonly { id: string; team: TeamNames }[];
	active: boolean;
	emptyText: string;
}) {
	const heading = `${useId()}-origin`;
	return (
		<div
			data-origin=""
			{...(active && { "data-active": "" })}
			className={cn(
				"flex flex-col gap-1.5 rounded-control border p-[clamp(6px,1.1vh,10px)]",
				active ? "border-action bg-surface" : "border-line",
			)}
		>
			<h3 id={heading} className={cn(TITLE, active && "text-text")}>
				{title}
			</h3>
			<ul
				aria-labelledby={heading}
				className="grid grid-cols-2 gap-1.5"
				style={{
					gridTemplateRows: `repeat(${Math.ceil(size / 2)}, ${TILE_H})`,
				}}
			>
				{teams.map(({ id, team }) => (
					<TeamTile key={id} id={id} team={team} origin />
				))}
				{teams.length === 0 && (
					<li className={cn("col-span-2 flex items-center text-muted", TILE)}>
						<CircleCheck
							role="img"
							aria-label={emptyText}
							className="size-5 text-good"
						/>
					</li>
				)}
			</ul>
		</div>
	);
}

export function Destination({
	kind,
	title,
	slots,
	label,
	emptyText,
	seriesLabel,
	lastTeam,
	warned,
	reasons,
}: {
	kind: DrawView["kind"];
	title: string;
	slots: readonly (string | null)[];
	label: (team: string | null) => TeamNames | undefined;
	emptyText: string;
	seriesLabel: string;
	lastTeam: string | undefined;
	warned: readonly string[] | undefined;
	reasons: readonly string[];
}) {
	const heading = `${useId()}-destination`;
	const pairs = kind === "pairs";
	return (
		<div
			{...(warned?.length && { "data-warn": "" })}
			className={cn(
				"flex min-w-0 flex-col gap-1.5 rounded-control border p-[clamp(6px,1.1vh,10px)]",
				warned?.length ? "border-warn" : "border-line",
			)}
		>
			{pairs ? (
				<p aria-hidden="true" className={TITLE}>
					{title}
				</p>
			) : (
				<h3 id={heading} className={TITLE}>
					{title}
				</h3>
			)}
			<ul
				{...(pairs
					? { "aria-label": seriesLabel }
					: { "aria-labelledby": heading })}
				className={cn("flex gap-1.5", pairs ? "flex-row" : "flex-col")}
			>
				{slots.map((team, index) => {
					const names = label(team);
					return team && names ? (
						<TeamTile
							key={team}
							id={team}
							team={names}
							last={team === lastTeam}
							className={cn(pairs && "flex-1")}
						/>
					) : (
						<li
							// biome-ignore lint/suspicious/noArrayIndexKey: empty slots have no other identity
							key={index}
							className={cn(
								"flex min-w-0 items-center rounded-control border border-line border-dashed px-2 text-muted",
								TILE,
								pairs && "flex-1",
							)}
						>
							<span className="truncate">{emptyText}</span>
						</li>
					);
				})}
			</ul>
			{reasons.map((reason) => (
				<p key={reason} className="text-[13px] text-warn">
					{reason}
				</p>
			))}
		</div>
	);
}
