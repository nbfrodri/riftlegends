import { type Contest, paid } from "../contests/contest";

/**
 * A contest of the tests that ends the game as minute `minute` begins, at
 * its second 0: red's nexus falls, whatever the rest of the game does.
 */
export const nexusAt = (minute: number): Contest => ({
	id: 9999,
	due: (state) => state.minute === minute,
	window: () => [0, 1],
	resolve: () => [
		{
			kind: "nexus",
			side: "blue",
			zone: "base-red",
			second: 0,
			kills: [],
			gold: paid("blue", 0),
			chance: 5000,
			causes: [],
		},
	],
});
