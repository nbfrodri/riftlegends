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

const estimatedIn = (who: RadarPlayer, keys: readonly PlayerAttribute[]) =>
	keys.filter((key) => who.estimated?.includes(key));

export function AttributeRadar({
	players: all,
	size,
}: {
	/** The player first, then up to three to compare with. */
	players: readonly RadarPlayer[];
	/** Width and height in px; without it, the chart fills its box. */
	size?: number;
}) {
	const { t, i18n } = useTranslation();
	const players = all.slice(0, MAX_SERIES);
	const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
	const names = (keys: readonly PlayerAttribute[]) =>
		list.format(keys.map((key) => t(`draft.board.attr.${key}`)));
	const keysOf = new Map<string, readonly PlayerAttribute[]>(ATTRIBUTE_AREAS);

	/**
	 * The axis tooltip: what it averages and which values are estimated, said
	 * once for players who share the same estimates.
	 */
	const help = (keys: readonly PlayerAttribute[]) => {
		const shared = new Map<
			string,
			{ keys: PlayerAttribute[]; who: string[] }
		>();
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

	const axes: RadarAxisData[] = ATTRIBUTE_AREAS.map(([area, keys]) => ({
		key: area,
		label: t(`draft.board.area.${area}`),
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
