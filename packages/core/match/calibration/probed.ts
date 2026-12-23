import type {
	MatchContent,
	PlayerAttribute,
	Role,
} from "@rift-legends/contracts";
import type { MatchSetup } from "../state";
import { setup } from "./scenarios";

/**
 * The control `base` of a paired probe, with team `a`'s `role` at `value` in
 * one attribute; team `b` keeps the pool's 60. Team `a` plays blue on even
 * seeds and red on odd ones.
 */
export function probed(
	base: MatchSetup,
	role: Role,
	attribute: PlayerAttribute,
	value: number,
): MatchSetup {
	const match: MatchContent = {
		...base.match,
		players: base.match.players.map((p) =>
			p.id === `a-${role}`
				? { ...p, attributes: { ...p.attributes, [attribute]: value } }
				: p,
		),
	};
	const swap = base.seed % 2 === 1;
	const blue = swap ? base.red : base.blue;
	const red = swap ? base.blue : base.red;
	return setup(base.seed, base.draft, match, blue, red);
}
