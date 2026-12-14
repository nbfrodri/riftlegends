// The v11 migration of a career's content copy (#1548): each champion says
// whether it is melee, which the fights read since. Frozen like the
// migration: the melee champions of this build, real (Riot's basic attack
// range of 250 or less, Data Dragon 16.23.1) and fictional (a frontline of 4
// or more), never the packaged content, which later builds may change.
import { z } from "zod";

/** The melee champions of this build; any other is ranged. */
const MELEE = new Set([
	"Aatrox",
	"Akali",
	"Alistar",
	"Ambessa",
	"Amumu",
	"Belveth",
	"Blitzcrank",
	"Braum",
	"Briar",
	"Camille",
	"Chogath",
	"Darius",
	"Diana",
	"DrMundo",
	"Ekko",
	"Evelynn",
	"Fiora",
	"Fizz",
	"Galio",
	"Gangplank",
	"Garen",
	"Gnar",
	"Gragas",
	"Gwen",
	"Hecarim",
	"Illaoi",
	"Irelia",
	"JarvanIV",
	"Jax",
	"Jayce",
	"KSante",
	"Kassadin",
	"Katarina",
	"Kayle",
	"Kayn",
	"Khazix",
	"Kled",
	"LeeSin",
	"Leona",
	"Locke",
	"Malphite",
	"Maokai",
	"MasterYi",
	"MonkeyKing",
	"Mordekaiser",
	"Naafiri",
	"Nasus",
	"Nautilus",
	"Nilah",
	"Nocturne",
	"Nunu",
	"Olaf",
	"Ornn",
	"Pantheon",
	"Poppy",
	"Pyke",
	"Qiyana",
	"Rammus",
	"RekSai",
	"Rell",
	"Renekton",
	"Rengar",
	"Riven",
	"Rumble",
	"Sejuani",
	"Sett",
	"Shaco",
	"Shen",
	"Shyvana",
	"Singed",
	"Sion",
	"Skarner",
	"Sylas",
	"TahmKench",
	"Talon",
	"Taric",
	"Trundle",
	"Tryndamere",
	"Udyr",
	"Vi",
	"Viego",
	"Volibear",
	"Warwick",
	"XinZhao",
	"Yasuo",
	"Yone",
	"Yorick",
	"Zaahen",
	"Zac",
	"Zed",
	"cragbell",
	"saltspire",
	"mosshelm",
	"siltwing",
	"coalstride",
	"chalkmaw",
	"frostdrum",
	"waxblade",
	"rushquill",
	"bronzehook",
	"amberwall",
	"rushbell",
	"gravelspan",
	"knuckleridge",
	"spindlehusk",
	"brassburrow",
	"shalefurrow",
	"rootthimble",
	"cleftmantle",
	"kettlesheaf",
	"thistledial",
	"sporebastion",
	"hingebloom",
	"wickerhollow",
]);

/** What the migration reads of the copy; every other field is kept as it is. */
const copySchema = z.looseObject({
	match: z
		.looseObject({
			champions: z
				.array(z.looseObject({ id: z.string(), melee: z.boolean().optional() }))
				.optional(),
		})
		.optional(),
});

/** The content copy with each champion's `melee`, if it lacks it. */
export function withMeleeChampions(json: string): string {
	const copy = copySchema.parse(JSON.parse(json));
	const champions = copy.match?.champions;
	if (!champions || champions.every((c) => c.melee !== undefined)) return json;
	for (const champion of champions) champion.melee ??= MELEE.has(champion.id);
	return JSON.stringify(copy);
}
