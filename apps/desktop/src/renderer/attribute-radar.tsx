import type { EstimatedTrait, PlayerAttribute } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { ATTRIBUTE_AREAS, areaAverage } from "./attribute-areas";
import { MAX_SERIES, type RadarAxisData, SeriesRadar } from "./series-radar";

// The attribute radar (#858): one axis per area of the player card, each the
// average of its attributes, for 1 to 4 players (plan 42, E7). The screen
// reader hears each axis with every player's value.

export interface RadarPlayer {
	handle: string;
	attributes: Readonly<Record<PlayerAttribute, number>>;
	estimated?: readonly EstimatedTrait[] | undefined;
}

export function AttributeRadar({
	players: all,
	size,
}: {
	/** The player first, then up to three to compare with. */
	players: readonly RadarPlayer[];
	/** Width and height in px; without it, the chart fills its box. */
	size?: number;
}) {
	const { t } = useTranslation();
	return (
		<AreaRadar
			people={all}
			areas={ATTRIBUTE_AREAS}
			heading={(area) => t(`draft.board.area.${area}`)}
			name={(key) => t(`draft.board.attr.${key}`)}
			size={size}
		/>
	);
}
type Profile<K extends string> = {
	handle: string;
	attributes: Readonly<Record<K, number>>;
	estimated?: readonly string[] | undefined;
};
export function AreaRadar<K extends string, A extends string>({
	people: all,
	areas,
	heading,
	name,
	size,
}: {
	people: readonly Profile<K>[];
	areas: readonly (readonly [A, readonly K[]])[];
	heading: (area: A) => string;
	name: (key: K) => string;
	size?: number | undefined;
}) {
	const estimatedIn = (who: Profile<K>, keys: readonly K[]) =>
		keys.filter((key) => who.estimated?.includes(key));
	const { t, i18n } = useTranslation();
	const players = all.slice(0, MAX_SERIES);
	const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
	const names = (keys: readonly K[]) => list.format(keys.map(name));
	const keysOf = new Map<string, readonly K[]>(areas);

	/**
	 * The axis tooltip: what it averages and which values are estimated, said
	 * once for players who share the same estimates.
	 */
	const help = (keys: readonly K[]) => {
		const shared = new Map<string, { keys: K[]; who: string[] }>();
		for (const who of players) {
			const guessed = estimatedIn(who, keys);
			if (guessed.length === 0) continue;
			const entry = shared.get(guessed.join()) ?? { keys: guessed, who: [] };
			entry.who.push(who.handle);
			shared.set(guessed.join(), entry);
		}
		return [
			t("playerRadar.average", { list: names(keys) }),
			...[...shared.values()].map(({ keys: guessed, who }) =>
				guessed.length === keys.length
					? t("playerRadar.allEstimated", { handles: list.format(who) })
					: t("playerRadar.estimatedFor", {
							handles: list.format(who),
							list: names(guessed),
						}),
			),
		].join(" ");
	};

	const axes: RadarAxisData[] = areas.map(([area, keys]) => ({
		key: area,
		label: heading(area),
		help: help(keys),
		values: players.map((who) => areaAverage(who.attributes, keys)),
	}));

	/** What the screen reader hears for one axis. */
	const read = (axis: RadarAxisData) => {
		const keys = keysOf.get(axis.key) ?? [];
		const note = t("playerRadar.includesEstimated");
		const values = players.map((who, index) => {
			const value = axis.values[index];
			const guessed = estimatedIn(who, keys).length > 0;
			if (players.length === 1)
				return guessed ? `${value}, ${note}` : `${value}`;
			return `${who.handle} ${value}${guessed ? ` (${note})` : ""}`;
		});
		return `${axis.label}: ${values.join(", ")}`;
	};

	return (
		<SeriesRadar
			axes={axes}
			series={players.map((who) => ({ name: who.handle }))}
			label={t("playerRadar.label", {
				handles: list.format(players.map((who) => who.handle)),
			})}
			read={read}
			size={size}
		/>
	);
}
