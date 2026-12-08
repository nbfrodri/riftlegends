// Damage corrections for hybrid champions that the tooltip rule cannot
// classify (#1047). An entry wins over the rule and is published with the
// source `manual`. The reasons come from the League of Legends Wiki ability
// pages (community data, CC BY-SA: https://wiki.leagueoflegends.com).

interface ManualDamage {
	/** Why the rule gets it wrong, with the wiki page it comes from. */
	reason: string;
	/** Forces physical or magic when the wiki's adaptive type says so; hybrids stay mixed. */
	damage?: "physical" | "magic";
	/** Replaces the rule's split (physical, magic, true) when it is far off. */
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
			"basic attacks deal 80 % magic and 20 % true damage, Q and R magic, the package physical (wiki: Corki)",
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
	Irelia: {
		damage: "physical",
		reason:
			"passive, E and R deal magic damage but her Q and W are physical; adaptive type physical (wiki: Irelia)",
	},
	Tristana: {
		damage: "physical",
		reason:
			"W, R and the E detonation deal magic damage, Q is a buff and E is physical; adaptive type physical (wiki: Tristana)",
	},
	Fizz: {
		damage: "magic",
		reason:
			"Q deals physical and magic damage, W, E and R are magic; adaptive type magic (wiki: Fizz)",
	},
	Sylas: {
		damage: "magic",
		reason:
			"passive, Q, W and E are magic; adaptive type magic (wiki: Sylas)",
	},
	Teemo: {
		damage: "magic",
		reason:
			"Q, E and R are magic, so the marksman attack weight misleads the rule; adaptive type magic (wiki: Teemo)",
	},
	Viktor: {
		damage: "magic",
		reason:
			"Q, E and R are magic; adaptive type magic (wiki: Viktor)",
	},
	Kassadin: {
		damage: "magic",
		reason:
			"Q, W, E and R are magic; adaptive type magic (wiki: Kassadin)",
	},
	Nidalee: {
		damage: "magic",
		reason:
			"spear, traps and the cougar abilities are magic; adaptive type magic (wiki: Nidalee)",
	},
	Evelynn: {
		damage: "magic",
		reason:
			"Q, W and E are magic and R is true; adaptive type magic (wiki: Evelynn)",
	},
	Gwen: {
		damage: "magic",
		reason:
			"passive, Q, E and R are magic and Q adds true damage; adaptive type magic (wiki: Gwen)",
	},
};
