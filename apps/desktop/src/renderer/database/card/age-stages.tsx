import {
	AGE_GROUPS,
	AGE_ROLE_SHIFT,
	ageChanges,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import type { DatabasePlayer } from "../database-filters";

// Where a player's age has him in each group of attributes (plan 16, E18): the
// curve of the core without his own peak, which has its line.

export const AGE_GROUP_KEYS = Object.keys(
	AGE_GROUPS,
) as (keyof typeof AGE_GROUPS)[];

/** A hill for each group, with him on his way up, at the top or going down. */
const STAGES = {
	up: { x: 12, y: 10, color: "text-good", text: "market.reason.age.up" },
	prime: { x: 24, y: 3.5, color: "text-text", text: "development.prime" },
	down: { x: 36, y: 10, color: "text-bad", text: "market.reason.age.down" },
} as const;

const stageOf = (rate: number) =>
	STAGES[rate > 0 ? "up" : rate < 0 ? "down" : "prime"];

export function useAgeGroupName() {
	const { t } = useTranslation();
	const names = {
		mechanics: t("draft.board.attr.mechanics"),
		laning: t("draft.board.area.lane"),
		reading: t("development.reading"),
		veterancy: t("development.veterancy"),
	};
	return (group: keyof typeof names) => names[group];
}

export function AgeStages({ player }: { player: DatabasePlayer }) {
	const { t } = useTranslation();
	const groupName = useAgeGroupName();
	const { development, role } = player;
	if (!development) return null;
	const rates = ageChanges(development.age - AGE_ROLE_SHIFT[role]);
	return (
		<ul className="flex justify-between">
			{AGE_GROUP_KEYS.map((group) => {
				const { x, y, color, text } = stageOf(rates[group]);
				const name = groupName(group);
				const stage = t(text);
				return (
					<Tooltip key={group} focusable content={stage}>
						<li
							aria-label={t("draft.board.averageValue", { name, value: stage })}
							className="grid justify-items-center gap-1 text-[12px] text-muted leading-none"
						>
							<svg
								viewBox="0 0 48 18"
								aria-hidden="true"
								className={cn("w-12", color)}
							>
								<path
									d="M2 16C13 16 14 3.5 24 3.5S35 16 46 16"
									fill="none"
									strokeWidth="2"
									className="stroke-line"
								/>
								<circle cx={x} cy={y} r="3.5" fill="currentColor" />
							</svg>
							{name}
						</li>
					</Tooltip>
				);
			})}
		</ul>
	);
}

/** One age when it is known, and otherwise the years it is among. */
export function Peak({ player: { development } }: { player: DatabasePlayer }) {
	const { t } = useTranslation();
	if (!development) return null;
	const { min, max } = development.peak;
	if (min === max) return <span>{t("development.peak", { age: min })}</span>;
	return (
		<Tooltip focusable content={t("draft.board.estimated")}>
			<span>{t("development.peak", { age: `${min}–${max}` })}</span>
		</Tooltip>
	);
}
