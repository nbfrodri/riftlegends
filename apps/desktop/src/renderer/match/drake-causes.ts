import type { Drake, MatchEvent, Side } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";

/** The dragons each side has taken; without types in older logs (#910). */
export type DrakesTaken = Readonly<Record<Side, readonly Drake[]>>;

export const NO_DRAKES: DrakesTaken = { blue: [], red: [] };

/** The dragons each side had as each event began, in the events' order. */
export function drakesBefore(events: readonly MatchEvent[]): DrakesTaken[] {
	let taken = NO_DRAKES;
	return events.map(({ kind, side, drake }) => {
		const before = taken;
		if (kind === "dragon" && drake)
			taken = { ...taken, [side]: [...taken[side], drake] };
		return before;
	});
}

/**
 * Dragons of one side that give it the soul, the type of the last one. The
 * core has the same rule, but the renderer runs none of its code.
 */
const SOUL = 4;

/** Whether `event` is the dragon that completes its side's soul (#913). */
export const completesSoul = (
	{ kind, side, drake }: Pick<MatchEvent, "kind" | "side" | "drake">,
	before: DrakesTaken,
) => kind === "dragon" && !!drake && before[side].length === SOUL - 1;

/** «infernal y nube ×2»: the types in the order they fell. */
export const typesText = (
	drakes: readonly Drake[],
	t: Translate,
	list: Intl.ListFormat,
) =>
	list.format(
		[...new Set(drakes)].map((drake) => {
			const name = t(`draft.match.drake.name.${drake}`);
			const count = drakes.filter((taken) => taken === drake).length;
			return count > 1 ? t("draft.match.drake.times", { name, count }) : name;
		}),
	);

/**
 * The words for a cause of an event `side` won. Each drake type weighs in its
 * own contests (#911), so the dragons and the soul say the types of the side
 * the cause favours.
 */
export function causeText(
	{ key, points }: MatchEvent["causes"][number],
	{ side, drakes }: { side: Side; drakes: DrakesTaken },
	t: Translate,
	list: Intl.ListFormat,
): string {
	const rival = side === "blue" ? "red" : "blue";
	const own = drakes[points < 0 ? rival : side];
	const text = t(`draft.match.cause.${key}`, { defaultValue: key });
	if (key === "dragons" && own.length > 0)
		return t("draft.match.drake.taken", {
			cause: text,
			types: typesText(own, t, list),
		});
	// The soul is the map's, the type of the last dragon of its side.
	const soul = own.at(-1);
	return key === "soul" && soul ? t(`draft.match.drake.soul.${soul}`) : text;
}
