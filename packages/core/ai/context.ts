import type { AiContent, Side } from "@rift-legends/contracts";
import type { Fearless } from "../draft-rules/availability";
import type { Order } from "../draft-rules/order";
import type { ObjectivePlan } from "./components/map-side";

export interface AiContext {
	readonly content: AiContent;
	readonly team: string;
	readonly rival: string;
	/** Whether the team picks first or last, whatever its map side (issue #305). */
	readonly order: Order;
	/** The team's map side: its pits ask for an objective plan (issue #364). */
	readonly side: Side;
	/** The team's own objective plan, from its coach; none follows its side. */
	readonly plan?: ObjectivePlan | undefined;
	readonly step: number;
	readonly picks: Readonly<Record<string, readonly string[]>>;
	readonly bans: readonly (string | null)[];
	readonly fearless: Fearless;
	readonly game: number;
	/** Wins in [team, rival] order. */
	readonly wins: readonly [number, number];
	readonly winsNeeded: number;
	readonly knowsRivalPools: boolean;
	/** Whether a pick of a main counts 3 points instead of 4: mains are barely played better than the rest of the pool (#2256). */
	readonly readsMastery?: boolean | undefined;
}

export interface Component {
	readonly key: string;
	readonly points: number;
}

export function nonzeroComponents(
	scores: Readonly<Record<string, number>>,
): Component[] {
	const components: Component[] = [];
	for (const key in scores) {
		const points = scores[key] as number;
		if (points !== 0) components.push({ key, points });
	}
	return components;
}
