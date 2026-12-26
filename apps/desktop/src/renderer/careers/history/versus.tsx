import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { ScoreText } from "../../score-text";
import { ClubLink } from "./card-link";
import { NamedClubCrest } from "./club-crest";
import type { Edition } from "./history-view";

/** The score of a final and who lost it; «ante», where no score is known. */
export function Versus({
	edition: { runnerUp, score },
	crest,
	className,
	opens = false,
}: {
	edition: Edition;
	/** The size of the crest of who lost. */
	crest: string;
	/** Of the score. */
	className?: string;
	/** The crest opens its club: not inside of another button. */
	opens?: boolean;
}) {
	const { t } = useTranslation();
	const Crest = opens ? ClubLink : NamedClubCrest;
	return (
		<>
			{score ? (
				<ScoreText
					left={score[0]}
					right={score[1]}
					className={cn("whitespace-nowrap leading-none", className)}
				/>
			) : (
				runnerUp && (
					<span className="text-[14px] text-muted leading-none">
						{t("history.against")}
					</span>
				)
			)}
			{runnerUp && (
				<Crest
					club={runnerUp}
					name={t("history.runnerUp", { team: runnerUp.name })}
					className={cn("opacity-80", crest)}
				/>
			)}
		</>
	);
}
