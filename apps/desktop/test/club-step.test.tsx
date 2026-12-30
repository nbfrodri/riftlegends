import {
	type BoardObjective,
	type CareerTeams,
	type CoreError,
	playerId,
	ROLES,
	staffId,
} from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { ClubStep } from "../src/renderer/careers/club/club-step";
import { randomClub } from "../src/renderer/careers/club/random-club";
import { DraftContentProvider } from "../src/renderer/draft/session";
import { currency } from "../src/renderer/settings/currency";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

// Plan 28 §6 (#2007): the club step of «Nueva carrera». The league as a
// staircase over what each board asks, the chosen club as a poster and, on
// demand, face to face with another one.

afterEach(() => {
	cleanup();
	currency.set("usd");
});

type League = CareerTeams["leagues"][number];
type Club = League["teams"][number];
type Target = Extract<BoardObjective, { kind: "placement" }>["target"];

const SPLITS = ["winter", "spring", "summer"] as const;

const asks = (
	league: string,
	targets: readonly [Target, Target, Target],
	to: string[],
): BoardObjective[] => [
	...SPLITS.map((split, index) => ({
		id: `${league}/${split}`,
		kind: "placement" as const,
		competition: league,
		split,
		target: targets[index] ?? targets[0],
	})),
	...(to.length ? [{ id: "qualify", kind: "qualify" as const, to }] : []),
];

const player = (team: string, role: (typeof ROLES)[number], level: number) => ({
	id: playerId.parse(`${team}-${role}`),
	handle: `${team} ${role}`,
	role,
	level,
	nationality: "KR",
});

function club(
	id: string,
	[leagueRank, leagueSize, worldPlace]: [number, number, number],
	objectives: BoardObjective[],
	change: Partial<Club> = {},
): Club {
	return {
		id,
		name: id,
		leagueRank,
		leagueSize,
		worldPlace,
		objectives,
		starters: ROLES.map((role) => player(id, role, 90 - worldPlace)),
		substitutes: [],
		staff: [
			{
				id: staffId.parse(`${id}-coach`),
				name: `${id} coach`,
				post: { role: "headCoach" },
				level: 70,
				estimated: true,
				nationality: "KR",
			},
		],
		money: {
			transfers: 4_000_000 / leagueRank,
			wages: {
				value: 5_000_000,
				parts: { players: 4_500_000, staff: 500_000 },
			},
			wageLimit: { by: "board", cap: 6_000_000, left: 1_000_000 },
			estimated: { wages: true, cap: false },
		},
		...change,
	};
}

const lck: League = {
	id: "LCK",
	teams: [
		club(
			"Alpha",
			[1, 4, 1],
			asks("LCK", ["final", "final", "final"], ["worlds"]),
			{
				substitutes: [
					player("Alpha", "mid", 60),
					...["b", "c", "d", "e"].map((id) => ({
						...player("Alpha", "top", 50),
						id: playerId.parse(`Alpha-sub-${id}`),
						handle: `Sub ${id}`,
					})),
				].map((one, index) => ({ ...one, id: playerId.parse(`sub-${index}`) })),
				staff: [
					{
						id: staffId.parse("Alpha-coach"),
						name: "Alpha coach",
						post: { role: "headCoach" },
						level: 81,
						estimated: true,
					},
					{
						id: staffId.parse("Alpha-analyst"),
						name: "Alpha analyst",
						post: { role: "analyst", slot: 0 },
						level: 64,
						estimated: false,
					},
				],
				money: {
					transfers: 4_000_000,
					wages: {
						value: 7_000_000,
						parts: { players: 6_400_000, staff: 600_000 },
					},
					wageLimit: { by: "league", cap: 8_500_000, left: 1_500_000 },
					estimated: { wages: true, cap: true },
				},
			},
		),
		club(
			"Beta",
			[2, 4, 3],
			asks("LCK", ["final", "final", "final"], ["worlds"]),
		),
		club(
			"Gamma",
			[3, 4, 9],
			asks("LCK", ["top4", "top4", "top4"], ["msi", "worlds"]),
		),
		club(
			"Delta",
			[4, 4, 25],
			asks("LCK", ["playoffs", "notLast", "playoffs"], []),
		),
	],
};
const lpl: League = {
	id: "LPL",
	teams: [
		club(
			"Omega",
			[1, 2, 2],
			asks("LPL", ["final", "final", "final"], ["worlds"]),
		),
		club(
			"Sigma",
			[2, 2, 28],
			asks("LPL", ["notLast", "notLast", "notLast"], []),
		),
	],
};

function Harness(props: {
	leagues: readonly League[];
	initial: string;
	onPick: (club: string) => void;
	onNext: () => void;
	error?: CoreError;
	random?: () => number;
}) {
	const [value, setValue] = useState(props.initial);
	return (
		<ClubStep
			leagues={props.leagues}
			value={value}
			onPick={(id) => {
				setValue(id);
				props.onPick(id);
			}}
			onNext={props.onNext}
			error={props.error}
			title={<h1>Nueva carrera</h1>}
			{...(props.random && { random: props.random })}
		/>
	);
}

async function open(
	options: {
		leagues?: readonly League[];
		initial?: string;
		locale?: string;
		error?: CoreError;
		photos?: Record<string, string>;
		random?: () => number;
	} = {},
) {
	const onPick = vi.fn();
	const onNext = vi.fn();
	const assets = fakeAssets(
		options.photos ? { state: "ready", version: "16.23" } : undefined,
	);
	assets.api.playerPhotos.mockResolvedValue(options.photos ?? {});
	await renderInLocale(
		<AssetsProvider api={assets.api}>
			<DraftContentProvider content="real">
				<Harness
					leagues={options.leagues ?? [lck, lpl]}
					initial={options.initial ?? "Alpha"}
					onPick={onPick}
					onNext={onNext}
					{...(options.error && { error: options.error })}
					{...(options.random && { random: options.random })}
				/>
			</DraftContentProvider>
		</AssetsProvider>,
		options.locale ?? "es-ES",
	);
	return { onPick, onNext, user: userEvent.setup() };
}

const ladder = (league = "LCK") =>
	screen.getByRole("radiogroup", { name: `Equipos de ${league}` });
const step = (name: string) =>
	screen.getByRole<HTMLInputElement>("radio", {
		name: new RegExp(`^${name},`),
	});
const poster = (name: string) => screen.getByRole("region", { name });
const compare = () => screen.getByRole("button", { name: "Comparar" });
const versus = () => screen.getByRole("region", { name: "Cara a cara" });

describe("the ladder", () => {
	test("has a step for each club of the league, with its place in the world", async () => {
		await open();
		const radios = within(ladder()).getAllByRole<HTMLInputElement>("radio");
		expect(radios.map(({ value }) => value)).toEqual(
			lck.teams.map(({ id }) => id),
		);
		expect(step("Gamma").getAttribute("aria-label")).toBe(
			"Gamma, 9.º del mundo",
		);
		expect(step("Alpha").checked).toBe(true);
	});

	test("reads what the board of each club asks in whole sentences", async () => {
		await open();
		const described = (name: string) =>
			step(name)
				.getAttribute("aria-describedby")
				?.split(" ")
				.map((id) => document.getElementById(id)?.textContent)
				.join(" ");
		expect(described("Alpha")).toBe(
			"La directiva pide: Llegar a la final, en los 3 splits. Clasificarse para Worlds.",
		);
		expect(described("Gamma")).toBe(
			"La directiva pide: Acabar entre los cuatro primeros, en los 3 splits. Clasificarse para MSI o Worlds.",
		);
		expect(described("Delta")).toBe(
			"La directiva pide: Llegar a los playoffs, en Winter y Summer. No acabar último, en Spring.",
		);
	});

	test("draws one demand for the clubs that are asked the same", async () => {
		await open();
		expect(screen.getAllByText("Final")).toHaveLength(1);
		expect(screen.getByText("Top 4")).toBeTruthy();
		expect(screen.getByText("Playoffs")).toBeTruthy();
		expect(screen.getByText("No acabar último")).toBeTruthy();
	});

	test("chooses with a click and with the arrows, as one group", async () => {
		const { user, onPick } = await open();
		await user.click(step("Gamma"));
		expect(onPick).toHaveBeenLastCalledWith("Gamma");
		expect(poster("Gamma")).toBeTruthy();
		await user.keyboard("{ArrowRight}");
		expect(onPick).toHaveBeenLastCalledWith("Delta");
		expect(document.activeElement).toBe(step("Delta"));
	});

	test("choosing another league chooses its first club", async () => {
		const { user, onPick } = await open({ initial: "Delta" });
		await user.click(screen.getByRole("radio", { name: "LPL" }));
		expect(onPick).toHaveBeenLastCalledWith("Omega");
		expect(
			within(ladder("LPL")).getAllByRole("radio", { hidden: true }),
		).toHaveLength(2);
	});

	test("opens on the league of the chosen club", async () => {
		await open({ initial: "Sigma" });
		expect(step("Sigma").checked).toBe(true);
	});

	test("says next to the clubs that the career does not know the chosen one", async () => {
		await open({
			error: { code: "invalid-format", params: { path: "team" } },
		});
		const message = screen.getByText(
			"Ese equipo no está en el contenido de la carrera.",
		);
		expect(ladder().getAttribute("aria-describedby")).toBe(message.id);
	});

	test("stands with a single club in the league", async () => {
		const [only] = lpl.teams;
		if (!only) throw new Error("no club");
		await open({ leagues: [{ id: "LPL", teams: [only] }], initial: "Omega" });
		expect(step("Omega").checked).toBe(true);
		// Nobody to compare it with.
		expect(screen.queryByRole("button", { name: "Comparar" })).toBeNull();
	});
});

describe("the poster", () => {
	test("shows the five starters with their level, and where the club stands", async () => {
		await open();
		const alpha = within(poster("Alpha"));
		const five = within(
			alpha.getByRole("list", { name: "Titulares de Alpha" }),
		).getAllByRole("listitem");
		expect(five).toHaveLength(5);
		expect(five[0]?.textContent).toContain("Alpha top");
		expect(five[0]?.textContent).toContain("89");
		expect(alpha.getByText(/de la LCK/).textContent).toBe("1.º de la LCK");
		expect(alpha.getByText(/del mundo/).textContent).toBe("1.º del mundo");
	});

	test("shows the photo of who has one and a figure for the rest", async () => {
		await open({ photos: { "Alpha-mid": "rift-asset://mid.png" } });
		const portraits = () => [
			...poster("Alpha").querySelectorAll("[role=img],img[alt^=Retrato]"),
		];
		await vi.waitFor(() =>
			expect(
				poster("Alpha").querySelector('img[src="rift-asset://mid.png"]'),
			).toBeTruthy(),
		);
		expect(
			portraits().filter((one) =>
				one.getAttribute("aria-label")?.startsWith("Retrato de Alpha"),
			).length,
		).toBeGreaterThanOrEqual(4);
	});

	test("lists a few substitutes and counts the rest", async () => {
		await open();
		const subs = within(
			within(poster("Alpha")).getByRole("list", { name: "Suplentes" }),
		);
		expect(subs.getAllByRole("listitem")).toHaveLength(4);
		expect(subs.getByText("+2")).toBeTruthy();
		cleanup();
		await open({ initial: "Beta" });
		expect(within(poster("Beta")).getByText("Sin suplentes")).toBeTruthy();
	});

	test("shows who is on the staff and marks the estimated levels", async () => {
		await open();
		const alpha = within(poster("Alpha"));
		const coach = alpha.getByText("Alpha coach").closest("p");
		expect(coach?.textContent).toContain("81");
		expect(coach?.textContent).toContain("(estimado)");
		const staff = alpha.getByRole("list", { name: "Staff" });
		expect(staff.textContent).toContain("Alpha analyst");
		expect(staff.textContent).not.toContain("(estimado)");
		cleanup();
		await open({ initial: "Beta" });
		expect(within(poster("Beta")).getByText("Sin más staff")).toBeTruthy();
	});

	test("does without staff", async () => {
		const [omega] = lpl.teams;
		if (!omega) throw new Error("no club");
		await open({
			leagues: [{ id: "LPL", teams: [{ ...omega, staff: [] }] }],
			initial: "Omega",
		});
		expect(within(poster("Omega")).getByText("Sin staff")).toBeTruthy();
		expect(within(poster("Omega")).queryByText("Sin más staff")).toBeNull();
	});

	test("reads out the money with what it is made of", async () => {
		await open();
		const alpha = within(poster("Alpha"));
		const signings = alpha.getByRole("img", { name: /^Para fichar/ });
		expect(signings.getAttribute("aria-label")).toMatch(
			/^Para fichar: 4\.000\.000\s\$\. .*LCK/,
		);
		const wages = alpha.getByRole("img", { name: /^Para sueldos/ });
		const spoken = wages.getAttribute("aria-label") ?? "";
		expect(spoken).toMatch(/^Para sueldos: 1\.500\.000\s\$/);
		expect(spoken).toMatch(/Tope de la liga: 8\.500\.000\s\$/);
		expect(spoken).toMatch(/Jugadores: 6\.400\.000\s\$/);
		expect(spoken).toMatch(/Staff: 600\.000\s\$/);
		expect(spoken).toContain("Los sueldos y el tope son estimados.");
		wages.focus();
		expect((await screen.findByRole("tooltip")).textContent).toContain(
			"Tope de la liga",
		);
	});

	test("in euros the wages add up to what is left", async () => {
		currency.set("eur");
		const [alpha, ...others] = lck.teams;
		if (!alpha) throw new Error("the league has no club");
		await open({
			leagues: [
				{
					...lck,
					teams: [
						{
							...alpha,
							money: {
								...alpha.money,
								wages: {
									value: 5_000_004,
									parts: { players: 4_500_004, staff: 500_000 },
								},
								wageLimit: { by: "board", cap: 6_000_000, left: 999_996 },
							},
						},
						...others,
					],
				},
			],
		});
		const [left = 0, cap = 0, players = 0, staff = 0] = (
			screen
				.getByRole("img", { name: /^Para sueldos/ })
				.getAttribute("aria-label") ?? ""
		)
			.split(". ")
			.map((line) => Number(line.replace(/\D/g, "")));
		expect(left).toBe(Math.round(999_996 / 1.13));
		expect(cap - players - staff).toBe(left);
	});

	test("the keyboard reaches why the head coach's level is estimated", async () => {
		await open();
		const coach = screen.getByText("Alpha coach").closest("p");
		expect(coach?.tabIndex).toBe(0);
	});

	test("goes on with Siguiente", async () => {
		const { user, onNext } = await open();
		await user.click(screen.getByRole("button", { name: "Siguiente" }));
		expect(onNext).toHaveBeenCalledOnce();
	});
});

describe("the comparison", () => {
	const pairs = () =>
		within(
			within(versus()).getByRole("list", { name: "Titulares" }),
		).getAllByRole("listitem");

	test("faces the club with the next one of its league, post by post", async () => {
		const { user, onPick } = await open();
		await user.click(compare());
		expect(pairs()).toHaveLength(5);
		expect(pairs()[0]?.textContent).toContain(
			"Top: Alpha top, 89. Beta top, 87.",
		);
		expect(screen.getByRole("status").textContent).toBe(
			"Tu club: Alpha. Rival: Beta.",
		);
		expect(onPick).not.toHaveBeenCalled();
	});

	test("faces the last club with the one before it", async () => {
		const { user } = await open({ initial: "Delta" });
		await user.click(compare());
		expect(screen.getByRole("status").textContent).toBe(
			"Tu club: Delta. Rival: Gamma.",
		);
	});

	test("the ladder then chooses the rival, never the own club", async () => {
		const { user, onPick } = await open({ initial: "Beta" });
		await user.click(compare());
		expect(step("Gamma").checked).toBe(true);
		expect(step("Beta").disabled).toBe(true);
		await user.click(step("Gamma"));
		// The arrows skip the own club.
		await user.keyboard("{ArrowLeft}");
		expect(document.activeElement).toBe(step("Alpha"));
		expect(screen.getByRole("status").textContent).toBe(
			"Tu club: Beta. Rival: Alpha.",
		);
		expect(onPick).not.toHaveBeenCalled();
	});

	test("compares with a club of another league, and comes back to its own", async () => {
		const { user, onPick } = await open();
		await user.click(compare());
		await user.click(screen.getByRole("radio", { name: "LPL" }));
		expect(screen.getByRole("status").textContent).toBe(
			"Tu club: Alpha. Rival: Omega.",
		);
		expect(ladder("LPL")).toBeTruthy();
		await user.click(screen.getByRole("button", { name: "Dejar de comparar" }));
		expect(ladder("LCK")).toBeTruthy();
		expect(poster("Alpha")).toBeTruthy();
		expect(onPick).not.toHaveBeenCalled();
	});

	test("«Elegir este club» swaps the two and keeps the focus", async () => {
		const { user, onPick } = await open();
		await user.click(compare());
		const choose = screen.getByRole("button", { name: "Elegir este club" });
		choose.focus();
		await user.keyboard("{Enter}");
		expect(onPick).toHaveBeenCalledExactlyOnceWith("Beta");
		expect(screen.getByRole("status").textContent).toBe(
			"Tu club: Beta. Rival: Alpha.",
		);
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Elegir este club" }),
		);
	});

	test("keeps the focus on the button that opens and closes it", async () => {
		const { user } = await open();
		compare().focus();
		await user.keyboard("{Enter}");
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Dejar de comparar" }),
		);
		await user.keyboard("{Enter}");
		expect(document.activeElement).toBe(compare());
	});

	test("says whose each figure of the band is", async () => {
		const { user, onNext } = await open();
		await user.click(compare());
		const rows = within(versus());
		const coach = rows
			.getAllByRole("definition")
			.map(({ textContent }) => textContent);
		expect(coach[0]).toMatch(/^Alpha: 81.*Alpha coach/);
		expect(coach[1]).toMatch(/^Beta: 70.*Beta coach/);
		expect(
			rows
				.getAllByRole("img", { name: /^Para fichar/ })
				.map((one) => one.getAttribute("aria-label")?.match(/^[^$]+\$/)?.[0]),
		).toEqual([
			expect.stringMatching(/4\.000\.000/),
			expect.stringMatching(/2\.000\.000/),
		]);
		await user.click(screen.getByRole("button", { name: "Siguiente" }));
		expect(onNext).toHaveBeenCalledOnce();
	});
});

describe("«Al azar» (#2240)", () => {
	const all = [lck, lpl].flatMap(({ teams }) => teams.map(({ id }) => id));
	const dice = () => screen.getByRole("button", { name: "Al azar" });

	test("every club of every league can come up but the one there is", () => {
		for (const current of all) {
			const rest = all.filter((id) => id !== current);
			const drawn = rest.map((_, index) =>
				randomClub([lck, lpl], current, () => (index + 0.5) / rest.length),
			);
			expect(drawn).toEqual(rest);
		}
	});

	test("both ends of the draw give a club, and a lone club none", () => {
		expect(randomClub([lck, lpl], "Alpha", () => 0)).toBe("Beta");
		expect(randomClub([lck, lpl], "Alpha", () => 1 - 2 ** -53)).toBe(
			all.at(-1),
		);
		const alone = { ...lck, teams: lck.teams.slice(0, 1) };
		expect(randomClub([alone], "Alpha", () => 0.5)).toBeUndefined();
	});

	test("shows the club with its league as if it had been chosen", async () => {
		const { user, onPick } = await open({ random: () => 0.999 });
		const last = all.at(-1) ?? "";
		await user.click(dice());
		expect(onPick).toHaveBeenLastCalledWith(last);
		expect(ladder("LPL")).toBeTruthy();
		expect(step(last).checked).toBe(true);
		expect(poster(last)).toBeTruthy();
		await user.click(step(lpl.teams[0]?.id ?? ""));
		expect(onPick).toHaveBeenLastCalledWith(lpl.teams[0]?.id);
	});

	test("the keyboard draws again and again, and the reader hears each club", async () => {
		const { user } = await open({ random: () => 0 });
		dice().focus();
		await user.keyboard("{Enter}");
		expect(screen.getByRole("status").textContent).toBe("Beta, LCK");
		await user.keyboard(" ");
		expect(screen.getByRole("status").textContent).toBe("Alpha, LCK");
		expect(document.activeElement).toBe(dice());
		await user.click(step("Gamma"));
		expect(screen.getByRole("status").textContent).toBe("");
	});

	test("ends the comparison there was", async () => {
		const { user } = await open({ random: () => 0 });
		await user.click(compare());
		await user.click(dice());
		expect(screen.queryByRole("region", { name: "Cara a cara" })).toBeNull();
		expect(poster("Beta")).toBeTruthy();
	});

	test("is not there with a single club", async () => {
		await open({ leagues: [{ ...lck, teams: lck.teams.slice(0, 1) }] });
		expect(screen.queryByRole("button", { name: "Al azar" })).toBeNull();
	});
});

test("reads in English", async () => {
	const { user } = await open({ locale: "en-US", initial: "Gamma" });
	expect(
		screen.getByRole("radio", { name: "Gamma, #9 in the world" }),
	).toBeTruthy();
	expect(screen.getByText("Avoid last")).toBeTruthy();
	expect(screen.getByRole("img", { name: /^For transfers: \$/ })).toBeTruthy();
	await user.click(screen.getByRole("button", { name: "Compare" }));
	expect(screen.getByRole("button", { name: "Choose this club" })).toBeTruthy();
	expect(screen.getByRole("status").textContent).toBe(
		"Your club: Gamma. Rival: Delta.",
	);
});
