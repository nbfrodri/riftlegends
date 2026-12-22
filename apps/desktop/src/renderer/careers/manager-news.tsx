import {
	type CareerManagerNews,
	CONTRACT_VERSION,
} from "@rift-legends/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useTeamNames } from "../competition/season";
import { useCoreQuery } from "../core";
import { TeamCrest } from "../draft/team-crest";

// The sackings and takeovers of the league and of the user's former clubs
// (plan 52, V3; #1762), in one notice next to the title of Inicio until the
// user plays again. Each opens the page of its club.

type News = CareerManagerNews[number];

export function useManagerNews(sessionId: number) {
	return useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "career.managerNews", sessionId, params: {} },
		{ affectedBy: () => false },
	);
}

export function ManagerNews({ session }: { session: number }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const teamName = useTeamNames(session);
	const news = useManagerNews(session).data ?? [];
	if (!news.length) return null;
	const text = ({ team, sacked, hired }: News) => {
		const club = teamName(team);
		if (sacked && hired)
			return t("career.managerNews.replaced", {
				club,
				sacked: sacked.nick,
				hired: hired.nick,
			});
		if (hired)
			return t("career.managerNews.hired", { club, hired: hired.nick });
		// One that has retired since is no longer known by name.
		return sacked
			? t("career.managerNews.sacked", { club, sacked: sacked.nick })
			: t("career.managerNews.vacant", { club });
	};
	return (
		<div
			role="status"
			className="min-w-0 max-w-[560px] overflow-hidden rounded-control border border-line bg-panel text-[14px] leading-tight"
		>
			<ul
				aria-label={t("career.managerNews.title")}
				className="scroll-edge max-h-[92px]"
			>
				{news.map((change) => (
					<li key={change.team}>
						<button
							type="button"
							className="press flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-action focus-visible:-outline-offset-2"
							onClick={() =>
								void navigate({
									to: "/carrera/equipo/$team",
									params: { team: change.team },
								})
							}
						>
							<span aria-hidden="true" className="shrink-0">
								<TeamCrest
									id={change.team}
									name={teamName(change.team)}
									className="h-5 w-7"
								/>
							</span>
							<span>
								{text(change)}
								{change.former && (
									<>
										{" "}
										<span className="block text-[12px] text-muted">
											{t("career.managerNews.former")}
										</span>
									</>
								)}
							</span>
						</button>
					</li>
				))}
			</ul>
		</div>
	);
}
