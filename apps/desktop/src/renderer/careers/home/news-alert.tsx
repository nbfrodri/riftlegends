import type {
	CareerNews,
	ContentDatabase,
	NewsClass,
} from "@rift-legends/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { PersonFace } from "../../database/card/person-photo";
import { TeamCrest } from "../../draft/team-crest";
import { castOf, useNewsText } from "../news/news-data";
import { useSeenNews } from "../news/seen";
import type { HomeAlert } from "./alerts";

/** The fans and the managers have alerts of their own. */
const TOLD_APART: ReadonlySet<NewsClass> = new Set(["fans", "manager"]);

/**
 * The item of the last week that is about the user (plan 22, U1), until they
 * open the news.
 */
export function useNewsAlerts({
	session,
	news,
	content,
}: {
	session: number;
	news: CareerNews | null | undefined;
	content: ContentDatabase | undefined;
}): HomeAlert[] {
	const navigate = useNavigate();
	const { isSeen } = useSeenNews(session);
	const cast = useMemo(() => castOf(content), [content]);
	const text = useNewsText(cast);
	const item = news?.items.find(({ id }) => id === news.notice);
	if (!news || !item || TOLD_APART.has(item.class) || isSeen(news)) return [];
	const { title, detail } = text(item);
	const who = item.people.find(({ kind }) => kind !== "manager");
	const club = item.values.club ?? item.clubs[0] ?? "";
	return [
		{
			key: "news",
			picture: who ? (
				<span className="relative grid h-[clamp(34px,5vh,50px)] w-[clamp(28px,4.1vh,41px)] place-items-center overflow-hidden bg-surface">
					<PersonFace
						person={cast.person(who.id, club)}
						kind={who.kind === "player" ? "player" : "staff"}
					/>
				</span>
			) : (
				<TeamCrest
					id={club}
					name={cast.teamName(club)}
					className="h-[clamp(26px,3.9vh,40px)] w-[clamp(28px,4.1vh,41px)]"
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
