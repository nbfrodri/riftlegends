import type { CoreError } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Dices, Scale } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { competitionLogoId, competitionName } from "../../competition/names";
import type { Club, League } from "./club-asks";
import { ClubLadder } from "./club-ladder";
import { ClubPoster } from "./club-poster";
import { ClubVersus } from "./club-versus";
import { randomClub } from "./random-club";

/** A club with its league. */
interface Place {
	readonly club: Club;
	readonly league: League;
}

const find = (leagues: readonly League[], id: string): Place | undefined => {
	for (const league of leagues) {
		const club = league.teams.find((team) => team.id === id);
		if (club) return { club, league };
	}
	return undefined;
};

/** The next club of the league, or the one before the last. */
const neighbour = ({ club, league: { teams } }: Place) => {
	const index = teams.indexOf(club);
	return teams[index + 1] ?? teams[index - 1];
};

/**
 * The club step of «Nueva carrera» (plan 28 §6, #2007): the league as a
 * staircase over what each board asks, the chosen club as a poster and, on
 * demand, face to face with another. Comparing, the ladder and the leagues
 * choose the rival, and the chosen club stays until «Elegir este club».
 */
export function ClubStep({
	leagues,
	value,
	onPick,
	onNext,
	error,
	title,
	random = Math.random,
}: {
	leagues: readonly League[];
	/** The id of the chosen club. */
	value: string;
	onPick: (club: string) => void;
	onNext: () => void;
	/** What `career.create` answered: a club it does not know shows here. */
	error: CoreError | undefined;
	title: ReactNode;
	/** From 0 to 1, without 1. */
	random?: () => number;
}) {
	const { t } = useTranslation();
	const [against, setAgainst] = useState<string>();
	const [drawn, setDrawn] = useState<string>();
	const own = find(leagues, value);
	if (!own) return null;
	const rival = against === undefined ? undefined : find(leagues, against);
	const other = neighbour(own);
	const shown = rival ?? own;
	const next = <Button onClick={onNext}>{t("newCareer.next")}</Button>;
	const pickLeague = (id: string) => {
		const clubs = leagues.find((league) => league.id === id)?.teams ?? [];
		const first = clubs.find((club) => !rival || club !== own.club);
		if (first) (rival ? setAgainst : onPick)(first.id);
	};
	const draw = () => {
		const club = randomClub(leagues, value, random);
		if (club === undefined) return;
		setAgainst(undefined);
		setDrawn(club);
		onPick(club);
	};
	/** What a screen reader hears of the club that came up or the comparison. */
	const news = rival
		? t("newCareer.comparing", {
				team: own.club.name,
				rival: rival.club.name,
			})
		: drawn === value &&
			`${own.club.name}, ${competitionName(t, own.league.id)}`;
	const hasOthers = leagues.some(({ teams }) =>
		teams.some(({ id }) => id !== value),
	);
	return (
		<>
			<div className="flex items-center gap-3">
				<div className="mr-auto">{title}</div>
				<p role="status" className="sr-only">
					{news}
				</p>
				{hasOthers && (
					<Button
						variant="secondary"
						className="h-[33px] px-3 text-[14px]"
						onClick={draw}
					>
						<Dices size={16} aria-hidden="true" />
						{t("newCareer.random")}
					</Button>
				)}
				{other && (
					<Button
						variant="secondary"
						className="h-[33px] px-3 text-[14px]"
						onClick={() => setAgainst(rival ? undefined : other.id)}
					>
						<Scale size={16} aria-hidden="true" />
						{t(rival ? "newCareer.stopComparing" : "newCareer.compare")}
					</Button>
				)}
				<SegmentedControl
					label={t("career.picker.league")}
					value={shown.league.id}
					onChange={pickLeague}
					className="text-[14px]"
					options={leagues.map(({ id }) => ({
						value: id,
						icon: (
							<LeagueLogo
								id={competitionLogoId(id)}
								name={competitionName(t, id)}
								className="size-5"
							/>
						),
						label: competitionName(t, id),
					}))}
				/>
			</div>
			<div className="flex min-h-0 flex-1 flex-col gap-[inherit] [container-type:inline-size]">
				<ClubLadder
					league={shown.league}
					club={own.club}
					rival={rival?.club}
					pick={rival ? setAgainst : onPick}
					invalid={error?.code === "invalid-format"}
				/>
				{/* As tall as its photos need, so the club and the comparison are alike and
			    the ladder takes the rest. */}
				<div className="grid min-h-0 flex-[0_1_calc(17cqw+clamp(210px,17vh,300px))]">
					{rival ? (
						<ClubVersus
							club={own.club}
							rival={rival.club}
							leagues={[...new Set([own.league, rival.league])]}
							next={next}
							onChoose={() => {
								onPick(rival.club.id);
								setAgainst(own.club.id);
							}}
						/>
					) : (
						<ClubPoster club={own.club} league={own.league} next={next} />
					)}
				</div>
			</div>
		</>
	);
}
