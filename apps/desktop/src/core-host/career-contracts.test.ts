import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
	CareerFinances,
	PlayerContract,
	StaffContract,
} from "@rift-legends/contracts";
import {
	CONTENT_VERSION,
	packagedDraftContent,
	packagedMatchContent,
} from "@rift-legends/core";
import { openCareer, SCHEMA_VERSION } from "@rift-legends/persistence";
import { expect, it } from "vitest";
import { staffPerson } from "../../../../packages/core/career/staff.fixtures";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	forge,
	playFirstDay,
	saved,
	saveFacts,
} from "./career.fixtures";

// Plan 30, H2, H4 to H6 (#1613): the contracts of a career in a real SQLite
// file, closed and reopened by a core that has no packaged content.

type Contract = PlayerContract | StaffContract;

const hosts = careerFolder();
const fileOf = (id: string) => join(hosts.folder(), `${id}.sqlite`);

/** Creates Forge's career, with staff in its content, and closes it. */
function closedCareer(before: (game: Client) => void = () => {}) {
	const staff = [
		staffPerson("ana", "forge", { role: "headCoach" }),
		staffPerson("bo", "forge", { role: "assistantCoach" }),
		staffPerson("cy", "shoal", { role: "headCoach" }),
	];
	const core = hosts.host({
		fictional: () => ({
			content: packagedDraftContent,
			match: { ...packagedMatchContent, staff },
			version: CONTENT_VERSION,
		}),
	});
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	before(game);
	const wages = wagesIn(game);
	core.close();
	return { id, wages, contracts: contractsIn(id) };
}

function reopen(id: string) {
	const core = hosts.host({ packaged: false });
	const game = client(core);
	expect(game.attempt("career.load", { id })).toMatchObject({ ok: true });
	return { core, game };
}

/** Changes the career's file by hand, as damage would. */
function editFile(id: string, sql: string) {
	const db = new DatabaseSync(fileOf(id));
	db.exec(sql);
	db.close();
}

const wagesIn = (game: Client) =>
	(game.query("career.finances", {}) as unknown as CareerFinances).wages;
const stateIn = (id: string) =>
	JSON.parse(saved(hosts.folder(), id).state[0].state);
const contractsIn = (id: string): Contract[] => stateIn(id).contracts;
const factsIn = (id: string): { fact: string }[] =>
	saved(hosts.folder(), id).facts;
const idOf = (contract: Contract) =>
	"player" in contract ? contract.player : contract.staff;

it("keeps the buyout of the signing, the fee of the transfer and what is paid in wages", () => {
	const { id, wages, contracts } = closedCareer();
	const wageOf = (person: string) =>
		contracts.find((contract) => idOf(contract) === person)?.salary ?? 0;
	// Terms that today's market value would not give.
	const signed = [
		{
			player: "shoal-top",
			salary: 5_000,
			untilSeason: 2028,
			buyout: 123_457,
			estimated: [],
		},
		{ staff: "cy", salary: 700, untilSeason: 2027, buyout: 11, estimated: [] },
	];
	const finished = ["forge-mid", "bo"];
	const store = openCareer(fileOf(id));
	const transfer = { from: "shoal", to: "forge", fee: 98_765 };
	const moved = { team: "forge", counterpart: "shoal" };
	saveFacts(
		store,
		[
			{ type: "market.transferred", player: "shoal-top", ...transfer },
			// Shoal still has five starters.
			{
				type: "market.transferred",
				player: "forge-top",
				from: "forge",
				to: "shoal",
				fee: 0,
			},
			{
				type: "finance.moved",
				...moved,
				kind: "transfer",
				amount: transfer.fee,
				player: "shoal-top",
			},
			{
				type: "staff.signed",
				person: "cy",
				...transfer,
				fee: 40,
				post: { role: "headCoach" },
				contract: { salary: 700, untilSeason: 2027, buyout: 11 },
			},
			{
				type: "finance.moved",
				...moved,
				kind: "buyout",
				amount: 40,
				staff: "cy",
			},
		],
		(state) => {
			state.contracts = [
				...contracts
					.filter((contract) => !["shoal-top", "cy"].includes(idOf(contract)))
					.map((contract) =>
						finished.includes(idOf(contract))
							? { ...contract, untilSeason: 2025 }
							: contract,
					),
				...signed,
			];
		},
	);
	store.close();
	const kept = contractsIn(id);
	const facts = factsIn(id);

	const { core, game } = reopen(id);
	const gone = wageOf("forge-top") + wageOf("forge-mid");
	const players = wages.parts.players - gone + 5_000;
	const staff = wages.parts.staff - wageOf("bo") + 700;
	const now = { value: players + staff, parts: { players, staff } };
	expect(wagesIn(game)).toEqual(now);
	// The next command writes the whole state again.
	playFirstDay(game);
	core.close();
	expect(contractsIn(id)).toEqual(kept);
	expect(factsIn(id).slice(0, facts.length)).toEqual(facts);
	expect(facts.map(({ fact }) => JSON.parse(fact))).toContainEqual(
		expect.objectContaining({ type: "market.transferred", ...transfer }),
	);
	expect(wagesIn(reopen(id).game)).toEqual(now);
});

it("H4, H6: a career saved without contracts gets the ones a new one has, and keeps its facts", () => {
	const { id, wages, contracts } = closedCareer((game) => {
		// The posts the user set say nothing of what anyone signed for.
		game.send("staff.assign", {
			team: "forge",
			post: { role: "headCoach" },
			person: "bo",
			swap: true,
		});
	});
	editFile(
		id,
		`UPDATE state SET state = json_remove(state, '$.contracts');
		UPDATE meta SET schema_version = ${SCHEMA_VERSION - 1}`,
	);
	const facts = factsIn(id);
	const positions = stateIn(id).staffPositions;

	// Opened and closed without a command, nobody's contract is saved yet.
	const first = reopen(id);
	expect(wagesIn(first.game)).toEqual(wages);
	first.core.close();
	expect(stateIn(id)).not.toHaveProperty("contracts");

	const { core, game } = reopen(id);
	expect(wagesIn(game)).toEqual(wages);
	playFirstDay(game);
	core.close();
	expect(contractsIn(id)).toEqual(contracts);
	for (const { buyout } of contracts) expect(buyout).toBeGreaterThan(0);
	expect(stateIn(id).staffPositions).toEqual(positions);
	expect(factsIn(id).slice(0, facts.length)).toEqual(facts);
	expect(wagesIn(reopen(id).game)).toEqual(wages);
});

it.each([
	[
		"a contract of someone it does not have",
		"UPDATE state SET state = json_set(state, '$.contracts[0].player', 'someone')",
	],
	[
		"a salary no sum can hold",
		"UPDATE state SET state = json_set(state, '$.contracts[0].salary', 9007199254740991)",
	],
	[
		"no contracts",
		"UPDATE state SET state = json_set(state, '$.contracts', json('[]'))",
	],
	[
		"a player of a club without attributes",
		`UPDATE state SET state = json_remove(state, '$.contracts');
		UPDATE content SET json = json_remove(json, '$.match.players[0]')`,
	],
])("refuses a career with %s as career-damaged", (_case, sql) => {
	const { id } = closedCareer();
	editFile(id, sql);
	const game = client(hosts.host({ packaged: false }));
	expect(game.attempt("career.load", { id })).toMatchObject({
		ok: false,
		error: { code: "career-damaged" },
	});
});
