import { createI18n } from "@rift-legends/i18n";
import { TooltipProvider } from "@rift-legends/ui-kit/components/tooltip";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { AssetsProvider } from "../src/renderer/assets";
import type {
	ChampionTeam,
	Edition,
	Honour,
} from "../src/renderer/careers/history/history-view";
import { fakeAssets } from "./fake-assets";

export async function showHistory(child: ReactNode, locale = "es-ES") {
	return render(
		<I18nextProvider i18n={await createI18n(locale)}>
			<AssetsProvider api={fakeAssets().api}>
				<TooltipProvider delay={0}>{child}</TooltipProvider>
			</AssetsProvider>
		</I18nextProvider>,
	);
}

export const club = (name: string) => ({
	id: name,
	name,
	team: name,
});

export const edition = (
	champion: string,
	runnerUp: string | null,
	more: Partial<Edition> = {},
): Edition => ({
	split: null,
	champion: club(champion),
	runnerUp: runnerUp === null ? null : club(runnerUp),
	score: [3, 1],
	...more,
});
const split = (short: string) => ({ name: `${short} Split`, short });

/** A league of three splits, the last one of G2. */
export const lec: Edition[] = [
	edition("Fnatic", "G2 Esports", { split: split("Winter") }),
	edition("G2 Esports", "Movistar KOI", { split: split("Spring") }),
	edition("G2 Esports", "Fnatic", { split: split("Summer"), score: [3, 2] }),
];

export const champions: ChampionTeam = {
	players: (["top", "jungle", "mid", "bot", "support"] as const).map(
		(role, at) => {
			const name =
				["Rooster", "SkewMond", "Poby", "Paduck", "Labrov"][at] ?? role;
			return { id: name, name, role };
		},
	),
	others: [],
	substitutes: [{ id: "Jun", name: "Jun" }],
	coach: { id: "Perkz", name: "Perkz" },
	mvp: "Paduck",
	finalMvp: "Paduck",
};

export const honour = (
	tournament: string,
	name: string,
	event: Honour["event"] = "league",
): Honour => ({ tournament, name, event });
