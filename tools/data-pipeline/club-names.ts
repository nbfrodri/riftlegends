// Plan 17, C3 (#1615, #1980): one club under all its names. A new name, or an
// organisation that takes the club with its players, is not a change of club;
// a spell in the club's own academy is not either.

/**
 * Former names, by the present one: Leaguepedia's `TeamRenames` and
 * `Teams.RenamedTo`, and the pages that redirect to the club's. When two clubs
 * merged, only the one that kept its place: before that they were two clubs.
 */
const formerNames: Readonly<Record<string, readonly string[]>> = {
	"AOE Esports": ["AOE Gold"],
	"AXIZ CREST": ["Crest Gaming Act"],
	"Anyone's Legend": ["Rogue Warriors"],
	Astralis: ["Origen"],
	"BNK FEARX": ["SANDBOX Gaming", "Liiv SANDBOX", "FearX"],
	"Burst The Sky Esports": ["Percent Esports"],
	"CERBERUS Esports (Vietnamese Team)": ["Hall of Fame", "Cube Adonis"],
	"DN SOOPers": ["Afreeca Freecs", "Kwangdong Freecs", "DN Freecs"],
	Dignitas: ["Clutch Gaming", "Team Dignitas EU"],
	"Dopamina E-Sport": ["CHICAGO BULAS"],
	"Dplus Kia": ["DAMWON Gaming", "DWG KIA"],
	"Fluxo W7M": ["Fluxo"],
	FlyQuest: ["FlyQuest NZXT"],
	GIANTX: ["Excel Esports"],
	Galions: ["Team GO"],
	"Gen.G": ["Samsung Galaxy", "KSV eSports"],
	"HANJIN BRION": [
		"BRION",
		"Brion Blade",
		"Fredit BRION",
		"OKSavingsBank BRION",
		"hyFresh Blade",
	],
	INTZ: ["Stellae Gaming"],
	"Ilha da Macacada Gaming": ["Razer Pichau Gaming"],
	Immortals: ["OpTic Gaming"],
	Isurus: ["Isurus Estral"],
	"KaBuM! Ilha das Lendas": ["KaBuM! Orange", "KaBuM! Esports"],
	"Keyd Stars": ["Vivo Keyd", "Vivo Keyd Stars"],
	"Kiwoom DRX": [
		"DRX",
		"DRX Shinhan Bank",
		"DragonX",
		"Incredible Miracle",
		"Kingzone DragonX",
		"Longzhu Gaming",
	],
	"LDLC OL": ["Team-LDLC"],
	"LNG Esports": ["Snake Esports"],
	"LYON (2024 American Team)": ["Rainbow7", "Movistar R7"],
	Liberty: ["ProGaming Esports", "Prodigy Esports", "Vorax", "Vorax Liberty"],
	LØS: ["Flamengo Esports", "Flamengo Los Grandes"],
	"MVK Esports": [
		"Dashing Buffalo",
		"MGN Vikings Esports",
		"Saigon Buffalo",
		"Vikings Esports (2023 Vietnamese Team)",
	],
	"Movistar KOI": ["Splyce", "MAD Lions", "MAD Lions KOI"],
	NRG: ["NRG Esports", "Counter Logic Gaming"],
	"Natus Vincere": ["Rogue (European Team)", "KOI (Spanish Team)"],
	"Ninjas in Pyjamas.CN": ["Victory Five"],
	"Nongshim RedForce": ["I Gaming Star", "ES Sharks", "Team Dynamics"],
	PENTAGRAM: ["Rampage"],
	"PSG Talon": ["TALON (Hong Kong Team)"],
	"PaiN Gaming": ["paiN Gaming"],
	"Papara SuperMassive": ["SuperMassive Blaze"],
	"QT DIG": ["Sengoku Gaming"],
	"RED Canids": ["INTZ Red"],
	"Rare Atom": ["Vici Gaming"],
	"SeolHaeOne Prince": ["Stardust (Korean Team)", "APK Prince"],
	Shifters: ["Team BDS"],
	"Spear Gaming": ["BeomSAMA Fan Club"],
	T1: ["SK Telecom T1", "SK Telecom T1 2", "SK Telecom T1 K"],
	"Team Imagine": ["Magnetic"],
	"Team Secret Whales": ["Team Whales"],
	"ThunderTalk Gaming": ["SinoDragon Gaming", "Dominus Esports"],
	"Top Esports": ["Topsports Gaming"],
	"Ultra Prime": ["eStar (Chinese Team)"],
	"WLGaming Esports": ["Future Perfect WLGaming"],
	"Weibo Gaming": ["Suning"],
	Winners: ["Ever8 Winners"],
};

/** Academies and second teams that `academySuffix` alone does not take to their club. */
const academies: Readonly<Record<string, readonly string[]>> = {
	"100 Thieves": ["100 Thieves Next"],
	"Beşiktaş Esports": ["Beşiktaş"],
	"DetonatioN FocusMe": ["DetonatioN RabbitFive"],
	"Echo Fox": ["Delta Fox"],
	"Evil Geniuses.NA": ["Evil Geniuses", "Evil Geniuses Prodigies"],
	"FC Schalke 04 Esports": ["FC Schalke 04 Evolution"],
	"Fenerbahçe Esports": ["Fenerbahçe"],
	"Flash Wolves": ["Flash Husky"],
	Fnatic: ["Fnatic TQ"],
	"FunPlus Phoenix": ["FunPlus Phoenix Blaze"],
	"G2 Esports": ["G2 Arctic", "G2 NORD"],
	GIANTX: ["GIANTX PRIDE", "GIANTX iTero"],
	"Gen.G": ["Gen.G Global", "Gen.G Scholars"],
	"Ground Zero Gaming": ["Ground Zero"],
	INTZ: ["INTZ.Genesis"],
	"J Team": ["J Team 2"],
	"JD Gaming": ["Joy Dream"],
	"KT Rolster": ["KT Rolster Arrows"],
	"KaBuM! Ilha das Lendas": ["KaBuM!"],
	"Karmine Corp": ["Karmine Corp Blue"],
	"LNG Esports": ["LNG"],
	LØS: ["Flamengo"],
	MAMMOTH: ["Mammoth"],
	"MVK Esports": ["MGN Vikings"],
	"Misfits Gaming": ["Misfits Premier"],
	"Movistar KOI": ["MAD Lions Madrid"],
	NRG: ["CLG"],
	"Natus Vincere": ["AGO ROGUE", "Rogue Esports Club"],
	"Ninjas in Pyjamas.CN": ["Ji Jie Hao", "V5 87", "Young Ninjas"],
	"Nongshim RedForce": ["Nongshim Esports"],
	"Oh My God": ["Oh My Dream"],
	"PSG Talon": ["TALON"],
	"Papara SuperMassive": ["SuperMassive"],
	"RED Canids": ["RED"],
	"Rare Atom": ["Rare Atom Period", "Vici Gaming Potential"],
	"Rensga Esports": ["Rensga"],
	"Royal Bandits": ["Royal Youth"],
	"Royal Never Give Up": ["Royal Club", "Star Horn Royal Club"],
	"SK Gaming": ["SK Gaming Prime"],
	"Shadow Battlica": ["Shadow EK"],
	T1: ["T1 Esports", "T1 Esports Academy"],
	"Team Liquid": ["Team Liquid First"],
	"Team Vitality": ["Vitality.Bee"],
	"Team WE": ["Mighty Eagle"],
	"Top Esports": ["King of Future"],
	"Weibo Gaming": ["Suning-S"],
	"ahq eSports Club": ["ahq Fighter"],
};

const presentName = new Map(
	[formerNames, academies].flatMap((table) =>
		Object.entries(table).flatMap(([club, names]) =>
			names.map((name) => [name, club] as const),
		),
	),
);

const academySuffix =
	/[ .](?:Academy|Amateur|Challengers?|Junior|Rookies?|Young(?: Team)?|Youth(?: Team)?)$/;

/** The club behind a team name of any year, by its present name. */
export function presentClub(name: string) {
	const parent = name.replace(academySuffix, "");
	return presentName.get(name) ?? presentName.get(parent) ?? parent;
}
