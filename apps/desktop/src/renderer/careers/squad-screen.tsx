import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useActiveSeason } from "../competition/active-season";
import { TeamRoster } from "../competition/team/team-roster";
import { CoreErrorMessage, useCoreQuery } from "../core";
import { BrowseSessionProvider, SeriesContentProvider } from "../draft/session";
import { SquadContracts } from "./squad-contracts";

type View = "team" | "contracts";

/** The view to open on: the mail opens the contracts (#2123). */
interface SquadSearch {
	readonly view?: "contracts" | undefined;
}
export const parseSquadSearch = ({
	view,
}: Record<string, unknown>): SquadSearch => ({
	view: view === "contracts" ? view : undefined,
});

export function SquadScreen({ view: first }: SquadSearch) {
	const { t } = useTranslation();
	const { mine, data } = useActiveSeason();
	const [view, setView] = useState<View>(first ?? "team");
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
	return (
		<SeriesContentProvider sessionId={sessionId}>
			<TeamRoster profile={profile.data} sessionId={sessionId} squad />
		</SeriesContentProvider>
	);
}
