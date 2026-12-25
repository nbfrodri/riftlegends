import { type CareerClubFans, CONTRACT_VERSION } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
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

type Join = (items: readonly string[]) => string;

function plainTitle(t: Translate, { key, amount }: Reason) {
	if (key === "result") return t("career.fans.reason.inLeague");
	if (key === "squad")
		return t(`career.fans.reason.squad.${amount > 0 ? "up" : "down"}`);
	return t(`career.fans.reason.${key}`);
}

/** «2 titles and 1 final». */
function honoursTitle(
	t: Translate,
	list: Join,
	moved: CareerClubFans["moved"],
) {
	const { titles = [], lostFinals = [] } = moved ?? {};
	const counts = [
		...(titles.length
			? [t("career.fans.titles", { count: titles.length })]
			: []),
		...(lostFinals.length
			? [t("career.fans.finals", { count: lostFinals.length })]
			: []),
	];
	return counts.length ? list(counts) : t("career.fans.reason.titles");
}

/** At either end of the league its place alone says nothing of the change. */
function resultNote(amount: number, { clubs, moved }: CareerClubFans) {
	if (amount > 0) return moved?.placement === clubs.length ? "last" : "up";
	return moved?.placement === 1 ? "top" : "down";
}

/** Why it counted, to who manages the club. */
function noteOf(t: Translate, { key, amount }: Reason, fans: CareerClubFans) {
	if (key === "balance") return undefined;
	if (key === "rivals") return t("career.fans.note.rivals");
	if (key === "titles")
		return t(`career.fans.note.${fans.moved?.titles.length ? key : "finals"}`);
	if (key === "result")
		return t(`career.fans.note.result.${resultNote(amount, fans)}`);
	return t(`career.fans.note.squad.${amount > 0 ? "up" : "down"}`);
}

const wonAndLost = (
	t: Translate,
	events: Join,
	{ titles, lostFinals }: Pick<Moved, "titles" | "lostFinals">,
) => [
	...(titles.length ? [t("career.fans.won", { list: events(titles) })] : []),
	...(lostFinals.length
		? [t("career.fans.lost", { list: events(lostFinals) })]
		: []),
];

/** The places won or lost, or how the fans go if none; `null` before both. */
function changeOf(t: Translate, place: number, moved: CareerClubFans["moved"]) {
	if (!moved) return null;
	const climbed = moved.previousPlace - place;
	if (!climbed) {
		const trend = t(`career.fans.trend.${moved.trend}`);
		const direction = { grows: 1, steady: 0, falls: -1 }[moved.trend];
		return { climbed, direction, shown: trend, spoken: trend };
	}
	const count = Math.abs(climbed);
	return {
		climbed,
		direction: climbed,
		shown: String(count),
		spoken: t(climbed > 0 ? "career.fans.climbed" : "career.fans.dropped", {
			count,
		}),
	};
}

/** What the board asks of each split, and what it did if it changed. */
function askedOf(t: Translate, moved: CareerClubFans["moved"]) {
	if (!moved?.asked) return null;
	const now = objectiveTarget(t, moved.asked.now);
	const before = objectiveTarget(t, moved.asked.before);
	return now === before
		? t("career.fans.asks", { now })
		: t("career.fans.asksNow", { now, before });
}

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

/** `card`: of any club, so it never speaks to who manages it. */
export function useFansText(
	session: number,
	fans: CareerClubFans,
	{ card = false } = {},
) {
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

	const playersOf = (ids: readonly string[]) =>
		ids.flatMap(
			(id) => database?.players.find((player) => player.id === id) ?? [],
		);
	const titleOf = (reason: Reason) => {
		if (reason.key === "titles") return honoursTitle(t, list, moved);
		if (reason.key === "result" && finish)
			return t("career.fans.reason.result", { place: finish });
		if (reason.key === "rivals" && card)
			return t("career.fans.reason.itsRivals");
		return plainTitle(t, reason);
	};
	/** Who is behind it. */
	const whoOf = ({ key }: Reason): string[] => {
		if (!moved) return [];
		if (key === "titles") return wonAndLost(t, events, moved);
		if (key === "rivals")
			return moved.rivals.map((rival) =>
				[clubName(rival.team), ...wonAndLost(t, events, rival)].join(". "),
			);
		const players =
			key === "squad" ? playersOf(moved.squad).map(({ handle }) => handle) : [];
		return players.length ? [list(players)] : [];
	};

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
		// The reasons of the fans add up to theirs, so it is the one to keep.
		const [ofFans = "", ofSponsors = ""] = moneyParts(
			[
				["fans", fans],
				["sponsorship", sponsorship],
			],
			"fans",
		);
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
	const change = changeOf(t, fans.place, moved);
	const climbed = change?.climbed ?? 0;
	const named = { place: place(fans.place), league };
	const placeInLeague = t("career.fans.placeInLeague", named);
	const share = t("career.fans.share", {
		league,
		share: new Intl.NumberFormat(i18n.language, {
			style: "percent",
			maximumFractionDigits: 1,
		}).format(fans.share / 10_000),
	});
	const lines = { reasonLines: reasonLines(), changeLines: changeLines() };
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
		noteOf: (reason: Reason) => noteOf(t, reason, fans),
		whoOf,
		...lines,
		asked: askedOf(t, moved),
		exact: (amount: number) => withSign(amount, money(Math.abs(amount))),
		signed: (amount: number) => withSign(amount, short(Math.abs(amount))),
		/** Everything the picture and its tooltip show. */
		spoken: [
			placeInLeague,
			...(change ? [change.spoken] : []),
			share,
			...[...lines.reasonLines, ...lines.changeLines].map(
				({ label, text }) => `${label}: ${text}`,
			),
		].join(". "),
	};
}
export type FansText = ReturnType<typeof useFansText>;
