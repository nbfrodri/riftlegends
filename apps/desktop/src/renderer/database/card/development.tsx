import {
	AGE_ROLE_SHIFT,
	ageChanges,
	PLAYER_ATTRIBUTES,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DatabasePlayer } from "../database-filters";

type Development = NonNullable<DatabasePlayer["development"]>;

export function AgeStages({ player }: { player: DatabasePlayer }) {
	const { t } = useTranslation();
	const year = player.development;
	if (!year) return null;
	const { min, max } = year.peak;
	const stages = ageChanges(year.age - AGE_ROLE_SHIFT[player.role]);
	const groups = {
		mechanics: t("draft.board.attr.mechanics"),
		laning: t("draft.board.area.lane"),
		reading: t("development.reading"),
		veterancy: t("development.veterancy"),
	};
	return (
		<div className="grid gap-1 text-[13px] leading-tight">
			<strong className="text-[15px]">
				{min === max
					? t("development.peak", { age: min })
					: t("development.range", { min, max })}
			</strong>
			<dl>
				{Object.entries(groups).map(([key, name]) => {
					const rate = stages[key as keyof typeof stages];
					return (
						<div key={key} className="flex flex-wrap justify-between gap-x-1">
							<dt className="text-muted">{name}</dt>
							<dd>
								{rate === 0
									? t("development.prime")
									: t(
											rate > 0
												? "market.reason.age.up"
												: "market.reason.age.down",
										)}
							</dd>
						</div>
					);
				})}
			</dl>
		</div>
	);
}

/** The change is in hundredths. Its visible step also includes past remainders. */
export function Changes({ year }: { year: Development }) {
	const { t, i18n } = useTranslation();
	const point = (n: number) =>
		(Math.abs(n) / 100).toLocaleString(i18n.language);
	const age = t(
		year.estimated ? "development.estimated" : "database.column.age",
	);
	const years = t("database.age.years", { age: year.age });
	return PLAYER_ATTRIBUTES.map((key) => {
		const change = year.changes?.[key];
		if (!change) return null;
		const [value, base, ethic, ceiling, training] = change;
		const name = t(`draft.board.attr.${key}`);
		const up = base > 0;
		const Icon = up ? ArrowUp : ArrowDown;
		const causes = [
			[`${age} (${years})`, base],
			[t("draft.board.attr.workEthic"), ethic],
			[t("development.ceiling"), ceiling],
			[t("shell.nav.training"), training],
		] as const;
		const describe = (name: string, n: number) =>
			t(n > 0 ? "development.add" : "development.subtract", {
				name,
				value: point(n),
			});
		return (
			<Tooltip
				key={key}
				focusable
				heading={name}
				content={causes
					.filter(([, n]) => n)
					.map(([label, n]) => describe(label, n))
					.join(". ")}
			>
				<span
					role="img"
					aria-label={t(up ? "development.up" : "development.down", {
						name,
						value,
					})}
					className="flex min-w-0 items-center justify-between gap-1 bg-surface px-2 py-1 text-[13px] leading-tight focus-visible:outline-2 focus-visible:outline-action"
				>
					{name}
					<b
						className={`flex items-center text-[18px] tabular-nums ${up ? "text-good" : "text-bad"}`}
					>
						<Icon size={16} aria-hidden />
						{value}
					</b>
				</span>
			</Tooltip>
		);
	});
}
