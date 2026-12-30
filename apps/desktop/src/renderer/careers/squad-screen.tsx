import { CONTRACT_VERSION, ROLES, type Role } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { useActiveSeason } from "../competition/active-season";
import { TeamRoster } from "../competition/team/team-roster";
import { CoreErrorMessage, useCoreQuery } from "../core";
import { BrowseSessionProvider, SeriesContentProvider } from "../draft/session";
import { SquadContracts } from "./squad-contracts";

type View = "team" | "contracts";

export const parseSquadSearch = ({
	view,
}: Record<string, unknown>): { view?: View | undefined } => ({
	view: view === "contracts" ? view : undefined,
});

export function SquadScreen({ first = "team" }: { first?: View | undefined }) {
	const { t } = useTranslation();
	const { mine, data } = useActiveSeason();
	const [view, setView] = useState<View>(first);
	const title = useRef<HTMLHeadingElement>(null);
	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			{/* As tall as the title: the views stick out into the gaps. */}
			<header className="flex h-[clamp(24px,2.1vw,40px)] shrink-0 items-center justify-between gap-4">
				<h1
					ref={title}
					tabIndex={-1}
					className="font-bold font-display text-[clamp(24px,2.1vw,40px)] uppercase leading-none tracking-heading outline-none"
				>
					{t("shell.nav.roster")}
				</h1>
				{mine && (
					<SegmentedControl
						className="text-[14px]"
						label={t("career.squad.view")}
						value={view}
						onChange={setView}
						options={[
							{ value: "team", label: t("career.squad.team") },
							{ value: "contracts", label: t("career.squad.contracts") },
						]}
					/>
				)}
			</header>
			{!mine || !data ? (
				<p>{t("career.squad.noTeam")}</p>
			) : view === "team" ? (
				<Squad key={mine} team={mine} sessionId={data.sessionId} />
			) : (
				<BrowseSessionProvider>
					<SquadContracts
						key={mine}
						team={mine}
						session={data.sessionId}
						fallback={title}
					/>
				</BrowseSessionProvider>
			)}
		</section>
	);
}

function Squad({ team, sessionId }: { team: string; sessionId: number }) {
	const { t } = useTranslation();
	const profile = useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "team.profile", sessionId, params: { team } },
		{ affectedBy: () => false },
	);
	if (profile.error) return <CoreErrorMessage error={profile.error} />;
	if (!profile.data) return <p role="status">{t("draft.loading")}</p>;
	const played = new Set(profile.data.players.map(({ role }) => role));
	const vacant = ROLES.filter((role) => !played.has(role));
	return (
		<SeriesContentProvider sessionId={sessionId}>
			{vacant.length > 0 && <Vacant roles={vacant} />}
			<TeamRoster profile={profile.data} sessionId={sessionId} squad />
		</SeriesContentProvider>
	);
}

/** The positions with nobody, each with the way to have someone look for one. */
function Vacant({ roles }: { roles: readonly Role[] }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	return (
		<ul className="grid shrink-0 gap-1.5">
			{roles.map((role) => {
				const name = t(`market.role.${role}`);
				return (
					<li
						key={role}
						className="flex items-center gap-3 border border-bad border-dashed px-3 py-2"
					>
						<GameRoleIcon role={role} size={24} />
						<b className="flex-1 font-semibold text-[16px]">
							{t("career.squad.vacant", { role: name })}
						</b>
						<Button
							aria-label={t("market.search.orderFor", { role: name })}
							onClick={() =>
								void navigate({
									to: "/carrera/mercado",
									search: { view: "searches", role },
								})
							}
							className="px-3 py-1.5 text-[14px]"
						>
							{t("market.search.order")}
						</Button>
					</li>
				);
			})}
		</ul>
	);
}
