import type { KeptMessage, NewsItem } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { competitionName } from "../../competition/names";
import { useMoney } from "../../money";
import { capitalize, objectiveGoal, verdictName } from "../objective-text";
import { isCrowd, type Letter, someone } from "./letter";
import type { MailContext } from "./waiting-letters";

// What each message to read says (plan 56, G1): who, what and how it ended.

type MessageOf<K extends KeptMessage["kind"]> = Extract<
	KeptMessage,
	{ kind: K }
>;
type Said = Omit<Letter, "team">;

/** What went as the other side wanted, or did not; the rest ended by itself. */
const ENDS_WELL: Readonly<Record<string, boolean>> = {
	sold: true,
	signed: true,
	met: true,
	accepted: true,
	refused: false,
	declined: false,
};
const endsWell = (outcome: string) => ENDS_WELL[outcome] ?? null;

export function useKeptLetters({ cast, links, home }: MailContext) {
	const { t, i18n } = useTranslation();
	const { money, short } = useMoney();
	const { teamName, nameOf } = cast;
	/** None for someone or a club the career no longer has. */
	const tellsMore = (link: NewsItem["link"]) => {
		const open = links.openerOf(link);
		return (
			open && { action: { label: t(`career.news.open.${link.to}`), open } }
		);
	};
	/** Only of the club of today. */
	const ofMine = (team: string | null, label: string, open: () => void) =>
		team === home.team && { action: { label, open } };

	function offers({ player, offers: all, team }: MessageOf<"offers">): Said {
		const [first] = all;
		const count = all.length;
		const words = {
			club: teamName(first?.club ?? ""),
			player: nameOf(player),
			count,
		};
		return {
			title: t("career.mail.wanted", words),
			people: [someone(cast, team)(player)],
			clubs: all.map(({ club, fee }) => ({
				club,
				...(count > 1 && { amount: short(fee) }),
			})),
			...(first && {
				...(count === 1 && {
					figure: {
						value: short(first.fee),
						what: t("career.mail.what.transfer"),
					},
				}),
				outcome: {
					ok: endsWell(first.outcome),
					text: t(`career.mail.ended.offers.${first.outcome}`),
				},
			}),
			...tellsMore({ to: "player", player }),
		};
	}

	function talks(message: MessageOf<"talks">): Said {
		const { club, fee, salary, outcome, team } = message;
		const isPlayer = "player" in message;
		const id = isPlayer ? message.player : message.staff;
		const signed = outcome === "signed";
		const isRenewal = club !== null && club === team;
		const title = () => {
			if (!signed) return t("career.mail.yourOffer", { player: nameOf(id) });
			return isRenewal
				? t("career.mail.renewed", { player: nameOf(id) })
				: t("career.mail.signed", {
						player: nameOf(id),
						club: teamName(team ?? ""),
					});
		};
		return {
			title: title(),
			detail:
				fee > 0
					? t("career.mail.offeredFee", { amount: short(fee) })
					: undefined,
			people: [someone(cast, signed ? team : club)(id)],
			clubs: club === null || isRenewal ? [] : [{ club }],
			figure: { value: money(salary), what: t("career.mail.what.salary") },
			outcome: {
				ok: endsWell(outcome),
				text: t(`career.mail.ended.talks.${outcome}`),
			},
			...tellsMore(
				isPlayer
					? { to: "player", player: message.player }
					: { to: "staff", staff: message.staff },
			),
		};
	}

	/** One end for all, or how many got what they asked for. */
	function requestsEnd(players: MessageOf<"requests">["players"]) {
		const ends = new Set(players.map(({ outcome }) => outcome));
		const [only] = ends;
		if (ends.size === 1 && only)
			return {
				ok: endsWell(only),
				text: t(`career.mail.ended.requests.${only}`),
			};
		const count = players.filter(({ outcome }) => outcome === "met").length;
		return {
			ok: null,
			text: t("career.mail.ended.requests.some", { count }),
		};
	}

	function requests({ asks, players, team }: MessageOf<"requests">): Said {
		const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
		const names = list.format(players.map(({ player }) => nameOf(player)));
		const count = players.length;
		const [first] = players;
		return {
			title: isCrowd(players)
				? t(`career.mail.severalAsked.${asks}`, { count })
				: t(`career.mail.requested.${asks}`, { player: names, count }),
			detail: isCrowd(players) ? names : undefined,
			people: players.map(({ player }) => someone(cast, team)(player)),
			clubs: [],
			outcome: requestsEnd(players),
			...(first && count === 1
				? tellsMore({ to: "player", player: first.player })
				: ofMine(team, t("career.mail.open.contracts"), links.contracts)),
		};
	}

	function bench({ club, outcome }: MessageOf<"bench">): Said {
		return {
			title: t("career.mail.benchOffered", { club: teamName(club) }),
			people: [],
			clubs: [{ club }],
			outcome: {
				ok: endsWell(outcome),
				text: t(`career.mail.ended.bench.${outcome}`),
			},
			...tellsMore({ to: "team", team: club }),
		};
	}

	function objective(message: MessageOf<"objective">): Said {
		const { objective: set, met, placement, qualified } = message;
		const ending = met ? "met" : "missed";
		return {
			title: t(`career.mail.objective.${ending}`, {
				competition: verdictName(t, set.id),
			}),
			detail: capitalize(objectiveGoal(t, i18n.language, set)),
			people: [],
			clubs: [],
			...(placement !== undefined && {
				figure: {
					value: t("career.fans.finish", { count: placement, ordinal: true }),
					what: t("career.mail.what.placement"),
				},
			}),
			...(qualified && {
				figure: {
					value: competitionName(t, qualified),
					what: t("career.mail.what.qualified"),
				},
			}),
			outcome: { ok: met, text: t(`career.mail.ended.objective.${ending}`) },
			...(set.kind === "placement" &&
				tellsMore({ to: "competition", competition: set.competition })),
		};
	}

	function poached({ staff, club, fee, team }: MessageOf<"poached">): Said {
		return {
			title: t("career.deals.clause", {
				club: teamName(club),
				player: nameOf(staff),
			}),
			detail: t("career.mail.postEmpty"),
			people: [{ person: cast.person(staff, team), kind: "staff" }],
			clubs: [{ club }],
			figure: { value: money(fee), what: t("career.mail.what.clause") },
			...ofMine(team, t("career.mail.open.staff"), links.staff),
		};
	}

	function ending({
		over,
		players,
		staff,
		team,
		year,
	}: MessageOf<"ending">): Said {
		const ids: readonly string[] = [...players, ...staff];
		const names = ids.map(nameOf);
		const count = ids.length;
		const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
		return {
			title: t(over ? "career.mail.contractsOver" : "career.mail.contracts", {
				count,
				player: names[0],
			}),
			detail: count > 1 ? list.format(names) : undefined,
			people: ids.map(someone(cast, team)),
			clubs: [],
			figure: {
				value: String(year),
				what: t("career.mail.what.contract", { count }),
			},
			...(!over &&
				players.length > 0 &&
				ofMine(team, t("career.mail.open.contracts"), links.contracts)),
		};
	}

	const said = (message: KeptMessage): Said => {
		switch (message.kind) {
			case "offers":
				return offers(message);
			case "talks":
				return talks(message);
			case "requests":
				return requests(message);
			case "bench":
				return bench(message);
			case "objective":
				return objective(message);
			case "poached":
				return poached(message);
			case "ending":
				return ending(message);
		}
	};
	return (message: KeptMessage): Letter => ({
		team: message.team,
		...said(message),
	});
}
