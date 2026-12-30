import type { DilemmaFigures } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import { CompetitionLogo } from "../../competition/competition-logo";
import { useMoney } from "../../money";
import { type Letter, someone } from "../mail/letter";
import { Scene } from "../mail/scene";
import { display } from "../news/drawing-parts";
import { useCast } from "../news/news-data";

// The head of a decision (#2090): who it is about, one figure and what is
// asked. What is under it changes once it is answered.

/** The figure its text turns around, large; the text already says it. */
function Headline({
	figures,
	competition,
}: {
	figures: DilemmaFigures | undefined;
	competition: string | undefined;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	if (!figures) return null;
	return (
		<span className="flex items-center gap-3">
			{"place" in figures ? (
				<>
					{competition !== undefined && (
						<CompetitionLogo id={competition} className="size-9" />
					)}
					<b aria-hidden="true" className={cn("text-[30px]", display)}>
						{t("career.fans.finish", { count: figures.place, ordinal: true })}
					</b>
				</>
			) : (
				<b aria-hidden="true" className={cn("text-[26px] text-bad", display)}>
					{short(figures.wages)}
					<span className="text-[17px] text-muted">
						{" / "}
						{short(figures.wageCap)}
					</span>
				</b>
			)}
		</span>
	);
}

export function DecisionFront({
	name,
	text,
	figures,
	competition,
	team,
	about,
	isOfNow = true,
	ref,
	children,
}: {
	name: string;
	text: string;
	figures: DilemmaFigures | undefined;
	/** Of the split it is about. */
	competition: string | undefined;
	/** The club it is asked in. */
	team: string | null;
	about: readonly string[];
	/** The five of the club are still those of the question. */
	isOfNow?: boolean;
	/** Its title, which can take the focus. */
	ref?: Ref<HTMLHeadingElement>;
	children: ReactNode;
}) {
	const cast = useCast();
	const letter: Letter = {
		...{ title: name, team, clubs: [] },
		people: about.map(someone(cast, team)),
	};
	return (
		<article className="flex min-h-0 min-w-0 flex-col bg-panel">
			<div className="grid min-h-[132px] shrink-0 grid-cols-[minmax(0,0.78fr)_minmax(0,1fr)] bg-surface">
				<div className="relative overflow-hidden [container-type:size]">
					<Scene letter={letter} isOfNow={isOfNow} />
				</div>
				<div className="grid content-center gap-2 px-4 py-3">
					<Headline figures={figures} competition={competition} />
					<h2
						ref={ref}
						tabIndex={-1}
						className={cn(
							"text-[clamp(22px,1.8vw,34px)] outline-none",
							display,
							"whitespace-normal text-balance leading-[1.12]",
						)}
					>
						{name}
					</h2>
					<p className="text-[clamp(13px,1.05vw,18px)] text-muted leading-snug">
						{text}
					</p>
				</div>
			</div>
			{children}
		</article>
	);
}
