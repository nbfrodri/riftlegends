import type {
	CareerOffers,
	CareerOverview,
	CareerTrajectory,
} from "@rift-legends/contracts";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { SeasonOverview } from "../competition/season";
import { OpenOffersButton } from "./offers";
import { box, Panel } from "./panel";
import { ReputationPanel } from "./reputation-panel";
import { CareerTotals, TrajectoryList } from "./trajectory";

// Inicio without a club (plan 14 §6): while a sacked user waits for offers
// (W2), and once the career is over (W3 and W5). It says where the career is
// and what comes next, with the reputation the offers depend on and the clubs
// so far.

type Sacked = NonNullable<CareerOverview["sacked"]>;

export function NoClubHome({
	home,
	sacked,
	offers,
	trajectory,
	season,
	teamName,
	children,
}: {
	home: CareerOverview;
	sacked: Sacked;
	offers: CareerOffers;
	trajectory: CareerTrajectory;
	season: SeasonOverview;
	teamName: (id: string) => string;
	/** The alerts, between the state of the career and its clubs. */
	children: ReactNode;
}) {
	return (
		<>
			<div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-x-[clamp(12px,1.4vw,24px)]">
				{home.ended ? (
					<CareerOver year={home.year} trajectory={trajectory} />
				) : (
					<Waiting
						club={teamName(home.team)}
						sacked={sacked}
						offers={offers.length}
						lastChance={home.year > sacked.season}
					/>
				)}
				<ReputationPanel reputation={home.reputation} />
			</div>
			{children}
			<TrajectoryList
				trajectory={trajectory}
				season={season}
				teamName={teamName}
				hasClub={false}
			/>
		</>
	);
}

const title =
	"font-bold font-display text-[clamp(18px,1.6vw,26px)] leading-tight tracking-[-0.03em]";

function Waiting({
	club,
	sacked,
	offers,
	lastChance,
}: {
	club: string;
	sacked: Sacked;
	/** The offers still to answer. */
	offers: number;
	/** The preseason the wait ends with. */
	lastChance: boolean;
}) {
	const { t } = useTranslation();
	const next = () => {
		if (offers) return t("career.waiting.offers", { count: offers });
		if (lastChance) return t("career.waiting.lastDay");
		return t("career.waiting.until", { year: sacked.season + 1 });
	};
	return (
		<Panel title={t("career.waiting.title")}>
			<div className={`${box} grid justify-items-start gap-2`}>
				<h3 className={title}>{t("career.waiting.sacked", { club })}</h3>
				<p className="text-[14px] text-muted">
					{t(`career.meeting.reason.${sacked.reason}`)}
				</p>
				<p className="text-[14px]">{next()}</p>
				{offers > 0 && <OpenOffersButton />}
			</div>
		</Panel>
	);
}

function CareerOver({
	year,
	trajectory,
}: {
	year: number;
	trajectory: CareerTrajectory;
}) {
	const { t } = useTranslation();
	return (
		<Panel title={t("career.home.summary")}>
			<div className={`${box} grid gap-2`}>
				<h3 className={title}>{t("career.ended.title")}</h3>
				<p className="text-[14px]">{t("career.ended.unemployed", { year })}</p>
				<p className="text-[14px] text-muted">{t("career.ended.readOnly")}</p>
				<CareerTotals
					stints={trajectory.stints}
					className="mt-1 grid-cols-[repeat(5,auto)]"
				/>
			</div>
		</Panel>
	);
}
