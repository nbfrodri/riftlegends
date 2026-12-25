import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { middleSetting } from "../src/renderer/database/card/versus";
import {
	type DatabasePlayer,
	databasePlayers,
} from "../src/renderer/database/database-filters";
import { PlayerDialog } from "../src/renderer/database/player-dialog";
import { StaffDialog } from "../src/renderer/database/staff-dialog";
import { staffRows } from "../src/renderer/database/staff-table";
import { BrowseSessionProvider } from "../src/renderer/draft/session";
import { fakeAssets, testCatalog } from "./fake-assets";
import { realDatabase } from "./real-database";
import { hostCore, renderWithCore } from "./season-core";

// The card of a player or of someone of the staff as a whole (#2002).

afterEach(() => {
	cleanup();
	middleSetting.set("bars");
});

const database = realDatabase();
const players = databasePlayers(database);
const members = staffRows(database);
const byHandle = (handle: string) => {
	const player = players.find((each) => each.handle === handle);
	if (!player) throw new Error(`no ${handle}`);
	return player;
};

async function show(
	{
		player = byHandle("Faker"),
		photos = {},
		names = new Map<string, string>(),
	}: {
		player?: DatabasePlayer;
		photos?: Record<string, string>;
		names?: ReadonlyMap<string, string>;
	} = {},
	locale = "en-US",
) {
	const assets = fakeAssets(
		{ state: "ready", version: "16.23" },
		testCatalog([]),
	);
	assets.api.playerPhotos.mockResolvedValue(photos);
	const onClose = vi.fn();
	await renderWithCore(
		<AssetsProvider api={assets.api}>
			<BrowseSessionProvider>
				<PlayerDialog
					open={{ player, trigger: null }}
					players={players}
					averages={database.averages}
					championNames={names}
					onClose={onClose}
				/>
			</BrowseSessionProvider>
		</AssetsProvider>,
		hostCore(),
		locale,
		"real",
	);
	const dialog = await screen.findByRole("dialog");
	return { user: userEvent.setup(), card: within(dialog), dialog, onClose };
}
type Card = Awaited<ReturnType<typeof show>>;

async function compare({ user, card }: Card, name: string) {
	await user.click(card.getByRole("combobox", { name: "Compare with" }));
	await user.type(
		screen.getByRole("combobox", { name: "Search player" }),
		name,
	);
	const [option] = await screen.findAllByRole("option", {
		name: new RegExp(`^${name}`),
	});
	await user.click(option as Element);
}
const wedge = (dialog: HTMLElement, key: string) =>
	dialog.querySelector(`[data-wedge="${key}"]`) as Element;

describe("the profile", () => {
	test("outside a career, what stands out takes the place of the value", async () => {
		const { card } = await show();
		for (const name of ["Above", "Below"])
			expect(card.getByRole("region", { name })).toBeTruthy();
		for (const name of ["Value", "Popularity", "Honours"])
			expect(card.queryByRole("region", { name })).toBeNull();
	});

	test("the champions go from the best to the worst, with their mastery", async () => {
		const player = byHandle("Faker");
		const { card } = await show({
			names: new Map(player.pool.map(({ champion }) => [champion, champion])),
		});
		const label = ({ champion, mastery }: (typeof player.pool)[number]) =>
			`${champion}, mastery ${mastery}`;
		const shown = within(card.getByRole("list", { name: "Champion pool" }))
			.getAllByRole("listitem")
			.map((item) => item.getAttribute("aria-label"));
		expect(shown).toHaveLength(player.pool.length);
		expect(shown[0]).toBe(
			label(player.pool.find(({ kind }) => kind === "main") as never),
		);
	});

	test("outside a career there is no view of the contract, not even disabled (J4)", async () => {
		const { card } = await show();
		expect(
			card
				.getAllByRole("radio")
				.map((radio) => radio.closest("label")?.textContent),
		).toEqual(["Profile", "Attributes"]);
	});
});

describe("the portrait", () => {
	test("has the photo, or a figure with the same name", async () => {
		const photo = "rift-asset://photos/faker.png";
		const { card } = await show({ photos: { Faker: photo } });
		await waitFor(() =>
			expect(
				card
					.getByRole("img", { name: "Portrait of Faker" })
					.getAttribute("src"),
			).toBe(photo),
		);
		cleanup();
		const { card: bare } = await show();
		expect(bare.getByRole("img", { name: "Portrait of Faker" }).tagName).toBe(
			"svg",
		);
	});

	test("the tooltip of a second position says what playing there costs", async () => {
		const { card } = await show({ player: byHandle("Caps") }, "es-ES");
		const [main, second] = within(
			card.getByRole("list", { name: "Posiciones" }),
		).getAllByRole("listitem");
		expect(main?.tabIndex).toBe(0);
		expect(main?.dataset.tooltip).toBe(
			"Es su posición principal: ahí no pierde rendimiento.",
		);
		expect(second?.textContent).toBe("ADC64");
		expect(second?.dataset.tooltip).toContain("Ahí rendiría peor que de Mid");
	});
});

describe("closing", () => {
	test("Escape puts out the wheel first and closes the card after", async () => {
		const { user, card, onClose } = await show();
		card.getByRole("slider").focus();
		await user.keyboard("{ArrowRight}{Escape}");
		expect(onClose).not.toHaveBeenCalled();
		await user.keyboard("{Escape}");
		expect(onClose).toHaveBeenCalledOnce();
	});

	test("a press outside closes it, a drag out of it does not", async () => {
		const { user, card, dialog, onClose } = await show();
		await user.pointer([
			{ target: card.getByRole("heading", { level: 2 }), keys: "[MouseLeft>]" },
			{ target: dialog, keys: "[/MouseLeft]" },
		]);
		expect(onClose).not.toHaveBeenCalled();
		await user.click(dialog);
		expect(onClose).toHaveBeenCalledOnce();
	});
});

describe("the detail in each view", () => {
	test.each(["Profile", "Attributes"])(
		"%s: it takes the place of the lists while it is lit",
		async (view) => {
			const { user, card, dialog } = await show();
			await user.click(card.getByRole("radio", { name: view }));
			await user.hover(wedge(dialog, "lanes"));
			expect(card.getByRole("region", { name: "Laning" })).toBeTruthy();
			expect(card.queryByRole("region", { name: "Above" })).toBeNull();
			await user.unhover(wedge(dialog, "lanes"));
			expect(card.getByRole("region", { name: "Above" })).toBeTruthy();
		},
	);
});

describe("two people", () => {
	test("bars between the portraits, with both averages of each area", async () => {
		const shown = await show();
		await compare(shown, "Chovy");
		const { card } = shown;
		expect(card.getByRole("img", { name: "Portrait of Chovy" })).toBeTruthy();
		const bars = within(card.getByRole("list", { name: "Bars" })).getAllByRole(
			"listitem",
		);
		expect(bars).toHaveLength(5);
		expect(bars[0]?.getAttribute("aria-label")).toMatch(
			/^Lane: Faker \d+, Chovy \d+$/,
		);
	});

	test("the bars tell each attribute behind them, and which are estimates", async () => {
		const shown = await show();
		await compare(shown, "Chovy");
		const { user, card } = shown;
		const [faker, chovy] = [byHandle("Faker"), byHandle("Chovy")].map(
			({ attributes }) => attributes,
		);
		const [lane] = within(
			card.getByRole("list", { name: "Bars" }),
		).getAllByRole("listitem");
		await user.hover(lane as Element);
		const tooltip = await screen.findByRole("tooltip");
		expect(tooltip.textContent).toContain(
			`${faker?.lanes}*Laning${chovy?.lanes}*`,
		);
		expect(tooltip.textContent).toContain(
			`${faker?.farming}Farming${chovy?.farming}`,
		);
		expect(tooltip.textContent).toContain("* Estimated");
		// All 25 for the screen reader, as with the wheel.
		const read = within(
			card.getByRole("list", { name: "Profile by area: Faker and Chovy" }),
		).getAllByRole("listitem");
		expect(read).toHaveLength(5);
		expect(read[0]?.textContent).toContain(
			`Laning ${faker?.lanes} (estimated) / ${chovy?.lanes} (estimated)`,
		);
	});

	test("the wheel is remembered for the next card", async () => {
		const shown = await show();
		await compare(shown, "Chovy");
		await shown.user.click(shown.card.getByRole("radio", { name: "Wheel" }));
		expect(shown.card.getByRole("slider")).toBeTruthy();
		cleanup();
		const next = await show({ player: byHandle("Caps") });
		await compare(next, "Chovy");
		expect(
			(next.card.getByRole("radio", { name: "Wheel" }) as HTMLInputElement)
				.checked,
		).toBe(true);
	});

	test("the hub has both figures and a line below says what it is", async () => {
		middleSetting.set("wheel");
		const shown = await show();
		await compare(shown, "Chovy");
		const { user, card, dialog } = shown;
		await user.hover(wedge(dialog, "lanes"));
		const lanes = [byHandle("Faker"), byHandle("Chovy")].map(
			({ attributes }) => attributes.lanes,
		);
		expect(dialog.querySelector('[data-slot="hub"]')?.textContent).toBe(
			// Both are estimates.
			lanes.map((value) => `${value}*`).join(""),
		);
		expect(card.getByText("Laning", { selector: "strong" })).toBeTruthy();
	});

	test("«No one» goes back to the view there was", async () => {
		const shown = await show();
		await compare(shown, "Chovy");
		const { user, card } = shown;
		await user.click(card.getByRole("combobox", { name: "Compare with" }));
		await user.click(await screen.findByRole("option", { name: "No one" }));
		expect(card.queryByRole("img", { name: "Portrait of Chovy" })).toBeNull();
		expect(card.getByRole("list", { name: "Champion pool" })).toBeTruthy();
	});
});

test("two of the staff show their rating in each post", async () => {
	const { staff } = database;
	const [member, other] = members;
	if (!staff || !member || !other) throw new Error("no staff");
	await renderWithCore(
		<StaffDialog
			member={member}
			members={members}
			staff={staff}
			trigger={null}
			onClose={() => {}}
		/>,
		hostCore(),
	);
	const user = userEvent.setup();
	await user.click(screen.getByRole("combobox", { name: "Compare with" }));
	await user.type(
		screen.getByRole("combobox", { name: "Search staff" }),
		other.name,
	);
	await user.click((await screen.findAllByRole("option"))[0] as Element);
	expect(
		screen.getByText("Head coach", { selector: "div > span" }).parentElement
			?.textContent,
	).toMatch(
		new RegExp(
			`${member.levels.headCoach} .*Head coach.*${other.levels.headCoach}`,
		),
	);
});
