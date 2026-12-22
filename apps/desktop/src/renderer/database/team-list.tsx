import { type ContentDatabase, ROLES } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { LeagueLogo } from "../assets/league-logo";
import { PlayerStatusIcon } from "../assets/status-icon";
import { PlayerPortrait } from "../draft/board/player-card";
import { TeamCrest } from "../draft/team-crest";
import type { DatabasePlayer } from "./database-filters";
import { StaffProposal, staffProposal } from "./staff-proposals";
import { type Member, type Staff, staffSlots } from "./staff-table";

type Team = ContentDatabase["teams"][number];

/** Starters first, each group in role order. */
const rosterOrder = (a: DatabasePlayer, b: DatabasePlayer) =>
	Number(a.sub) - Number(b.sub) ||
	ROLES.indexOf(a.role) - ROLES.indexOf(b.role);

/** Every team as a card: logo, league and seed, coach and roster (#443). */
export function TeamList({
	teams,
	players,
	onOpen,
	members,
	positions,
	onStaff,
}: {
	teams: readonly Team[];
	members: Member[];
	positions: Staff["positions"] | undefined;
	onStaff: (person: Member, trigger: HTMLElement) => void;
	players: readonly DatabasePlayer[];
	onOpen: (player: DatabasePlayer, trigger: HTMLElement) => void;
}) {
	const { t } = useTranslation();
	return (
		<ul
			aria-label={t("database.teams.label")}
			className="m-0 grid min-h-0 flex-1 list-none auto-rows-min grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-2 overflow-y-auto p-0"
		>
			{teams.map((team) => {
				const roster = players
					.filter((player) => player.team === team.id)
					.sort(rosterOrder);
				const style = t(`draft.personality.${team.coach.personality}.name`);
				const headingId = `database-team-${team.id.replace(/\W/g, "-")}`;
				return (
					<li
						key={team.id}
						aria-labelledby={headingId}
						className="flex flex-col gap-2 bg-panel px-3 py-2.5"
					>
						<div className="flex items-center gap-3">
							<TeamCrest
								id={team.id}
								name={team.name}
								className="size-11 shrink-0"
							/>
							<div className="min-w-0">
								<h2
									id={headingId}
									className="truncate font-bold font-display text-[17px] tracking-heading"
								>
									{team.name}
								</h2>
								<p className="flex items-center gap-1.5 text-[13px] text-muted">
									{team.league && (
										<span aria-hidden="true">
											<LeagueLogo id={team.league} name={team.league} />
										</span>
									)}
									{team.league
										? t("draft.setup.leagueSeed", {
												league: team.league,
												n: team.seed,
											})
										: t("draft.setup.seed", { n: team.seed })}
								</p>
							</div>
						</div>
						<p className="flex items-center gap-2 px-1 text-[13px]">
							<span className="flex w-6 shrink-0 justify-center">
								<PlayerStatusIcon status="coach" size={16} />
							</span>
							{members.some((member) => member.team === team.id) ? (
								<span className="whitespace-nowrap">
									{t("database.team.style", { style })}
								</span>
							) : (
								t("database.team.coach", { name: team.coach.name, style })
							)}
						</p>
						<ul className="m-0 flex list-none flex-col gap-0.5 p-0">
							{roster.map((player) => (
								<li key={player.id}>
									<button
										type="button"
										onClick={(event) => onOpen(player, event.currentTarget)}
										className="press flex w-full cursor-pointer items-center gap-2 rounded-control px-1 py-0.5 text-left text-table hover:bg-surface focus-visible:outline-2 focus-visible:outline-action"
									>
										<PlayerPortrait
											id={player.id}
											handle={player.handle}
											size="h-7 w-6"
										/>
										<GameRoleIcon role={player.role} size={16} />
										<span className="min-w-0 flex-1 truncate font-semibold">
											{player.handle}
										</span>
										{player.sub ? (
											<PlayerStatusIcon
												status="substitute"
												role={player.role}
												size={20}
											/>
										) : (
											<span className="text-[12px] text-muted">
												{t(`market.role.${player.role}`)}
											</span>
										)}
									</button>
								</li>
							))}
						</ul>
						<StaffPosts
							summary
							team={team.id}
							members={members}
							positions={positions}
							onStaff={onStaff}
						/>
					</li>
				);
			})}
		</ul>
	);
}
export function StaffPosts({
	summary = false,
	team,
	members,
	positions,
	onStaff,
}: {
	team: string;
	summary?: boolean;
	members: Member[];
	positions: Staff["positions"] | undefined;
	onStaff: (person: Member, trigger: HTMLElement) => void;
}) {
	const { t } = useTranslation();
	const proposal = staffProposal();
	if (proposal)
		return (
			<StaffProposal
				proposal={proposal}
				compact={summary}
				team={team}
				members={members}
				positions={positions}
				onStaff={onStaff}
			/>
		);
	const posts = positions?.[team];
	const slots = staffSlots(posts, t).filter(([, , id]) => !summary || id);
	if (!slots.length) return null;

	return (
		<dl
			className={
				summary ? "border-line border-t pt-2 text-[13px]" : "text-[13px]"
			}
		>
			{slots.map(([role, label, id]) => {
				const person = id && members.find((m) => m.id === id);
				return (
					<div key={label} className="flex justify-between gap-2 px-1 py-0.5">
						<dt className="shrink-0 text-muted">{label}</dt>
						<dd className="truncate">
							{person ? (
								<button
									type="button"
									className="press cursor-pointer font-semibold hover:text-action"
									onClick={(event) => onStaff(person, event.currentTarget)}
								>
									{person.name}{" "}
									<span className="text-action tabular-nums">
										{person.levels[role]}
									</span>
								</button>
							) : (
								t("staff.empty")
							)}
						</dd>
					</div>
				);
			})}
		</dl>
	);
}
