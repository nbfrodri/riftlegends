import type {
	CareerNews,
	ContentDatabase,
	OpenDilemma,
} from "@rift-legends/contracts";
import { dilemmaName } from "@rift-legends/i18n";
import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { type CardKind, PersonFace } from "../../database/card/person-photo";
import { TeamCrest } from "../../draft/team-crest";
import { isForNews, useDeadline } from "../decision/decision";
import { type Cast, castOf, useNewsText } from "../news/news-data";
import { useSeenNews } from "../news/seen";
import type { HomeAlert } from "./alerts";

/** Whom it is about, or the club. */
function Picture({
	cast,
	club,
	who,
	kind = who !== undefined && cast.isStaff(who) ? "staff" : "player",
}: {
	cast: Cast;
	club: string;
	who: string | undefined;
	kind?: CardKind;
}) {
	if (who === undefined)
		return (
			<TeamCrest
				id={club}
				name={cast.teamName(club)}
				className="h-[clamp(26px,3.9vh,40px)] w-[clamp(28px,4.1vh,41px)]"
			/>
		);
	return (
		<span className="relative grid h-[clamp(34px,5vh,50px)] w-[clamp(28px,4.1vh,41px)] place-items-center overflow-hidden bg-surface">
			<PersonFace person={cast.person(who, club)} kind={kind} />
		</span>
	);
}

/**
 * The item of the last week that is about the user (plan 22, U1), until they
 * open the news. A decision that waits there takes its place (plan 55).
 */
export function useNewsAlerts({
	session,
	news,
	question,
	content,
}: {
	session: number;
	news: CareerNews | null | undefined;
	/** The decision that waits for an answer, if any. */
	question: OpenDilemma | null | undefined;
	content: ContentDatabase | undefined;
}): HomeAlert[] {
	const navigate = useNavigate();
	const { isSeen } = useSeenNews(session);
	const cast = useMemo(() => castOf(content), [content]);
	const text = useNewsText(cast);
	const { t } = useTranslation();
	const deadline = useDeadline();
	if (question && isForNews(question)) {
		const { situation, team, about } = question;
		return [
			{
				key: "decision",
				picture: <Picture cast={cast} club={team} who={about[0]} />,
				text: dilemmaName(t, situation),
				until: deadline(question),
				open: () => void navigate({ to: "/carrera/noticias" }),
			},
		];
	}
	const item = news?.items.find(({ id }) => id === news.notice);
	if (!news || !item || isSeen(news)) return [];
	const { title, detail } = text(item);
	const who = item.people.find(({ kind }) => kind !== "manager");
	const club = item.values.club ?? item.clubs[0] ?? "";
	return [
		{
			key: "news",
			picture: (
				<Picture
					cast={cast}
					club={club}
					who={who?.id}
					kind={who?.kind === "player" ? "player" : "staff"}
				/>
			),
			text: title,
			detail: detail ?? undefined,
			open: () =>
				void navigate({
					to: "/carrera/noticias",
					search: { story: item.id },
				}),
		},
	];
}
