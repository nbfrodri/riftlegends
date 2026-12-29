import {
	type CareerFinances,
	careerFinances,
	checkSavedCareer,
	MAX_CONTRACT_MONEY,
	type PlayerContract,
	type StaffContract,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { wagesOf } from "../finance/limits";
import type { Career } from "./career";
import { type careerCore, noPackagedContent, reread } from "./career.fixtures";
import { clubContracts } from "./contracts";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";
import { staffedCareer } from "./staff.fixtures";

// Plan 30, H2, H4 and H6 (#1613): a career keeps the contracts of everyone in
// its clubs, and what a club pays in wages follows from those in force.

type Contract = PlayerContract | StaffContract;
type Game = ReturnType<typeof careerCore>;

const careerOf = (game: Game): Career => {
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return career;
};
const change = (game: Game, patch: Partial<Career>) => {
	const session = game.session();
	const career = { ...careerOf(game), ...patch };
	game.restore({ ...session, state: { ...session.state, career } });
};
const wagesIn = (game: Game) =>
	careerFinances.parse(game.query("career.finances", {}) as CareerFinances)
		.wages;
const idOf = (contract: Contract) =>
	"player" in contract ? contract.player : contract.staff;
const total = (contracts: readonly Contract[]) =>
	contracts.reduce((sum, { salary }) => sum + salary, 0);

describe("the contracts of a new career", () => {
	it("are one for everyone in a club, player or staff, the AI's too", () => {
		const { game } = staffedCareer();
		const career = careerOf(game);
		const people = [
			...career.content.match.players,
			...(career.content.match.staff ?? []),
		];
		expect(career.contracts.map(idOf).sort()).toEqual(
			people.map(({ id }) => id).sort(),
		);
		for (const team of ["forge", "shoal"]) {
			const ids = clubContracts(career, team).map(idOf);
			expect(ids).toContain(`${team}-mid`);
			expect(ids).toContain(team === "forge" ? "bo" : "eli");
			expect(ids).not.toContain(team === "forge" ? "shoal-mid" : "forge-mid");
		}
		for (const { untilSeason, estimated, buyout } of career.contracts) {
			expect(untilSeason).toBe(2026);
			expect(estimated).toEqual(["salary", "buyout", "untilSeason"]);
			expect(buyout).toBeGreaterThan(0);
		}
	});
});

describe("what a club pays in wages (H2)", () => {
	it("is the sum of its contracts, with players and staff apart", () => {
		const { game } = staffedCareer();
		const own = clubContracts(careerOf(game), "forge");
		const players = total(own.filter((contract) => "player" in contract));
		const staff = total(own.filter((contract) => "staff" in contract));
		expect(staff).toBeGreaterThan(0);
		expect(wagesIn(game)).toEqual({
			value: players + staff,
			parts: { players, staff },
		});
	});

	it.each(["forge", "shoal"])(
		"does not count the finished contracts of %s",
		(team) => {
			const { game } = staffedCareer();
			const all = clubContracts(careerOf(game), team);
			const [over, last] = [`${team}-top`, `${team}-mid`];
			change(game, {
				contracts: careerOf(game).contracts.map((contract) =>
					idOf(contract) === over
						? { ...contract, untilSeason: 2025 }
						: contract,
				),
			});
			const now = clubContracts(careerOf(game), team);
			const paid = total(all.filter((contract) => idOf(contract) !== over));
			// The last season of a contract is still paid whole.
			expect(all.find((c) => idOf(c) === last)?.untilSeason).toBe(2026);
			expect(wagesOf(now, 2026)).toBe(paid);
			expect(wagesOf(now, 2027)).toBe(0);
			if (team === "forge") expect(wagesIn(game)?.value).toBe(paid);
		},
	);

	it("follows whoever changes club, and leaves out whoever is free", () => {
		const { game } = staffedCareer();
		const wageOf = (id: string) =>
			total(careerOf(game).contracts.filter((c) => idOf(c) === id));
		const wages = (team: string) =>
			wagesOf(clubContracts(careerOf(game), team), 2026);
		const [forge, shoal] = [wages("forge"), wages("shoal")];
		const moved = wageOf("forge-top");
		const freed = wageOf("forge-mid") + wageOf("bo");
		game.move(
			{
				type: "market.transferred",
				player: "forge-top",
				from: "forge",
				to: "shoal",
				fee: 9,
			},
			{ type: "contract.released", player: "forge-mid", team: "forge" },
			{ type: "contract.expired", staff: "bo", team: "forge" },
		);
		expect(wages("shoal")).toBe(shoal + moved);
		expect(wages("forge")).toBe(forge - moved - freed);
		// Whoever is free keeps no contract (#1617).
		expect(wageOf("forge-mid") + wageOf("bo")).toBe(0);
	});
});

/** Reads the career back from a save with its state changed by `edit`. */
function readWith(game: Game, edit: (state: Record<string, unknown>) => void) {
	const { state } = game.session();
	const { series, state: json } = saveCareer(state);
	const saved = JSON.parse(json) as Record<string, unknown>;
	edit(saved);
	const checked = checkSavedCareer(
		parseCareer({
			content: careerContent(state),
			state: JSON.stringify(saved),
			series,
		}),
	);
	return checked && readCareer(noPackagedContent, checked, undefined).career;
}

const withoutContracts = (state: Record<string, unknown>) => {
	delete state.contracts;
};

describe("a career read back", () => {
	it("keeps each contract as it was signed, also once it is over", () => {
		const { game } = staffedCareer();
		const [first, second, ...rest] = careerOf(game).contracts;
		if (!first || !second) throw new Error("no contracts");
		const contracts = [
			// Signed for a buyout that today's value would not give.
			{ ...first, buyout: 1, untilSeason: 2028, estimated: [] },
			{ ...second, untilSeason: 2025 },
			...rest,
		];
		change(game, { contracts });
		const { state } = game.session();
		const back = reread(state);
		expect(back.career?.contracts).toEqual(contracts);
		expect(saveCareer(back).state).toBe(saveCareer(state).state);
	});

	it("H4, H6: saved without contracts, signs the ones a new career has", () => {
		const { game } = staffedCareer();
		const { contracts } = careerOf(game);
		// The manager's own posts do not change what anyone signed for.
		game.send("staff.assign", {
			team: "forge",
			post: { role: "headCoach" },
			person: "bo",
			swap: true,
		});
		expect(readWith(game, withoutContracts)?.contracts).toEqual(contracts);
	});

	it("H4: in a later season, everyone's contract is in force in that one", () => {
		const { game } = staffedCareer();
		const { season } = careerOf(game);
		if (!season.season) throw new Error("no season");
		change(game, {
			season: { ...season, season: { ...season.season, year: 2028 } },
		});
		const contracts = readWith(game, withoutContracts)?.contracts ?? [];
		expect(contracts).toHaveLength(careerOf(game).contracts.length);
		for (const { untilSeason } of contracts) expect(untilSeason).toBe(2028);
	});

	it("is not a career of this build with contracts it could not have", () => {
		const { game } = staffedCareer();
		const { contracts } = careerOf(game);
		const player = contracts.find((c) => "player" in c);
		const staff = contracts.find((c) => "staff" in c);
		if (!player || !staff) throw new Error("no contracts");
		const others = contracts.filter((c) => c !== player);
		const check = (saved: readonly object[]) =>
			readWith(game, (state) => {
				state.contracts = saved;
			});
		const withPlayer = (change: object) =>
			check([{ ...player, ...change }, ...others]);
		const { player: id, ...terms } = player;
		expect(withPlayer({})).toBeDefined();
		// Whoever left keeps no contract: a list need not name everyone.
		expect(check(others)).toBeDefined();
		expect(withPlayer({ salary: MAX_CONTRACT_MONEY })).toBeDefined();
		for (const damaged of [
			[],
			[...contracts, player],
			[...contracts, { ...terms, staff: id }],
			[terms, ...others],
			// People the career does not have, or of the other kind.
			[...others, { ...terms, player: "someone" }],
			[...others, { ...terms, staff: "someone" }],
			[...others, { ...terms, staff: id }],
			[{ ...terms, player: staff.staff }],
		])
			expect(check(damaged)).toBeUndefined();
		for (const amount of [0.5, MAX_CONTRACT_MONEY + 1, 2 ** 53 - 1]) {
			expect(withPlayer({ salary: amount })).toBeUndefined();
			expect(withPlayer({ buyout: amount })).toBeUndefined();
		}
	});

	it("needs the attributes of every player of the season's clubs", () => {
		const { game } = staffedCareer();
		const { state } = game.session();
		const { series, state: json } = saveCareer(state);
		const check = (missing: string) => {
			const content = JSON.parse(careerContent(state));
			content.match.players = content.match.players.filter(
				({ id }: { id: string }) => id !== missing,
			);
			return checkSavedCareer(
				parseCareer({ content: JSON.stringify(content), state: json, series }),
			);
		};
		expect(check("nobody")).toBeDefined();
		expect(check("forge-top")).toBeUndefined();
	});
});
