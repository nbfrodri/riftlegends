// The colours of each club in the covers of the news (#2255): its field, which
// goes behind its people, and its zone, the dark side its crest stands on.
// They are our own table, checked by eye, as some logos have no colour or have
// it where a program cannot tell it from their edges. It is not content: a
// change here never makes a new version of it.

interface ClubColours {
	readonly field: string;
	readonly zone: string;
}

/** The dark that goes with any colour, and the light for a dark crest. */
export const NIGHT = "#0b0e17";
export const LIGHT = "#e9edf8";

/** For the logos in black and white, or grey. */
const WHITE: ClubColours = { field: LIGHT, zone: NIGHT };

const COLOURS = new Map<string, ClubColours>(
	Object.entries({
		// LCK
		"Gen.G": { field: "#d2b782", zone: "#313134" },
		T1: { field: "#e20b2c", zone: "#371d26" },
		"Hanwha Life Esports": { field: "#f37321", zone: "#382728" },
		"Dplus Kia": WHITE,
		"KT Rolster": { field: "#f53226", zone: "#3a2027" },
		"BNK FEARX": { field: "#ae8e01", zone: NIGHT },
		"HANJIN BRION": { field: "#45805f", zone: "#1a272c" },
		"Nongshim RedForce": { field: "#de2025", zone: "#361e26" },
		"Kiwoom DRX": WHITE,
		"DN SOOPers": { field: "#2161f5", zone: NIGHT },
		// LPL
		"Bilibili Gaming": { field: "#34cff3", zone: "#1c3444" },
		"Anyone's Legend": { field: "#c63433", zone: NIGHT },
		"Top Esports": { field: "#fe3f24", zone: "#3b2227" },
		"Ninjas in Pyjamas.CN": { field: "#ccf114", zone: "#2f3a2e" },
		"LNG Esports": { field: "#1583cb", zone: "#17283e" },
		"JD Gaming": { field: "#cf1c35", zone: NIGHT },
		"Weibo Gaming": { field: "#e4161d", zone: "#371e25" },
		"Invictus Gaming": WHITE,
		"LGD Gaming": { field: "#f83531", zone: "#3a2128" },
		"Team WE": { field: "#e42125", zone: "#371e26" },
		"Ultra Prime": { field: "#625cda", zone: NIGHT },
		"Oh My God": { field: "#fd9e34", zone: "#382e2b" },
		"ThunderTalk Gaming": { field: "#1fa9e8", zone: "#192e43" },
		"EDward Gaming": WHITE,
		// LEC
		"G2 Esports": WHITE,
		"Karmine Corp": { field: "#00e7ff", zone: "#1c3846" },
		"Movistar KOI": { field: "#4b9bec", zone: "#1c2c43" },
		"Team Vitality": { field: "#e8e80a", zone: "#33392d" },
		"Natus Vincere": { field: "#ead900", zone: "#34372c" },
		GIANTX: WHITE,
		Fnatic: { field: "#ff5900", zone: "#3a2527" },
		"SK Gaming": WHITE,
		Shifters: { field: "#7f58bf", zone: NIGHT },
		"Team Heretics": { field: "#b68a10", zone: "#2c2a27" },
		// LCP
		"Team Secret Whales": WHITE,
		"Deep Cross Gaming": { field: "#1a6ed7", zone: "#162540" },
		"GAM Esports": { field: "#febd10", zone: "#38322b" },
		"CTBC Flying Oyster": { field: "#d5a226", zone: "#312e2a" },
		"Fukuoka SoftBank HAWKS gaming": WHITE,
		"MVK Esports": WHITE,
		"Ground Zero Gaming": { field: "#87d82c", zone: "#24362c" },
		"DetonatioN FocusMe": { field: "#1d62f5", zone: "#152345" },
		// LCS
		"LYON (2024 American Team)": { field: "#b99e78", zone: "#2d2d31" },
		"Team Liquid": WHITE,
		Cloud9: { field: "#00aeef", zone: "#192f44" },
		FlyQuest: { field: "#02894b", zone: "#15292a" },
		Sentinels: { field: "#d20c3a", zone: NIGHT },
		"Shopify Rebellion": WHITE,
		Disguised: { field: "#fab34f", zone: "#37312e" },
		Dignitas: { field: "#ffcd00", zone: "#38352c" },
		// CBLOL
		FURIA: WHITE,
		LØS: { field: "#f05831", zone: "#382428" },
		LOUD: { field: "#68f75e", zone: "#213b31" },
		"RED Canids": { field: "#e62a42", zone: "#371f29" },
		"Fluxo W7M": { field: "#a846e2", zone: NIGHT },
		"Keyd Stars": { field: "#8857b2", zone: LIGHT },
		"PaiN Gaming": { field: "#ed314a", zone: "#38202a" },
		Leviatan: WHITE,
	}),
);

/** Of a club without colours of its own, as the made-up ones. */
const NEUTRAL: ClubColours = { field: "#8792a8", zone: NIGHT };

export const clubColours = (club: string) => COLOURS.get(club) ?? NEUTRAL;

/** The zone of a club next to another one's colour: always dark. */
export function darkZone(club: string) {
	const { zone } = clubColours(club);
	return zone === LIGHT ? NIGHT : zone;
}

/** What a crest is on over `ground`: a light plate, if it needs one there. */
export const crestGround = (club: string, ground: string) =>
	clubColours(club).zone === LIGHT ? LIGHT : ground;

/** `share` percent of a colour in the dark: of who has lost or leaves. */
export const inTheDark = (colour: string, share: number) =>
	`color-mix(in oklab, ${colour} ${share}%, ${NIGHT})`;

/** Under this, in RGB, two fields next to each other look like one. */
const ALIKE = 90;
const channels = (colour: string) =>
	[1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));

/** Whether the fields of two clubs would be taken for the same. */
export function areAlike(one: string, other: string) {
	const second = channels(clubColours(other).field);
	const apart = channels(clubColours(one).field).map(
		(value, at) => value - (second[at] ?? 0),
	);
	return Math.hypot(...apart) < ALIKE;
}
