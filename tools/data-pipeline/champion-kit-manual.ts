// Damage corrections for hybrid champions that the tooltip rule cannot
// classify (#1047). An entry wins over the rule and is published with the
// source `manual`. The reasons come from the League of Legends Wiki ability
// pages (community data, CC BY-SA: https://wiki.leagueoflegends.com).

interface ManualDamage {
	/** Why the rule gets it wrong, with the wiki page it comes from. */
	reason: string;
	/** Replaces the rule's split (physical, magic, true) when it is far off. Each damaging ability weighs 12, shared by the damage types the wiki lists; basic attacks add 24 for marksmen, typed by the wiki, and nothing for mages. A split that reaches 70 % of a type labels the champion with it, otherwise mixed. */
	split?: readonly [number, number, number];
}

export const manualDamage: Readonly<Record<string, ManualDamage>> = {
	Kaisa: {
		reason:
			"Q and E evolve with AP, W and the passive deal magic damage and she builds hybrid on-hit (wiki: Kai'Sa)",
		split: [60, 40, 0],
	},
	Varus: {
		reason:
			"W and R are magic, Q and E physical; builds lethality, on-hit or AP (wiki: Varus)",
	},
	Corki: {
		reason:
			"basic attacks are physical plus true damage equal to 20 % AD, Q and W are magic, E and R physical; adaptive type physical, split from the ability weights (wiki: Corki)",
		split: [60, 33, 7],
	},
	Kayle: {
		reason:
			"on-hit and wave damage are magic, E and the empowered attacks add physical scaling (wiki: Kayle)",
	},
	Katarina: {
		reason:
			"Q, E and R are magic with AD scaling on the daggers and she builds AP and AD (wiki: Katarina)",
	},
	KogMaw: {
		reason:
			"basic attacks are physical, W on-hit and Q, E and R are magic (wiki: Kog'Maw)",
	},
	Fizz: {
		reason:
			"Q deals physical and magic damage, W, E and R are magic; adaptive type magic (wiki: Fizz)",
		split: [13, 87, 0],
	},
	Sylas: {
		reason: "passive, Q, W and E are magic; adaptive type magic (wiki: Sylas)",
		split: [0, 100, 0],
	},
	Teemo: {
		reason:
			"Q, E and R are magic, so the marksman attack weight misleads the rule; adaptive type magic (wiki: Teemo)",
		split: [0, 100, 0],
	},
	Viktor: {
		reason: "Q, E and R are magic; adaptive type magic (wiki: Viktor)",
		split: [0, 100, 0],
	},
	Kassadin: {
		reason: "Q, W, E and R are magic; adaptive type magic (wiki: Kassadin)",
		split: [0, 100, 0],
	},
	Nidalee: {
		reason:
			"spear, traps and the cougar abilities are magic; adaptive type magic (wiki: Nidalee)",
		split: [0, 100, 0],
	},
	Evelynn: {
		reason:
			"Q, W and E are magic and R is true; adaptive type magic (wiki: Evelynn)",
		split: [0, 75, 25],
	},
	Gwen: {
		reason:
			"passive, Q, E and R are magic and Q adds true damage; adaptive type magic (wiki: Gwen)",
		split: [0, 88, 12],
	},
};
