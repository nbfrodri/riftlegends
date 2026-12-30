import type { StageRaceView } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Check, CircleDashed, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { small } from "./section";

// Whether the team is in the places that go on, over its table (#2232).

type Place = StageRaceView["places"][number];

/** «Playoffs, 6 plazas»: what the places of a range give and how many. */
function placesText(
	t: Translate,
	{ from, to, reach }: Place,
	final: string,
): string {
	const count = to - from + 1;
	if (reach === "out") return t("career.home.race.outPlaces", { count });
	return t("career.home.race.places", {
		stage: reach === "in" ? final : t("career.home.race.playInStage"),
		count,
	});
}

export function RaceLine({
	race: { to, places, reach, settled },
	stageOf,
}: {
	race: StageRaceView;
	stageOf: (stage: string) => string;
}) {
	const { t } = useTranslation();
	const texts = places.map((place) => placesText(t, place, stageOf(to)));
	const word =
		reach && t(`career.home.race.${reach}${settled ? "Settled" : "Now"}`);
	const ends = { in: Check, playIn: Check, out: X } as const;
	const Icon = reach && settled ? ends[reach] : CircleDashed;
	return (
		<Tooltip
			extra={texts.map((text) => (
				<span key={text} className="block">
					{text}
				</span>
			))}
		>
			<p
				className={cn(
					small,
					"flex min-w-0 items-center justify-between gap-2 bg-panel px-3 py-1 leading-tight",
				)}
			>
				{word && (
					<span
						className={cn(
							"flex shrink-0 items-center gap-1.5 font-semibold",
							settled && (reach === "out" ? "text-bad" : "text-good"),
						)}
					>
						<Icon aria-hidden="true" className="size-3.5 shrink-0" />
						{word}
					</span>
				)}
				{/* The best places on sight; the rest are in the tooltip. */}
				<span aria-hidden="true" className="min-w-0 truncate text-muted">
					{texts[0]}
				</span>
				<span className="sr-only">{texts.join(". ")}</span>
			</p>
		</Tooltip>
	);
}
