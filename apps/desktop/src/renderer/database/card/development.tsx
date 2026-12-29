import {
	type ContentDatabase,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { sentences } from "./card-groups";

// What the last preseason changed of a player's attributes (plan 16, E17), for
// the wheel of his card and for the report of the squad.

type Development = NonNullable<
	ContentDatabase["players"][number]["development"]
>;

export interface Change {
	readonly up: boolean;
	readonly before: number;
	/** Part of the change each, in hundredths of a point. */
	readonly causes: readonly { readonly name: string; readonly part: number }[];
}

/** Those that are seen with one decimal. */
const seen = (causes: Change["causes"]) =>
	causes.filter(({ part }) => Math.round(Math.abs(part) / 10) > 0);

/** What each cause did to `changes` on average, as they share them. */
export const sharedCauses = (changes: readonly Change[]): Change["causes"] =>
	(changes[0]?.causes ?? []).map(({ name }, index) => ({
		name,
		part:
			changes.reduce((sum, { causes }) => sum + (causes[index]?.part ?? 0), 0) /
			changes.length,
	}));

/** By attribute. What was left over from other years moves the figure too. */
export function changesOf(
	{ age, estimated, last }: Development,
	t: Translate,
): ReadonlyMap<PlayerAttribute, Change> {
	const years = t("database.age.years", { age });
	const ageName = t(
		estimated ? "development.estimated" : "database.column.age",
	);
	return new Map(
		PLAYER_ATTRIBUTES.flatMap((key) => {
			const change = last?.changes[key];
			const before = last?.before[key];
			if (!change || before === undefined) return [];
			const [, base, ethic, ceiling, training] = change;
			const causes = [
				{ name: `${ageName} (${years})`, part: base },
				{ name: t("draft.board.attr.workEthic"), part: ethic },
				{ name: t("development.ceiling"), part: ceiling },
				{ name: t("shell.nav.training"), part: training },
			];
			// The other parts never turn the age's around: the core proves it.
			return [[key, { up: base > 0, before, causes }] as const];
		}),
	);
}

/** «Mecánicas, sube a 71», and the causes, for the screen reader. */
export function useChangeWords() {
	const { t, i18n } = useTranslation();
	const points = pointsIn(i18n.language);
	return {
		title: (name: string, value: number, up: boolean) =>
			t(up ? "development.up" : "development.down", { name, value }),
		causes: ({ causes }: Pick<Change, "causes">) =>
			sentences(
				seen(causes).map(({ name, part }) =>
					t(part > 0 ? "development.add" : "development.subtract", {
						name,
						value: points(part),
					}),
				),
			),
	};
}

/** Hundredths as points with one decimal, without their sign. */
export const pointsIn = (language: string) => (part: number) =>
	(Math.round(Math.abs(part) / 10) / 10).toLocaleString(language);

export const changeColor = (up: boolean) => (up ? "text-good" : "text-bad");

export function ChangeArrow({
	up,
	size,
	...place
}: {
	up: boolean;
	size: number;
	/** Inside a drawing. */
	x?: number;
	y?: number;
}) {
	const Icon = up ? ArrowUp : ArrowDown;
	return (
		<Icon
			{...place}
			size={size}
			strokeWidth={3}
			aria-hidden
			className={cn("shrink-0", changeColor(up))}
		/>
	);
}

/** Each cause with how much it adds or takes; `useChangeWords` reads it. */
export function Causes({ causes }: Pick<Change, "causes">) {
	const { i18n } = useTranslation();
	const points = pointsIn(i18n.language);
	return (
		<span aria-hidden="true" className="grid gap-1.5 text-[13px] leading-tight">
			{seen(causes).map(({ name, part }) => (
				<span key={name} className="flex items-center justify-between gap-3">
					<span className="text-muted">{name}</span>
					<b className="flex items-center gap-0.5 tabular-nums">
						<ChangeArrow up={part > 0} size={13} />
						{points(part)}
					</b>
				</span>
			))}
		</span>
	);
}
