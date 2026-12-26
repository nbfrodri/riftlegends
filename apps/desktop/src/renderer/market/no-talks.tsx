import { Button } from "@rift-legends/ui-kit/components/button";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { DatabasePlayer } from "../database/database-filters";
import { TeamCrest } from "../draft/team-crest";
import { Mark } from "./mark";
import { PersonCut } from "./person-cut";

/** Someone the user could sign: the best of the other clubs of their league. */
function example(players: readonly DatabasePlayer[], team: string) {
	const league = players.find((player) => player.team === team)?.league;
	return players
		.filter(
			(player) =>
				player.team !== null &&
				player.team !== team &&
				player.league === league,
		)
		.reduce<DatabasePlayer | undefined>(
			(best, player) => (best && best.level >= player.level ? best : player),
			undefined,
		);
}

/** How a negotiation starts, with nothing under way (plan 17, G1). */
export function NoTalks({
	team,
	players,
	onSearch,
}: {
	team: string;
	players: readonly DatabasePlayer[];
	onSearch: () => void;
}) {
	const { t } = useTranslation();
	const person = example(players, team);
	const crest = (id: string, className = "") => (
		<TeamCrest id={id} name={id} className={`h-24 w-28 ${className}`} />
	);
	const steps: readonly (readonly [string, ReactNode])[] = [
		[
			t("market.noTalks.club"),
			person?.team && crest(person.team, "opacity-70 grayscale"),
		],
		[t("market.noTalks.you"), crest(team)],
		[
			t("market.noTalks.person"),
			person && (
				<PersonCut
					person={person}
					className="h-[92%] w-full self-end bg-transparent"
				/>
			),
		],
	];
	return (
		<div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-7">
			<ul className="flex h-[210px] w-[690px] max-w-full gap-[3px]">
				{steps.map(([text, picture]) => (
					<li key={text} className="flex min-w-0 flex-1 flex-col">
						<span
							aria-hidden="true"
							className="grid min-h-0 flex-1 place-items-center overflow-hidden bg-panel"
						>
							{picture}
						</span>
						<span className="flex h-11 items-center justify-center gap-2.5 bg-surface font-semibold text-[15px]">
							<Mark state="yes" size={20} />
							{text}
						</span>
					</li>
				))}
			</ul>
			<div className="grid justify-items-center gap-2 text-center">
				<h2 className="font-bold font-display text-[24px] leading-tight tracking-[-0.03em]">
					{t("market.noTalks.title")}
				</h2>
				<p className="text-[15px] text-muted">{t("market.noTalks.text")}</p>
			</div>
			<Button className="px-6 py-2.5" onClick={onSearch}>
				{t("market.noTalks.search")}
			</Button>
		</div>
	);
}
