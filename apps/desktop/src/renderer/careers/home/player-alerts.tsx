import type { CareerOverview, MailMessage } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import type { PersonView } from "../../database/card/person-card";
import { PlayerPortrait } from "../../draft/board/player-card";
import type { HomeAlert } from "./alerts";

// What Home tells about a player: it opens their card.

export type TeamName = (id: string) => string;

/** A player whose card is asked for, and the offer it is asked for. */
export interface PlayerCall {
	readonly player: string;
	readonly offer?: string;
	readonly trigger: HTMLElement | null;
	/** What of the card to open on. */
	readonly view?: PersonView;
}
export type OpenPlayerCard = (call: PlayerCall) => void;

/** The size of a club's crest in an alert. */
export const crest = "h-[clamp(26px,3.9vh,40px)] w-[clamp(28px,4.1vh,41px)]";

export const Portrait = (who: { id: string; handle: string }) => (
	<PlayerPortrait
		{...who}
		size="h-[clamp(34px,5vh,50px)] w-[clamp(28px,4.1vh,41px)]"
	/>
);

/** The user's players who now take no import slot (plan 52, #2047). */
export function useResidentAlerts(
	residents: CareerOverview["residents"],
	openPlayer: OpenPlayerCard,
): HomeAlert[] {
	const { t } = useTranslation();
	return (residents ?? []).map(({ player, handle }) => ({
		key: `resident-${player}`,
		picture: <Portrait id={player} handle={handle} />,
		text: t("career.resident.text", { player: handle }),
		detail: t("career.resident.detail"),
		open: (trigger) => openPlayer({ player, trigger }),
	}));
}

/** The player of a request that goes alone: his alert tells all about him. */
export const askerOf = (message: MailMessage) =>
	message.kind === "requests" && message.players.length === 1
		? message.players[0]
		: undefined;

/**
 * The user's players whose contract got a season by itself, as nobody else has
 * their position (#1886), unless their own request in `mail` tells it.
 */
export function useExtensionAlerts(
	{ extended = [] }: CareerOverview,
	mail: readonly MailMessage[],
	openPlayer: OpenPlayerCard,
): HomeAlert[] {
	const { t } = useTranslation();
	const told = new Set<string | undefined>(mail.map(askerOf));
	const quiet = extended.filter(({ player }) => !told.has(player));
	return quiet.map(({ player, handle }) => ({
		key: `extended-${player}`,
		picture: <Portrait id={player} handle={handle} />,
		text: t("career.extended.text", { player: handle }),
		detail: t("career.extended.detail"),
		open: (trigger) => openPlayer({ player, trigger }),
	}));
}
