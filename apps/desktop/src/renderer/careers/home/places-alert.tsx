import type { CareerOverview } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { wonPlaces } from "../../competition/extra-places";
import { competitionLogoId, competitionName } from "../../competition/names";
import { useSeasonOverview } from "../../competition/season";
import type { HomeAlert } from "./alerts";

/**
 * The places at Worlds the MSI gave to other leagues (plan 12, D1), until the
 * user plays again. One for their own league stops «Continuar» instead.
 */
export function usePlacesAlerts(
	session: number,
	{ recent, sacked }: CareerOverview,
	teamName: (id: string) => string,
): HomeAlert[] {
	const { t, i18n } = useTranslation();
	const season = useSeasonOverview(session).data;
	const places = season && wonPlaces(season);
	if (!places || places.mine || sacked) return [];
	const { event, by, leagues } = places;
	const ended = Math.max(
		...season.competitions
			.filter(({ id }) => id === by)
			.flatMap(({ stages }) => stages.map(({ endDay }) => endDay)),
	);
	const [latest] = recent;
	if (latest && latest.day > ended) return [];
	const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
	const teams = leagues.flatMap(({ team }) => (team ? [teamName(team)] : []));
	return [
		{
			key: "places",
			picture: (
				<LeagueLogo id={competitionLogoId(event)} name="" className="size-8" />
			),
			text: t("career.places.others", {
				leagues: list.format(leagues.map(({ league }) => league)),
				event: competitionName(t, event),
			}),
			detail: t("career.places.thanks", { teams: list.format(teams) }),
		},
	];
}
