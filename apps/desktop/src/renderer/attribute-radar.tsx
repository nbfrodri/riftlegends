import type { PlayerAttribute } from "@rift-legends/contracts";

export interface RadarPlayer {
	handle: string;
	attributes: Readonly<Record<PlayerAttribute, number>>;
	estimated?: readonly PlayerAttribute[] | undefined;
}

export function AttributeRadar(_props: {
	player: RadarPlayer;
	compare?: RadarPlayer | undefined;
	size?: number;
}) {
	return null;
}
