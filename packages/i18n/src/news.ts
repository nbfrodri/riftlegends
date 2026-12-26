import type { TFunction } from "i18next";
import type en from "../locales/en.json";

// The text of a news item of the career (plan 22, N4 and N5): the key of its
// template and variant, filled only with the names and figures it carries.

/** What a news item carries for its text, as `career.news` tells it. */
interface NewsLine {
	readonly template: string;
	readonly variant: number;
	readonly values: {
		readonly club?: string | undefined;
		readonly rival?: string | undefined;
		readonly player?: string | undefined;
		readonly staff?: string | undefined;
		readonly manager?: { readonly nick: string } | undefined;
		readonly hired?: { readonly nick: string } | undefined;
		readonly competition?: string | undefined;
		readonly players?: readonly string[] | undefined;
		readonly leagues?: readonly string[] | undefined;
		readonly place?: number | undefined;
		readonly percent?: number | undefined;
		readonly fee?: number | undefined;
	};
}

/** How the screen names what the item only gives by id. */
export interface NewsNames {
	readonly team: (id: string) => string;
	readonly player: (id: string) => string;
	readonly staff: (id: string) => string;
	readonly competition: (id: string) => string;
	readonly money: (dollars: number) => string;
}

type NewsKey = Extract<keyof typeof en, `news.${string}`>;
type Params = Record<string, string | number>;

const INTERNATIONALS = ["worlds", "msi", "first-stand"] as const;

/** The text of `item` in `locale`, the language of `t`. */
export function newsText(
	t: TFunction,
	{ template, variant, values }: NewsLine,
	names: NewsNames,
	locale: string,
): string {
	const list = (items: readonly string[]) =>
		new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
	/** With its article, which only the leagues always have. */
	const competition = (id: string) => {
		const cup = INTERNATIONALS.find((known) => known === id);
		return cup
			? t(`news.name.${cup}`)
			: t("news.name.league", { competition: names.competition(id) });
	};
	const { club, rival, player, staff, manager, hired } = values;
	const { players, leagues, place, percent, fee } = values;
	const given = {
		club: club && names.team(club),
		rival: rival && names.team(rival),
		person: player ? names.player(player) : staff && names.staff(staff),
		manager: manager?.nick,
		hired: hired?.nick,
		competition: values.competition && competition(values.competition),
		players: players && list(players.map(names.player)),
		leagues: leagues && list(leagues.map(competition)),
		place,
		percent,
		fee: fee === undefined ? undefined : names.money(fee),
	};
	const params: Params = {};
	for (const [name, value] of Object.entries(given))
		if (value !== undefined) params[name] = value;
	return t(`news.${template}.${variant}` as NewsKey, params);
}
