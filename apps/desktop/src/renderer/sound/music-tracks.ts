/**
 * The bundled background music (#835): free tracks from OpenGameArt, CC0 or
 * CC BY, played offline. Credits, NOTICE.md and `public/music/License.txt`
 * cite each one; a guard test keeps them and the files in step.
 */
export const MUSIC_TRACKS = [
	{
		id: "synthwaveHouse",
		title: "Synthwave House Loop",
		author: "Fupi",
		file: "synthwave-house-loop.ogg",
		url: "https://opengameart.org/content/synthwave-house-loop",
		licence: "CC0 1.0",
		licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
	},
	{
		id: "menuMusic",
		title: "Menu Music",
		author: "wipics",
		file: "menu-music-loop.ogg",
		url: "https://opengameart.org/content/menu-music-1",
		licence: "CC0 1.0",
		licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
	},
	{
		id: "peaceAtLast",
		title: "Peace At Last (Loop)",
		author: "Trex0n (Cal McEachern)",
		file: "peace-at-last.ogg",
		url: "https://opengameart.org/content/peace-at-last-loop",
		licence: "CC0 1.0",
		licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
	},
	{
		id: "menuLoopsEuro",
		title: "Menu Loops (euro)",
		author: "Yubatake",
		file: "menu-loops-euro.ogg",
		url: "https://opengameart.org/content/menu-loops",
		licence: "CC BY 4.0",
		licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
	},
	// #1036
	{
		id: "spaceCity",
		title: "Space City",
		author: "MintoDog",
		file: "space-city.ogg",
		url: "https://opengameart.org/content/space-city",
		licence: "CC0 1.0",
		licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
	},
	{
		id: "hyperton",
		title: "Hyperton",
		author: "Sudocolon",
		file: "hyperton.ogg",
		url: "https://opengameart.org/content/hyperton",
		licence: "CC0 1.0",
		licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
	},
	{
		id: "synthWave",
		title: "Synth Wave",
		author: "Pro Sensory",
		file: "synth-wave.ogg",
		url: "https://opengameart.org/content/synth-wave",
		licence: "CC0 1.0",
		licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
	},
	{
		id: "retroracingMenu",
		title: "Retroracing Menu (Synthwave)",
		author: "Bogart VGM",
		file: "retroracing-menu.ogg",
		url: "https://opengameart.org/content/retroracing-menu-synthwave",
		licence: "CC BY 4.0",
		licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
	},
] as const;

export type MusicTrack = (typeof MUSIC_TRACKS)[number];
export type MusicTrackId = MusicTrack["id"];
/** «All» plays every track in random order; a track id loops that one. */
export type MusicChoice = "all" | MusicTrackId;

export const isMusicChoice = (value: unknown): value is MusicChoice =>
	value === "all" || MUSIC_TRACKS.some((track) => track.id === value);
