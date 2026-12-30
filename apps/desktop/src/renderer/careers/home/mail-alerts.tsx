import type { CareerOverview, MailMessage } from "@rift-legends/contracts";
import { dilemmaName } from "@rift-legends/i18n";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../../draft/team-crest";
import { useUntil } from "../../market/window-text";
import { useMoney } from "../../money";
import { useRequestsText } from "../mail/requests-text";
import type { HomeAlert } from "./alerts";
import { askerOf, crest, Portrait, type TeamName } from "./player-alerts";

// What waits for the user's answer, as the core lists it (plan 56, E5; #2121):
// each message is one alert, in its order, and opens in the mail (#2123).

type MessageOf<K extends MailMessage["kind"]> = Extract<
	MailMessage,
	{ kind: K }
>;
type Told = Pick<HomeAlert, "picture" | "text" | "detail">;

interface MailContext {
	/** The user's club and the season it plays. */
	readonly home: Pick<CareerOverview, "team" | "year" | "extended">;
	readonly teamName: TeamName;
	/** The name of a player or of someone of the staff. */
	readonly nameOf: (person: string) => string;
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

function useOffersText({ teamName, nameOf }: MailContext) {
	const { t } = useTranslation();
	const { short } = useMoney();
	return ({ player, club, fee, clause, offers }: MessageOf<"offers">): Told => {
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
		};
	};
}

function useCounterText(context: MailContext) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const { home, teamName, nameOf } = context;
	return (message: MessageOf<"counter">): Told => {
		const { by, amount } = message;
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
			};
		const { player } = message;
		return {
			text,
			picture: <Deal {...{ player, club, nameOf, teamName }} />,
		};
	};
}

function useRequestsAlert({ home, nameOf }: MailContext) {
	const { t } = useTranslation();
	const requestsText = useRequestsText(nameOf);
	const stays = new Set<string>(home.extended?.map(({ player }) => player));
	return (message: MessageOf<"requests">): Told => {
		const { asks, players } = message;
		const [first = ""] = players;
		const picture = <Portrait id={first} handle={nameOf(first)} />;
		const player = askerOf(message);
		if (player !== undefined && stays.has(player))
			return {
				picture,
				text: t("career.extended.text", { player: nameOf(player) }),
				detail: t(`career.extended.asks.${asks}`),
			};
		const { title, detail } = requestsText(message);
		return { picture, text: title, detail };
	};
}

function useBenchText({ teamName }: MailContext) {
	const { t } = useTranslation();
	return ({ club: id }: MessageOf<"bench">): Told => {
		const club = teamName(id);
		return {
			picture: <TeamCrest id={id} name={club} className={crest} />,
			text: t("career.mail.bench", { club }),
		};
	};
}

/** Whom it is about, or the club, and the name of the decision (#2090). */
function useDecisionText({ home, teamName, nameOf }: MailContext) {
	const { t } = useTranslation();
	return ({ situation, about: [who] }: MessageOf<"dilemma">): Told => ({
		picture: who ? (
			<Portrait id={who} handle={nameOf(who)} />
		) : (
			<TeamCrest id={home.team} name={teamName(home.team)} className={crest} />
		),
		text: dilemmaName(t, situation),
	});
}

export function useMailAlerts(
	mail: readonly MailMessage[],
	context: MailContext,
): HomeAlert[] {
	const navigate = useNavigate();
	const until = useUntil(context.home.year);
	const offers = useOffersText(context);
	const counter = useCounterText(context);
	const requests = useRequestsAlert(context);
	const bench = useBenchText(context);
	const decision = useDecisionText(context);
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
			case "dilemma":
				return decision(message);
		}
	};
	return mail.map((message) => ({
		key: message.id,
		...told(message),
		until: message.day === null ? undefined : until(message.day),
		open: () =>
			void navigate({
				to: "/carrera/correo",
				search: { message: message.id },
			}),
	}));
}
