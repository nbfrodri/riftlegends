import type { DrawView } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { TeamCrest } from "../../draft/team-crest";
import type { TeamNames } from "../bracket/bracket-card";

// The tiles and destinations of the draw ceremony (#713).

/** A team as a Caja tile: logo or own crest and short name; the full name in the label and tooltip. */
export function TeamTile({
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
			{...(origin && { "data-team": id })}
			{...(last && { "data-last": "" })}
			aria-label={team.name}
			data-tooltip={team.name}
			className={cn(
				"flex h-[clamp(32px,5.4vh,44px)] min-w-0 items-center gap-2 rounded-control border bg-surface px-2.5 text-[14px]",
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

const TITLE = "truncate font-semibold text-[13px] text-muted uppercase";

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
	return (
		<div
			{...(warned?.length && { "data-warn": "" })}
			className={cn(
				"flex min-w-0 flex-col gap-1.5 rounded-control border p-[clamp(8px,1.2vh,12px)]",
				warned?.length ? "border-warn" : "border-line",
			)}
		>
			{kind === "groups" ? (
				<h3 id={heading} className={TITLE}>
					{title}
				</h3>
			) : (
				<p aria-hidden="true" className={TITLE}>
					{title}
				</p>
			)}
			<ul
				{...(kind === "groups"
					? { "aria-labelledby": heading }
					: { "aria-label": seriesLabel })}
				className="flex flex-col gap-1.5"
			>
				{slots.map((team, index) => {
					const names = label(team);
					return team && names ? (
						<TeamTile
							key={team}
							id={team}
							team={names}
							last={team === lastTeam}
						/>
					) : (
						<li
							// biome-ignore lint/suspicious/noArrayIndexKey: empty slots have no other identity
							key={index}
							className="flex h-[clamp(32px,5.4vh,44px)] items-center rounded-control border border-line border-dashed px-2.5 text-[14px] text-muted"
						>
							{emptyText}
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
