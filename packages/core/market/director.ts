import { ceilDiv } from "../math/int";

// How well a sporting director negotiates (plan 30, D2; #1621). They ask what
// the user would ask and hear the same answers: what their level changes is how
// much over the figure asked for they give to close it.

/**
 * What a director of `level` gives over what is asked for, in tenths of a
 * percent. Provisional: nothing at level 100 and a tenth of it at level 0.
 */
export const concessionOf = (level: number) => 100 - level;

/**
 * The same with a free agent, whatever the level: they choose between clubs, so
 * giving less would lose people that a worse director signs.
 */
export const FREE_AGENT_CONCESSION = 100;

/** What is offered when they ask for `amount`, with that `concession` over it. */
export const conceded = (amount: number, concession: number) =>
	amount + ceilDiv(amount * concession, 1000);
