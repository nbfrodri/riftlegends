import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import {
	SecondaryRoleNote,
	WantedRoles,
} from "../src/renderer/database/player-positions";
import { renderInLocale } from "./render-in-locale";

// Plan 50, U3: the secondary position that keeps a player in a list.

afterEach(cleanup);

const mid = { role: "mid", mastery: 100 } as const;
const adc = { role: "bot", mastery: 64 } as const;
const jungle = { role: "jungle", mastery: 53 } as const;

describe("SecondaryRoleNote", () => {
	const player = { role: mid.role, positions: [mid, adc, jungle] };
	const note = (roles: readonly ("bot" | "mid" | "jungle")[]) =>
		renderInLocale(
			<WantedRoles value={roles}>
				<SecondaryRoleNote player={player} />
			</WantedRoles>,
			"es-ES",
		);

	test("names the chosen position that keeps the player in the list", async () => {
		await note(["bot"]);
		expect(screen.getByText("también ADC, dominio 64")).toBeTruthy();
		expect(screen.getByText("64")).toBeTruthy();
	});

	test("with several chosen positions, names the best known one", async () => {
		await renderInLocale(
			<WantedRoles value={["jungle", "bot"]}>
				<SecondaryRoleNote
					player={{
						role: "mid",
						positions: [
							mid,
							{ role: "bot", mastery: 82 },
							{ ...jungle, mastery: 70 },
						],
					}}
				/>
			</WantedRoles>,
			"es-ES",
		);
		expect(screen.getByText("también ADC, dominio 82")).toBeTruthy();
		expect(screen.queryByText("también Jungla, dominio 70")).toBeNull();
	});

	test("says nothing of a position below 60 or of a player in their main one", async () => {
		await note(["jungle"]);
		expect(screen.queryByText(/dominio/)).toBeNull();
		cleanup();
		await note(["mid", "bot"]);
		expect(screen.queryByText(/dominio/)).toBeNull();
	});
});
