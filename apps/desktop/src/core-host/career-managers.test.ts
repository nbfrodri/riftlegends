import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
	CareerManager,
	CareerManagerNews,
	CareerTrajectory,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	forge,
	playFirstDay,
} from "./career.fixtures";

// Plan 52, V1 and V3 (#1762): the host tells who manages each club, their
// trajectory and the news of Inicio, the same once the career is reopened.

const hosts = careerFolder();

const managerOf = (game: Client, team: string) =>
	game.query("career.manager", { team }) as unknown as CareerManager | null;
const trajectoryOf = (game: Client, manager: string) =>
	game.query("career.trajectory", { manager }) as unknown as CareerTrajectory;
const newsOf = (game: Client) =>
	game.query("career.managerNews", {}) as unknown as CareerManagerNews;

/** Reopens career `id` with an offer of Shoal, once `edit` has changed its file. */
function reopened(id: string, edit: (db: DatabaseSync) => void = () => {}) {
	const db = new DatabaseSync(join(hosts.folder(), `${id}.sqlite`));
	edit(db);
	db.close();
	const core = hosts.host({ packaged: false });
	const game = client(core);
	game.send("career.load", { id });
	return { core, game };
}

const withOffer = (db: DatabaseSync) => {
	const state = JSON.parse(
		String(db.prepare("SELECT state FROM state").get()?.state),
	);
	state.offers = [
		{ offerId: "offer-1", team: "shoal", expires: 300, kind: "vacancy" },
	];
	db.prepare("UPDATE state SET state = ?").run(JSON.stringify(state));
};

describe("the AI managers of a career (V1, V3)", () => {
	it("has nothing to tell before the career", () => {
		const game = client(hosts.host());
		expect(newsOf(game)).toEqual([]);
		expect(
			game.query("career.trajectory", { manager: "manager-1" }),
		).toBeNull();
	});

	it("tells who takes the club the user leaves, and where the other one went", () => {
		const core = hosts.host({ league: 4 });
		const created = client(core);
		const id = careerId(created.send("career.create", forge));
		playFirstDay(created);
		expect(newsOf(created)).toEqual([]);
		core.close();

		const { core: open, game } = reopened(id, withOffer);
		const replaced = managerOf(game, "shoal");
		if (replaced?.kind !== "ai") throw new Error("no manager");
		expect(trajectoryOf(game, replaced.id).stints).toMatchObject([
			{ year: 2026, team: "shoal", from: null, to: null, objectives: null },
		]);
		game.send("career.acceptOffer", { offerId: "offer-1" });

		const hired = managerOf(game, "forge");
		if (hired?.kind !== "ai") throw new Error("nobody took Forge");
		expect(newsOf(game)).toMatchObject([
			{
				team: "forge",
				former: true,
				sacked: null,
				hired: { id: hired.id, nick: hired.nick },
			},
		]);
		expect(managerOf(game, "shoal")).toMatchObject({ kind: "user" });
		const [first] = trajectoryOf(game, replaced.id).stints;
		expect(first).toMatchObject({ team: "shoal", sacked: null });
		expect(first?.to).not.toBeNull();
		expect(trajectoryOf(game, hired.id).stints.at(-1)).toMatchObject({
			team: "forge",
			to: null,
		});

		const answers = (from: Client) => [
			newsOf(from),
			trajectoryOf(from, hired.id),
			trajectoryOf(from, replaced.id),
		];
		const before = answers(game);
		open.close();
		// Also with the projections of an older build, which are folded again.
		const again = reopened(id, (db) =>
			db.exec(
				"UPDATE projections_meta SET version = 6; DROP TABLE projections_managers",
			),
		);
		expect(answers(again.game)).toEqual(before);
	});

	it("reads a career saved before the managers (#1758)", () => {
		const core = hosts.host({ league: 4 });
		const id = careerId(client(core).send("career.create", forge));
		core.close();
		const { game } = reopened(id, (db) =>
			db.exec("UPDATE state SET state = json_remove(state, '$.managers')"),
		);
		const manager = managerOf(game, "shoal");
		if (manager?.kind !== "ai") throw new Error("no manager");
		expect(trajectoryOf(game, manager.id).stints).toHaveLength(1);
	});
});
