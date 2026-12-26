import { describe, expect, it } from "vitest";
import type { Career } from "./career";
import { careerCore, forgeAt } from "./career.fixtures";
import { managerReputation } from "./managers";

// Plan 52, V1 (#1762): `career.manager`, who manages a club, by the club or by
// the manager's id.

function newCareer(change: (career: Career) => Partial<Career> = () => ({})) {
	const game = careerCore({ fictional: forgeAt() });
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	const session = game.session();
	const { career } = session.state;
	if (!career) throw new Error("no career");
	const next = { ...career, ...change(career) };
	game.restore({ ...session, state: { ...session.state, career: next } });
	return { game, career: next };
}

const vacant = (team: string) => (career: Career) => ({
	managers: career.managers.map((manager) =>
		manager.team === team ? { ...manager, team: null } : manager,
	),
});

describe("career.manager (V1)", () => {
	it("is null before the career", () => {
		expect(careerCore().query("career.manager", { team: "forge" })).toBeNull();
	});

	it("gives an AI club's manager: who, profile, since when and reputation", () => {
		const { game, career } = newCareer();
		const manager = career.managers.find(({ team }) => team === "shoal");
		if (!manager) throw new Error("no manager");
		const { id, nick, nationality, profile } = manager;
		const view = game.query("career.manager", { team: "shoal" });
		expect(view).toMatchObject({
			kind: "ai",
			id,
			nick,
			nationality,
			profile,
			team: "shoal",
			since: 2026,
			reputation: { value: managerReputation(manager).value, seasons: 0 },
		});
		expect(game.query("career.manager", { manager: id })).toEqual(view);
	});

	it("gives the user in their club, with the reputation of their home", () => {
		const { game } = newCareer();
		const { reputation, board } = game.query("career.overview", {});
		expect(game.query("career.manager", { team: "forge" })).toEqual({
			kind: "user",
			since: 2026,
			reputation,
			board,
		});
		const veteran = newCareer(() => ({
			history: [{ season: 2024, objectives: [] }],
		}));
		expect(
			veteran.game.query("career.manager", { team: "forge" }),
		).toMatchObject({ since: 2024 });
	});

	it("is null for a vacant club, also the one that sacked the user", () => {
		const { game } = newCareer(vacant("shoal"));
		expect(game.query("career.manager", { team: "shoal" })).toBeNull();
		const sacked = newCareer(() => ({
			sacked: { season: 2026, reason: "grave" },
		}));
		expect(sacked.game.query("career.manager", { team: "forge" })).toBeNull();
	});

	it("still knows a manager without a club, and nobody retired", () => {
		const { game, career } = newCareer(vacant("shoal"));
		const idle = career.managers.find(({ team }) => team === null);
		expect(
			game.query("career.manager", { manager: idle?.id as string }),
		).toMatchObject({ nick: idle?.nick, team: null });
		expect(game.query("career.manager", { manager: "manager-999" })).toBeNull();
	});
});
