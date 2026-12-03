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
] as const;

export type MusicTrack = (typeof MUSIC_TRACKS)[number];
export type MusicTrackId = MusicTrack["id"];
/** «All» plays every track in random order; a track id loops that one. */
export type MusicChoice = "all" | MusicTrackId;

export const isMusicChoice = (value: unknown): value is MusicChoice =>
	value === "all" || MUSIC_TRACKS.some((track) => track.id === value);
