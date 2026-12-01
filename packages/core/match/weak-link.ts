import { max } from "../math";

/** Value from which the weak-link curve stops counting twice (decision 3 of #762). */
const WEAK_LINK = 50;

/**
 * Below 50, what a player lacks counts twice, and it never goes below 0: one
 * poor link drags the play down. Composure and communication follow it (#767,
 * #768); from 50 on the value is as it is.
 */
export const weakLink = (value: number) =>
	value >= WEAK_LINK ? value : max(0, 2 * value - WEAK_LINK);
