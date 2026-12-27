import type { CareerOverview, MailMessage } from "@rift-legends/contracts";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../../draft/team-crest";
import { useUntil } from "../../market/window-text";
import { useMoney } from "../../money";
import { useOpenOffers } from "../offers";
import type { HomeAlert } from "./alerts";
import {
	askerOf,
	crest,
	type OpenPlayerCard,
	Portrait,
	type TeamName,
} from "./player-alerts";

// What waits for the user's answer, as the core lists it (plan 56, E5; #2121):
// each message is one alert, in its order.

type MessageOf<K extends MailMessage["kind"]> = Extract<
	MailMessage,
	{ kind: K }
>;
type Told = Pick<HomeAlert, "picture" | "text" | "detail" | "action" | "open">;

interface MailContext {
	/** The user's club and the season it plays. */
	readonly home: Pick<CareerOverview, "team" | "year" | "extended">;
	readonly teamName: TeamName;
	/** The name of a player or of someone of the staff. */
	readonly nameOf: (person: string) => string;
	readonly openPlayer: OpenPlayerCard;
}

/** A player and the crest of the club that is on the other side. */
function Deal({
	player,
	club,
	nameOf,
	teamName,
}: { player: string; club: string } & Pick<
	MailContext,
	"nameOf" | "teamName"
>): ReactNode {
	return (
		<span className="relative">
			<Portrait id={player} handle={nameOf(player)} />
			<span className="absolute -right-2 -bottom-1 bg-panel p-0.5">
				<TeamCrest id={club} name={teamName(club)} className="size-5" />
			</span>
		</span>
	);
}

function useOffersText({ teamName, nameOf, openPlayer }: MailContext) {
	const { t } = useTranslation();
	const { short } = useMoney();
	return ({ player, club, fee, clause, offers }: MessageOf<"offers">): Told => {
		const [offer] = offers;
		const others = offers.length - 1;
		return {
			picture: <Deal {...{ player, club, nameOf, teamName }} />,
			text: t(clause ? "career.deals.clause" : "career.deals.offers", {
				club: teamName(club),
				player: nameOf(player),
				amount: short(fee),
			}),
			...(others > 0 && {
				detail: t("career.deals.others", { count: others }),
			}),
			open: (trigger) =>
				openPlayer({ player, ...(offer && { offer }), trigger }),
		};
	};
}

function useCounterText(context: MailContext) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const navigate = useNavigate();
	const { home, teamName, nameOf, openPlayer } = context;
	return (message: MessageOf<"counter">): Told => {
		const { by, amount, offerId: offer } = message;
		// Free people have no club: the offer is the user's.
		const club = message.club ?? home.team;
		const person = "player" in message ? message.player : message.staff;
		const words = { club: teamName(club), player: nameOf(person) };
		const text =
			by === "club"
				? t("career.deals.clubAsks", { ...words, amount: short(amount) })
				: t("career.deals.playerAsks", { ...words, amount: money(amount) });
		if (!("player" in message))
			return {
				text,
				picture: <TeamCrest id={club} name={words.club} className={crest} />,
				open: () =>
					void navigate({
						to: "/carrera/mercado",
						search: { view: "talks" },
					}),
			};
		const { player } = message;
		return {
			text,
			picture: <Deal {...{ player, club, nameOf, teamName }} />,
			open: (trigger) => openPlayer({ player, offer, trigger }),
		};
	};
}

function useRequestsText({ home, nameOf, openPlayer }: MailContext) {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const stays = new Set<string>(home.extended?.map(({ player }) => player));
	return (message: MessageOf<"requests">): Told => {
		const { asks, players } = message;
		const [first = ""] = players;
		const picture = <Portrait id={first} handle={nameOf(first)} />;
		const player = askerOf(message);
		if (player === undefined) {
			const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
			return {
				picture,
				text: t(`career.requests.several.${asks}`, { count: players.length }),
				detail: list.format(players.map(nameOf)),
				open: () => void navigate({ to: "/carrera/plantilla" }),
			};
		}
		const words = { player: nameOf(player) };
		return {
			picture,
			...(stays.has(player)
				? {
						text: t("career.extended.text", words),
						detail: t(`career.extended.asks.${asks}`),
					}
				: { text: t(`career.requests.${asks}`, words) }),
			open: (trigger) => openPlayer({ player, trigger }),
		};
	};
}

function useBenchText({ teamName }: MailContext) {
	const { t } = useTranslation();
	const open = useOpenOffers();
	return ({ club: id }: MessageOf<"bench">): Told => {
		const club = teamName(id);
		return {
			picture: <TeamCrest id={id} name={club} className={crest} />,
			text: t("career.offers.notice", { club }),
			action: { label: t("career.offers.open"), run: open ?? undefined },
		};
	};
}

export function useMailAlerts(
	mail: readonly MailMessage[],
	context: MailContext,
): HomeAlert[] {
	const until = useUntil(context.home.year);
	const offers = useOffersText(context);
	const counter = useCounterText(context);
	const requests = useRequestsText(context);
	const bench = useBenchText(context);
	const told = (message: MailMessage): Told => {
		switch (message.kind) {
			case "offers":
				return offers(message);
			case "counter":
				return counter(message);
			case "requests":
				return requests(message);
			case "bench":
				return bench(message);
		}
	};
	return mail.map((message) => ({
		key: message.id,
		...told(message),
		until: message.day === null ? undefined : until(message.day),
	}));
}
