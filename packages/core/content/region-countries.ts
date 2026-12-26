/**
 * The league of each country's region (plan 52, S6; #2046): whoever has its
 * nationality is local wherever that league gives residence. An estimate drawn
 * from the regions of Riot; a country without one leaves things to where the
 * player started.
 */
const COUNTRIES: Readonly<Record<string, string>> = {
	LCK: "KR",
	LPL: "CN",
	// Europe, Turkey, the former Soviet countries, the Middle East and North Africa.
	LEC:
		"AD AL AM AT AZ BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GE GR HR HU " +
		"IE IS IT KG KZ LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK " +
		"SM TJ TM TR UA UZ VA AE BH DZ EG IL IQ JO KW LB LY MA OM PS QA SA SY TN YE",
	LCS: "CA US",
	// The Latin American ones, in the second divisions the LCS and CBLOL share.
	LRN: "BZ CO CR CU DO EC GT HN MX NI PA PR SV VE",
	LRS: "AR BO CL PE PY UY",
	CBLOL: "BR",
	LCP: "AU BN HK ID JP KH LA MM MO MY NZ PH SG TH TW VN",
};

const LEAGUE_OF = new Map(
	Object.entries(COUNTRIES).flatMap(([league, codes]) =>
		codes.split(" ").map((code) => [code, league] as const),
	),
);

/** Where the players of the country `code` are at home, if it is known. */
export const leagueOfCountry = (code: string) => LEAGUE_OF.get(code);
