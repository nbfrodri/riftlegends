import type {
	CareerOverview,
	MarketNegotiations,
} from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { dayDate } from "../../competition/names";
import { PlayerPortrait } from "../../draft/board/player-card";
import { TeamCrest } from "../../draft/team-crest";
import { useMoney } from "../../money";
import type { HomeAlert } from "./alerts";

// What Home tells about a player: it opens their card.

export type TeamName = (id: string) => string;

export const useUntil = (year: number) => {
	const { t, i18n } = useTranslation();
	return (day: number) =>
		t("career.alerts.until", { date: dayDate(year, day, i18n.language) });
};

/** A player whose card is asked for, and the offer it is asked for. */
export interface PlayerCall {
	readonly player: string;
	readonly offer?: string;
	readonly trigger: HTMLElement | null;
}
export type OpenPlayerCard = (call: PlayerCall) => void;

const portrait = "h-[clamp(34px,5vh,50px)] w-[clamp(28px,4.1vh,41px)]";

/** What the players of the user's club ask for (plan 17, R1 to R4; #1618). */
export function useRequestAlerts({
	requests,
	extended,
	year,
	openPlayer,
}: {
	requests: CareerOverview["requests"];
	/** Who stays a season more by himself, which goes in the same alert. */
	extended?: CareerOverview["extended"];
	year: number;
	openPlayer: OpenPlayerCard;
}): HomeAlert[] {
	const { t } = useTranslation();
	const until = useUntil(year);
	const stays = new Set(extended?.map(({ player }) => player));
	return (requests ?? []).map((request) => ({
		key: `request-${request.player}`,
		picture: (
			<PlayerPortrait
				id={request.player}
				handle={request.handle}
				size={portrait}
			/>
		),
		...(stays.has(request.player)
			? {
					text: t("career.extended.text", { player: request.handle }),
					detail: t(`career.extended.asks.${request.kind}`),
				}
			: {
					text: t(`career.requests.${request.kind}`, {
						player: request.handle,
					}),
				}),
		until: until(request.until),
		day: request.until,
		open: (trigger) => openPlayer({ player: request.player, trigger }),
	}));
}

/**
 * The offers that wait for the user (plan 17, U1 and U2; #1620): those for
 * their players, and theirs with a figure to give.
 */
function useDealAlerts({
	negotiations,
	team,
	year,
	teamName,
	handleOf,
	openPlayer,
}: {
	negotiations: MarketNegotiations;
	/** The user's club. */
	team: string;
	year: number;
	teamName: TeamName;
	handleOf: (player: string) => string;
	openPlayer: OpenPlayerCard;
}): HomeAlert[] {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const until = useUntil(year);
	return negotiations.flatMap((deal) => {
		if (!("player" in deal)) return [];
		const { offerId, from, to, kind, fee, asks, status, day } = deal;
		const isReceived = from !== team;
		// Nobody has to answer a clause, but it is still told.
		const isTold =
			status === "your-turn" || (isReceived && status === "waiting");
		if (!isTold) return [];
		const other = isReceived ? from : (to ?? team);
		const words = {
			club: teamName(other),
			player: handleOf(deal.player),
			amount: short(isReceived ? fee : (asks?.amount ?? 0)),
		};
		const text = () => {
			if (isReceived)
				return t(
					kind === "buyout" ? "career.deals.clause" : "career.deals.offers",
					words,
				);
			return asks?.by === "club"
				? t("career.deals.clubAsks", words)
				: t("career.deals.playerAsks", {
						...words,
						amount: money(asks?.amount ?? 0),
					});
		};
		return [
			{
				key: offerId,
				picture: (
					<span className="relative">
						<PlayerPortrait
							id={deal.player}
							handle={words.player}
							size={portrait}
						/>
						<span className="absolute -right-2 -bottom-1 bg-panel p-0.5">
							<TeamCrest id={other} name={words.club} className="size-5" />
						</span>
					</span>
				),
				text: text(),
				until: day === null ? undefined : until(day),
				day,
				open: (trigger: HTMLElement | null) =>
					openPlayer({ player: deal.player, offer: offerId, trigger }),
			},
		];
	});
}

const dayOf = ({ day }: HomeAlert) => day ?? Number.MAX_SAFE_INTEGER;

/** Offers and requests in one list, by deadline. */
export function usePlayerAlerts({
	home: { requests, extended, team, year },
	openPlayer,
	...deals
}: {
	home: CareerOverview;
	negotiations: MarketNegotiations;
	teamName: TeamName;
	handleOf: (player: string) => string;
	openPlayer: OpenPlayerCard;
}): HomeAlert[] {
	const asked = useRequestAlerts({
		requests,
		extended,
		year,
		openPlayer,
	});
	const offered = useDealAlerts({ ...deals, team, year, openPlayer });
	return [...offered, ...asked].sort((a, b) => dayOf(a) - dayOf(b));
}

/** The user's players who now take no import slot (plan 52, #2047). */
export function useResidentAlerts(
	residents: CareerOverview["residents"],
	openPlayer: OpenPlayerCard,
): HomeAlert[] {
	const { t } = useTranslation();
	return (residents ?? []).map(({ player, handle }) => ({
		key: `resident-${player}`,
		picture: <PlayerPortrait id={player} handle={handle} size={portrait} />,
		text: t("career.resident.text", { player: handle }),
		detail: t("career.resident.detail"),
		open: (trigger) => openPlayer({ player, trigger }),
	}));
}

/**
 * The user's players whose contract got a season by itself, as nobody else has
 * their position (#1886). Whoever also asks for something is told with it.
 */
export function useExtensionAlerts(
	{ extended = [], requests = [] }: CareerOverview,
	openPlayer: OpenPlayerCard,
): HomeAlert[] {
	const { t } = useTranslation();
	const asking = new Set(requests.map(({ player }) => player));
	const quiet = extended.filter(({ player }) => !asking.has(player));
	return quiet.map(({ player, handle }) => ({
		key: `extended-${player}`,
		picture: <PlayerPortrait id={player} handle={handle} size={portrait} />,
		text: t("career.extended.text", { player: handle }),
		detail: t("career.extended.detail"),
		open: (trigger) => openPlayer({ player, trigger }),
	}));
}
