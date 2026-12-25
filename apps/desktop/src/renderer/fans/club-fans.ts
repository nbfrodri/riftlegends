import { type CareerClubFans, CONTRACT_VERSION } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { objectiveTarget } from "../careers/objective-text";
import { competitionName } from "../competition/names";
import { useContentDatabase } from "../competition/season";
import { useCoreQuery } from "../core";
import { useMoney } from "../money";

// The fans of a club and why they moved, in words (plan 30, U1; #2018): what
// Finances, the meeting, Inicio and the card of a club say alike.

export type Moved = NonNullable<CareerClubFans["moved"]>;
export type Reason = Moved["reasons"][number];

/** The shared rule of `career.clubFans` says which facts change it. */
export const useClubFans = (
	sessionId: number,
	team: string | undefined,
	enabled = true,
) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.clubFans",
			sessionId,
			params: { team: team ?? "" },
		},
		{ affectedBy: () => false, enabled: enabled && team !== undefined },
	);

export const toneOf = (amount: number) =>
	amount > 0 ? "text-good" : amount < 0 ? "text-bad" : "text-muted";
export const withSign = (amount: number, text: string) =>
	`${amount > 0 ? "+" : amount < 0 ? "−" : ""}${text}`;

/** While they are being read. */
export const NO_FANS: CareerClubFans = {
	season: 0,
	team: "",
	preseason: false,
	league: "",
	place: 1,
	share: 0,
	income: 0,
	clubs: [],
	moved: null,
};

export function useFansText(session: number, fans: CareerClubFans) {
	const { t, i18n } = useTranslation();
	const { money, short, moneyParts } = useMoney();
	const { data: database } = useContentDatabase(session);
	const { moved } = fans;
	const list = (items: readonly string[]) =>
		new Intl.ListFormat(i18n.language).format(items);
	const league = competitionName(t, fans.league);
	const place = (n: number) =>
		t("career.fans.place", { count: n, ordinal: true });
	const clubName = (id: string) =>
		database?.teams.find((team) => team.id === id)?.name ?? id;
	const events = (ids: readonly string[]) =>
		list(ids.map((id) => competitionName(t, id)));
	const finish =
		moved?.placement &&
		t("career.fans.finish", { count: moved.placement, ordinal: true });

	const titleOf = ({ key, amount }: Reason) => {
		if (key === "result")
			return finish
				? t("career.fans.reason.result", { place: finish })
				: t("career.fans.reason.inLeague");
		if (key === "squad")
			return t(`career.fans.reason.squad.${amount > 0 ? "up" : "down"}`);
		if (key !== "titles") return t(`career.fans.reason.${key}`);
		const { titles = [], lostFinals = [] } = moved ?? {};
		const counts = [
			titles.length && t("career.fans.titles", { count: titles.length }),
			lostFinals.length &&
				t("career.fans.finals", { count: lostFinals.length }),
		].filter((count) => count !== 0);
		return counts.length ? list(counts) : t("career.fans.reason.titles");
	};
	/** Why it counted, to who manages the club. */
	const noteOf = ({ key, amount }: Reason) => {
		if (key === "titles" || key === "rivals")
			return t(`career.fans.note.${key}`);
		if (key === "balance") return undefined;
		const way = amount > 0 ? "up" : "down";
		if (key === "result" && way === "down" && moved?.placement === 1)
			return t("career.fans.note.result.top");
		return t(`career.fans.note.${key}.${way}`);
	};
	/** Who is behind it. */
	const whoOf = ({ key }: Reason): string[] => {
		if (!moved) return [];
		if (key === "titles")
			return [
				...(moved.titles.length
					? [t("career.fans.won", { list: events(moved.titles) })]
					: []),
				...(moved.lostFinals.length
					? [t("career.fans.lost", { list: events(moved.lostFinals) })]
					: []),
			];
		if (key === "rivals")
			return [...new Set(moved.rivals.map(({ team }) => team))].map((club) =>
				t("career.fans.wonBy", {
					club: clubName(club),
					list: events(
						moved.rivals
							.filter(({ team }) => team === club)
							.map(({ competition }) => competition),
					),
				}),
			);
		if (key !== "squad") return [];
		const players = playersOf(moved.squad).map(({ handle }) => handle);
		return players.length ? [list(players)] : [];
	};
	const playersOf = (ids: readonly string[]) =>
		ids.flatMap(
			(id) => database?.players.find((player) => player.id === id) ?? [],
		);

	/** Every reason in whole money, which adds up to what the fans changed. */
	const reasonLines = () => {
		const reasons = moved?.reasons ?? [];
		const amounts = moneyParts(
			reasons.map((reason) => [reason, reason.amount] as const),
		);
		return reasons.map((reason, i) => ({
			key: reason.key as string,
			label: titleOf(reason),
			amount: reason.amount,
			text: withSign(reason.amount, amounts[i] ?? ""),
		}));
	};
	/** What fans and sponsors bring in more than last year, or less. */
	const changeLines = () => {
		if (!moved) return [];
		const { fans, sponsorship } = moved.change;
		const [ofFans = "", ofSponsors = ""] = moneyParts([
			["fans", fans],
			["sponsorship", sponsorship],
		]);
		return [
			{
				key: "fans",
				label: t("career.fans.fromFans"),
				amount: fans,
				text: withSign(fans, ofFans),
			},
			{
				key: "sponsorship",
				label: t("career.fans.fromSponsors"),
				amount: sponsorship,
				text: withSign(sponsorship, ofSponsors),
			},
		];
	};
	const climbed = moved ? moved.previousPlace - fans.place : 0;
	/** The places won or lost, or how the fans go if none; `null` before both. */
	const change = moved && {
		direction: climbed || { grows: 1, steady: 0, falls: -1 }[moved.trend],
		shown: climbed
			? String(Math.abs(climbed))
			: t(`career.fans.trend.${moved.trend}`),
		spoken: climbed
			? t(climbed > 0 ? "career.fans.climbed" : "career.fans.dropped", {
					count: Math.abs(climbed),
				})
			: t(`career.fans.trend.${moved.trend}`),
	};
	const named = { place: place(fans.place), league };
	const placeInLeague = t("career.fans.placeInLeague", named);
	const share = t("career.fans.share", {
		league,
		share: new Intl.NumberFormat(i18n.language, {
			style: "percent",
			maximumFractionDigits: 1,
		}).format(fans.share / 10_000),
	});
	const says = (lines: ReturnType<typeof reasonLines>) =>
		lines.map(({ label, text }) => `${label}: ${text}`);
	return {
		league,
		big: t("career.fans.big", { count: fans.place, ordinal: true }),
		placeInLeague,
		/** «From 2nd to 3rd in fans in the LCK», or where it stays. */
		move:
			moved && climbed
				? t("career.fans.from", {
						...named,
						before: place(moved.previousPlace),
					})
				: placeInLeague,
		news: t(climbed > 0 ? "career.fans.up" : "career.fans.down", named),
		change,
		climbed,
		share,
		finish,
		clubName,
		playersOf,
		titleOf,
		noteOf,
		whoOf,
		reasonLines,
		changeLines,
		/** What the board asks of each split, and what it did if it changed. */
		asked:
			moved?.asked &&
			(moved.asked.now === moved.asked.before
				? t("career.fans.asks", { now: objectiveTarget(t, moved.asked.now) })
				: t("career.fans.asksNow", {
						now: objectiveTarget(t, moved.asked.now),
						before: objectiveTarget(t, moved.asked.before),
					})),
		exact: (amount: number) => withSign(amount, money(Math.abs(amount))),
		signed: (amount: number) => withSign(amount, short(Math.abs(amount))),
		/** Everything the picture and its tooltip show. */
		spoken: [
			placeInLeague,
			...(change ? [change.spoken] : []),
			share,
			...says(reasonLines()),
			...says(changeLines()),
		].join(". "),
	};
}
export type FansText = ReturnType<typeof useFansText>;
