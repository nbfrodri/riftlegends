import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type KeyboardEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { competitionName } from "../../competition/names";
import { TeamCrest } from "../../draft/team-crest";
import { scoreText } from "../../series-order";
import { EventLogo } from "./event-logo";
import type { Edition } from "./history-view";
import { cellBeside } from "./wall-keys";
import { yearText } from "./year-text";

/** What a competition gave in a year. */
export interface WallResult {
	/** In order; none before its first title. */
	readonly editions: readonly Edition[];
	/** Then the last one is the champion of the year. */
	readonly finished: boolean;
}

/**
 * Who won everything since 2011: a row for each competition and a column for
 * each year, with what a club has won lit up. One stop of the tab key: the
 * arrows walk the cells.
 */
export function HonoursWall({
	competitions,
	years,
	careerFrom,
	club,
	resultOf,
	onOpen,
}: {
	competitions: readonly string[];
	years: readonly number[];
	/** The first year of the career: the others are real. */
	careerFrom: number;
	/** The one that is lit up. */
	club: string;
	/** `undefined` for one that was not played, or not yet. */
	resultOf: (competition: string, year: number) => WallResult | undefined;
	onOpen: (competition: string, year: number) => void;
}) {
	const { t } = useTranslation();
	const wall = useRef<HTMLDivElement>(null);
	const results = competitions.map((competition) =>
		years.map((year) => {
			const result = resultOf(competition, year);
			return result?.editions.length ? result : undefined;
		}),
	);
	const [reached, setReached] = useState<string>();
	const filled = competitions.flatMap((competition, row) =>
		years.flatMap((year, column) =>
			results[row]?.[column] ? [`${competition} ${year}`] : [],
		),
	);
	// The one the tab key gets to: where the arrows left it, while it is there.
	const stop = filled.find((id) => id === reached) ?? filled[0];
	const walk = (event: KeyboardEvent, row: number, column: number) => {
		const next = cellBeside(event.key, [row, column], ([y, x]) => {
			const line = results[y];
			return line && x in line ? line[x] !== undefined : undefined;
		});
		if (!next) return;
		event.preventDefault();
		wall.current
			?.querySelector<HTMLElement>(`[data-cell="${next.join()}"]`)
			?.focus();
	};
	return (
		<div
			ref={wall}
			className="grid min-h-0 gap-px"
			style={{
				gridTemplateColumns: `92px repeat(${years.length}, minmax(0, 1fr))`,
				gridTemplateRows: `26px repeat(${competitions.length}, minmax(0, 1fr))`,
			}}
		>
			<span />
			{years.map((year) => (
				<b
					key={year}
					className={cn(
						"grid place-items-center text-[13px]",
						year < careerFrom ? "text-muted" : "bg-panel",
					)}
				>
					{yearText(year, years.length)}
				</b>
			))}
			{competitions.map((competition, row) => (
				<div key={competition} className="contents">
					<span className="flex min-w-0 items-center gap-2">
						<span aria-hidden="true">
							<EventLogo competition={competition} className="size-7" />
						</span>
						<b className="text-[13px] leading-[1.1]">
							{competitionName(t, competition)}
						</b>
					</span>
					{years.map((year, column) => {
						const result = results[row]?.[column];
						const inCareer = year >= careerFrom;
						const id = `${competition} ${year}`;
						return (
							<span
								key={year}
								className={cn("grid min-h-0 p-px", inCareer && "bg-panel")}
							>
								{result ? (
									<WallCell
										competition={competition}
										year={year}
										result={result}
										real={!inCareer}
										club={club}
										button={{
											"data-cell": `${row},${column}`,
											tabIndex: id === stop ? 0 : -1,
											onFocus: () => setReached(id),
											onKeyDown: (event) => walk(event, row, column),
											onClick: () => onOpen(competition, year),
										}}
									/>
								) : (
									inCareer && <Dot />
								)}
							</span>
						);
					})}
				</div>
			))}
		</div>
	);
}

/** Nothing won yet. */
const Dot = () => (
	<i className="size-1.5 place-self-center rounded-full bg-line" />
);

interface CellButton {
	"data-cell": string;
	tabIndex: number;
	onFocus: () => void;
	onKeyDown: (event: KeyboardEvent) => void;
	onClick: () => void;
}

/** The champion of the year, over those of the splits before the last one. */
function WallCell({
	competition,
	year,
	result: { editions, finished },
	real,
	club,
	button,
}: {
	competition: string;
	year: number;
	result: WallResult;
	real: boolean;
	club: string;
	button: CellButton;
}) {
	const { t } = useTranslation();
	const main = finished ? editions.at(-1) : undefined;
	const earlier = finished ? editions.slice(0, -1) : editions;
	const finalText = ({ split, champion, runnerUp, score }: Edition) => {
		const result = score ? scoreText(...score) : t("history.against");
		const text = runnerUp
			? `${champion.name} ${result} ${runnerUp.name}`
			: champion.name;
		return split ? `${split.name}: ${text}` : text;
	};
	const heading = `${competitionName(t, competition)} ${year}`;
	const text = [...(main ? [main] : []), ...earlier].map(finalText).join(". ");
	const lit = main?.champion.id === club;
	return (
		<Tooltip
			heading={heading}
			content={text}
			extra={real ? t("history.before") : undefined}
		>
			<button
				type="button"
				aria-label={`${heading}. ${text}`}
				{...button}
				className={cn(
					"flex min-w-0 cursor-pointer flex-col items-center justify-center gap-1 hover:bg-line",
					lit
						? "bg-[color-mix(in_srgb,var(--color-action)_38%,var(--color-panel))]"
						: "bg-surface",
				)}
			>
				{main ? (
					<span data-lit={lit}>
						<TeamCrest
							id={main.champion.id}
							name={main.champion.name}
							className={cn("h-7 w-[31px] max-w-full", !lit && "opacity-80")}
						/>
					</span>
				) : (
					<Dot />
				)}
				{earlier.length > 0 && (
					<span className="flex max-w-full gap-px">
						{earlier.map(({ split, champion }) => (
							<span
								key={split?.name}
								data-lit={champion.id === club}
								className={cn(
									"min-w-0",
									champion.id === club
										? "bg-canvas outline-1 outline-action"
										: "opacity-70",
								)}
							>
								<TeamCrest
									id={champion.id}
									name={champion.name}
									className="size-4 max-w-full"
								/>
							</span>
						))}
					</span>
				)}
			</button>
		</Tooltip>
	);
}
