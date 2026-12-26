import { ROLES, type Role } from "@rift-legends/contracts";
import { CHAMPION_KINDS, PRO_BY_KIND } from "../champion-kind";
import { at, fs, gap, mean, near } from "./band-math";
import type { BandRow, Game } from "./bands";
import { DAMAGE_BY_LENGTH } from "./pro-bands";
import { poolDpm } from "./pro-dpm";

// The bands of `calibration.test.ts` by champion kind (#326), by game length
// and K47 (#1132), as report rows (#1373). The bands by kind and K47 only
// apply to the pools with real champions, as in the tests: the other pools
// draft fictional ones (every one a carry in the control pool).

const REAL_CHAMPIONS = ["real", "real-champions"];

type Line = {
	readonly role: Role;
	readonly seconds: number;
	readonly kind: Game["teams"][number]["kinds"][Role];
	readonly killShare: number | null;
	readonly damageShare: number;
};

const linesOf = (games: readonly Game[]): Line[] =>
	games.flatMap((g) =>
		g.teams.flatMap((t) =>
			ROLES.map((role) => ({
				role,
				seconds: g.pace.end,
				kind: t.kinds[role],
				killShare: t.kills > 0 ? (t.line[role].kills / t.kills) * 100 : null,
				damageShare: t.line[role].damageShare,
			})),
		),
	);
const killShares = (lines: readonly Line[]) =>
	lines.flatMap((l) => (l.killShare === null ? [] : [l.killShare]));

/** Kill and damage share by role and kind; a cell needs 100 pro and 100 sampled lines. */
function kindRows(lines: readonly Line[]): BandRow[] {
	return ROLES.flatMap((role) =>
		CHAMPION_KINDS.flatMap((kind) => {
			const pro = PRO_BY_KIND[role][kind];
			if (pro.lines < 100) return [];
			const own = lines.filter((l) => l.role === role && l.kind === kind);
			const shares = killShares(own);
			const rows: BandRow[] = [];
			if (shares.length >= 100)
				rows.push(
					near(
						`K6 ${role} ${kind} kill share, % (pro ${pro.kill / 100})`,
						mean(shares),
						pro.kill / 100,
						"pro within 3.5 pp",
						3.5,
					),
				);
			if (own.length >= 100)
				rows.push(
					near(
						`K7 ${role} ${kind} damage share, % (pro ${pro.damage / 100})`,
						mean(own.map((l) => l.damageShare)),
						pro.damage / 100,
						"pro within 2 pp",
						2,
					),
				);
			return rows;
		}),
	);
}

/** Damage share from games under 28 min to 34+, and the support under the ADC. */
function lengthRows(lines: readonly Line[]): BandRow[] {
	const of = (role: Role) => lines.filter((l) => l.role === role);
	const damage = (own: readonly Line[]) => mean(own.map((l) => l.damageShare));
	const byLength = ROLES.map((role) => {
		const own = of(role);
		const moved =
			damage(own.filter((l) => l.seconds >= 34 * 60)) -
			damage(own.filter((l) => l.seconds < 28 * 60));
		return near(
			`K7 ${role} damage share from under 28 min to 34+, pp (pro ${DAMAGE_BY_LENGTH[role]})`,
			moved,
			DAMAGE_BY_LENGTH[role],
			"pro within 1.5 pp",
			1.5,
		);
	});
	const [support, bot] = [of("support"), of("bot")];
	const kills = [mean(killShares(support)), mean(killShares(bot))] as const;
	const damages = [damage(support), damage(bot)] as const;
	return [
		...byLength,
		{
			band: "K6 support / ADC kill share mean, %",
			measured: fs(kills),
			limit: "the support lower",
			holds: kills[0] < kills[1],
		},
		{
			band: "K7 support / ADC damage share mean, %",
			measured: fs(damages),
			limit: "the support lower",
			holds: damages[0] < damages[1],
		},
	];
}

/**
 * K47 damage per minute by role: median within 5 % of the pros at the pool's
 * champion kinds, P10 and P90 within 10 %.
 */
function dpmRows(games: readonly Game[]): BandRow[] {
	return ROLES.map((role) => {
		const values = games.flatMap((g) => g.teams.map((t) => t.line[role].dpm));
		const pro = poolDpm()[role];
		const got = [at(values, 0.1), at(values, 0.5), at(values, 0.9)];
		const off = got.map(
			(value, i) => (gap(value, pro[i] ?? 0) / (pro[i] ?? 1)) * 100,
		);
		return {
			band: `K47 ${role} damage per minute (P10, median, P90; pro ${pro.join(" / ")})`,
			measured: fs(got, 0),
			limit: "median within 5 % of the pro, P10 and P90 within 10 %",
			holds: off.every((o, i) => o <= (i === 1 ? 5 : 10)),
		};
	});
}

/** The bands by kind, by length and K47 of the pool tests (#1373). */
export function kindBandRows(pool: string, games: readonly Game[]): BandRow[] {
	const lines = linesOf(games);
	const real = REAL_CHAMPIONS.includes(pool);
	return [
		...(real ? kindRows(lines) : []),
		...lengthRows(lines),
		...(real ? dpmRows(games) : []),
	];
}
