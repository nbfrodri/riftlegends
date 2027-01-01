import type { AssetStatus } from "@rift-legends/contracts";
import {
	CONTRACT_VERSION,
	type DraftView,
	type MatchPlan,
	type MatchPreview,
	type WinChance,
} from "@rift-legends/contracts";
import { packagedDraftContent } from "@rift-legends/core";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useRef } from "react";
import { afterEach, describe, expect, test } from "vitest";
import enCatalog from "../../../packages/i18n/locales/en.json";
import { AssetsProvider } from "../src/renderer/assets";
import { createQueryClient } from "../src/renderer/core";
import {
	DraftSessionProvider,
	useDraftSession,
} from "../src/renderer/draft/session";
import { draftStages, stageOf } from "../src/renderer/draft/stages";
import {
	forgeDraftStep,
	oddsAnswer,
	oddsRange,
	renderWithDraftCore,
} from "./draft-core";
import { fakeAssets } from "./fake-assets";

const en: Record<string, string> = enCatalog;

afterEach(cleanup);

/** Starts a series with the user on Forge and a coach on Shoal. */
function Driver() {
	const { view, options, send, setMine } = useDraftSession();
	const started = useRef(false);
	useEffect(() => {
		if (view || started.current) return;
		started.current = true;
		void send("series.start", {
			teams: ["forge", "shoal"],
			format: "bo1",
			fearless: "soft",
			timer: false,
			pool: options.pool,
			// With this seed the coach leaves Forge the picks that can split.
			seed: 2,
			ai: [null, "coach"],
		}).then((ok) => {
			if (ok) setMine("forge");
		});
	}, [view, options, send, setMine]);
	return null;
}

/**
 * Drafts in the core right after the start, up to the plan stage: Forge skips
 * its bans, picks the first free champion and keeps the pick order as roles.
 */
const toPlan: NonNullable<Parameters<typeof renderWithDraftCore>[4]> = {
	advanceAfter: (kind) =>
		kind === "series.start"
			? (view) => (view.phase === "result" ? null : forgeDraftStep(view))
			: undefined,
};

function Flow() {
	const { view, presentation } = useDraftSession();
	const stage = stageOf(view, presentation);
	const Stage = draftStages[stage];
	return (
		<div data-stage={stage} data-testid="stage">
			{(stage === "plan" || stage === "match" || presentation === "roles") && (
				<Stage />
			)}
		</div>
	);
}

const render = (
	assets: AssetStatus = { state: "missing" },
	draft = packagedDraftContent,
) =>
	renderWithDraftCore(
		<AssetsProvider api={fakeAssets(assets).api}>
			<DraftSessionProvider>
				<Driver />
				<Flow />
			</DraftSessionProvider>
		</AssetsProvider>,
		undefined,
		undefined,
		draft,
		{ ...toPlan, client: createQueryClient() },
	);

type Core = Awaited<ReturnType<typeof render>>;

const suggestion = async (core: Core) => {
	const result = await core.api.query({
		v: CONTRACT_VERSION,
		kind: "match.plan",
		sessionId: 1,
		params: {},
	});
	if (!result.ok) throw new Error(JSON.stringify(result));
	return result.view as MatchPlan;
};

const label = {
	tempo: { slow: "Slow", balanced: "Balanced", fast: "Fast" },
	objectives: { dragon: "Dragons", balanced: "Balanced", baron: "Baron" },
	risk: { safe: "Safe", balanced: "Balanced", risky: "Risky" },
} as const;
const group = {
	tempo: "Tempo",
	objectives: "Objectives",
	risk: "Risk",
} as const;
const choice = (lever: keyof typeof group) =>
	within(screen.getByRole("radiogroup", { name: group[lever] }));
const checked = (lever: keyof typeof group) =>
	(choice(lever).getAllByRole("radio") as HTMLInputElement[])
		.filter((radio) => radio.checked)
		.map((radio) => radio.value);
const play = () => screen.getByRole("button", { name: "Play" });

describe("back to roles (#1283)", () => {
	test("opens the roles with the assignment, keeps the chosen plan and reflects a change", async () => {
		const user = userEvent.setup();
		// Saltspire can split top after the swap, with Mosshelm mid and Quillforge holding the group.
		const core = await render(undefined, {
			...packagedDraftContent,
			champions: packagedDraftContent.champions.map((champion) => {
				if (champion.id === "mosshelm") return { ...champion, kit: ["duel"] };
				if (champion.id === "quillforge")
					return { ...champion, kit: ["disengage"] };
				return champion;
			}),
		});
		await screen.findByRole("button", { name: "Play" });
		const before = await core.api.query({
			v: CONTRACT_VERSION,
			sessionId: 1,
			kind: "draft.view",
			params: {},
		});
		if (!before.ok) throw new Error("Missing draft");
		const side =
			(before.view as DraftView).blue.team === "forge" ? "blue" : "red";
		const first = (before.view as DraftView)[side].roles;
		const own = () =>
			within(screen.getByRole("group", { name: "Your composition" }));
		expect(own().queryByText(/Split 1-3-1/)).toBeNull();
		// A plan other than the suggestion.
		const plan = await suggestion(core);
		const other = plan.strategy.tempo === "fast" ? "slow" : "fast";
		await user.click(
			choice("tempo").getByRole("radio", {
				name: new RegExp(label.tempo[other]),
			}),
		);

		await user.click(screen.getByRole("button", { name: "Back to roles" }));
		expect(screen.getByTestId("stage").dataset.stage).toBe("roles");
		const lineup = within(screen.getByRole("region", { name: "Forge lineup" }));
		expect(lineup.getAllByRole("article")).toHaveLength(5);
		// Swap the top and the jungle champions and confirm.
		const swaps = lineup.getAllByRole("button", { name: /^Swap / });
		await user.click(swaps[0] as HTMLElement);
		await user.click(lineup.getAllByRole("article")[1] as HTMLElement);
		await user.click(screen.getByRole("button", { name: "Confirm lineup" }));

		await screen.findByRole("button", { name: "Play" });
		expect(screen.getByTestId("stage").dataset.stage).toBe("plan");
		expect(checked("tempo")).toEqual([other]);
		const after = await core.api.query({
			v: CONTRACT_VERSION,
			sessionId: 1,
			kind: "draft.view",
			params: {},
		});
		if (!after.ok) throw new Error("Missing draft");
		const now = (after.view as DraftView)[side].roles;
		expect(now?.top).toBe(first?.jungle);
		expect(now?.jungle).toBe(first?.top);
		expect((await suggestion(core)).compositions.own.identities).toContain(
			"sidelanes",
		);
		expect(await own().findByText(/Split 1-3-1/)).toBeTruthy();
	});

	test("waits for the new suggestion instead of showing the one before it", async () => {
		const user = userEvent.setup();
		const core = await render();
		await screen.findByRole("button", { name: "Play" });
		const query = core.api.query.getMockImplementation();
		let answer = () => {};
		const held = new Promise<void>((resolve) => {
			answer = resolve;
		});
		core.api.query.mockImplementation(async (request) => {
			const result = await query?.(request);
			if (request.kind === "match.plan") await held;
			return result as never;
		});
		await user.click(screen.getByRole("button", { name: "Back to roles" }));
		const lineup = within(screen.getByRole("region", { name: "Forge lineup" }));
		const [swap] = lineup.getAllByRole("button", { name: /^Swap / });
		await user.click(swap as HTMLElement);
		await user.click(lineup.getAllByRole("article")[1] as HTMLElement);
		await user.click(screen.getByRole("button", { name: "Confirm lineup" }));
		await waitFor(() =>
			expect(screen.getByTestId("stage").dataset.stage).toBe("plan"),
		);
		expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
		answer();
		await screen.findByRole("button", { name: "Play" });
	});

	test("confirming the roles unchanged goes back to the plan", async () => {
		const user = userEvent.setup();
		await render();
		await screen.findByRole("button", { name: "Play" });
		await user.click(screen.getByRole("button", { name: "Back to roles" }));
		expect(screen.getByTestId("stage").dataset.stage).toBe("roles");
		expect(screen.queryByRole("button", { name: "Back to plan" })).toBeNull();
		await user.click(screen.getByRole("button", { name: "Confirm lineup" }));
		await screen.findByRole("button", { name: "Play" });
		expect(screen.getByTestId("stage").dataset.stage).toBe("plan");
	});
});

describe("game plan (U12)", () => {
	test("is the stage between roles and the match", async () => {
		await render();
		await screen.findByRole("button", { name: "Play" });
		expect(screen.getByTestId("stage").dataset.stage).toBe("plan");
	});

	test("preselects the core's suggestion, marks it and explains it", async () => {
		const core = await render();
		await screen.findByRole("button", { name: "Play" });
		const plan = await suggestion(core);
		for (const lever of ["tempo", "objectives", "risk"] as const) {
			expect(checked(lever)).toEqual([plan.strategy[lever]]);
			const radio = choice(lever).getByRole("radio", {
				name: new RegExp(label[lever][plan.strategy[lever] as never]),
			});
			expect(radio.closest("label")?.textContent).toContain("Suggested");
			expect(choice(lever).getAllByText("Suggested")).toHaveLength(1);
		}
		// #680: no second title, intro or lever hints; each option explains itself.
		expect(screen.queryByRole("heading", { name: /: game plan$/ })).toBeNull();
		for (const text of [
			/^Choose how your team plays/,
			/^How fast your team/,
			/^Which objectives your team/,
			/^How much your team gambles/,
		])
			expect(screen.queryByText(text)).toBeNull();
	});

	test("each lever lists its reasons as keyword chips; the sentence is in a tooltip (#1085)", async () => {
		const core = await render();
		await screen.findByRole("button", { name: "Play" });
		const plan = await suggestion(core);
		expect(screen.queryByRole("heading", { name: "Why this plan" })).toBeNull();
		const user = userEvent.setup();
		let chips = 0;
		for (const lever of ["tempo", "objectives", "risk"] as const) {
			const mine = plan.causes.filter((cause) =>
				cause.key.startsWith(`${lever}.`),
			);
			const fieldset = screen.getByRole("group", { name: group[lever] });
			const list = within(fieldset).queryByRole("list", {
				name: "Why this plan",
			});
			if (mine.length === 0) {
				expect(list).toBeNull();
				continue;
			}
			const items = within(list as HTMLElement).getAllByRole("listitem");
			expect(items).toHaveLength(mine.length);
			mine.forEach((cause, i) => {
				const direction = cause.points > 0 ? "up" : "down";
				const keyword = en[`draft.plan.keyword.${cause.key}.${direction}`];
				const sentence = en[`draft.plan.cause.${cause.key}.${direction}`];
				expect(keyword, `keyword for ${cause.key}`).toBeTruthy();
				const item = items[i] as HTMLElement;
				// A short keyword with an icon; the sentence is only for the tooltip and screen readers.
				expect(item.textContent).toContain(keyword);
				expect(keyword?.length).toBeLessThan(30);
				expect(keyword).not.toMatch(/[:.]/);
				expect(item.querySelector("svg[aria-hidden=true]")).toBeTruthy();
				expect(within(item).getByText(sentence as string).className).toContain(
					"sr-only",
				);
				chips++;
			});
			await user.hover(items[0]?.querySelector("[data-tooltip]") as Element);
			const first = mine[0] as (typeof mine)[number];
			const tip = await screen.findByRole("tooltip");
			expect(tip.textContent).toBe(
				en[`draft.plan.cause.${first.key}.${first.points > 0 ? "up" : "down"}`],
			);
			await user.unhover(items[0]?.querySelector("[data-tooltip]") as Element);
		}
		expect(chips).toBe(plan.causes.length);
	});

	test("dragon and baron show their official icons, or the own ones without the cache", async () => {
		const option = (name: string) =>
			choice("objectives")
				.getByRole("radio", { name: new RegExp(`^${name}`) })
				.closest("label");
		const view = await render({ state: "ready", version: "16.23" });
		await screen.findByRole("button", { name: "Play" });
		for (const [name, path] of [
			["Dragons", "objectives/dragon.png"],
			["Baron", "objectives/baron.png"],
		] as const) {
			const image = await within(option(name) as HTMLElement).findByRole(
				"presentation",
				{ hidden: true },
			);
			expect(image.getAttribute("src")).toBe(`rift-asset://cdragon/${path}`);
		}
		view.unmount();
		await render();
		await screen.findByRole("button", { name: "Play" });
		for (const name of ["Dragons", "Baron"]) {
			expect(option(name)?.querySelector("img")).toBeNull();
			expect(option(name)?.querySelector("svg.lucide")).toBeTruthy();
		}
	});

	test("Play without changes sends the suggestion and shows the match", async () => {
		const user = userEvent.setup();
		const core = await render();
		await screen.findByRole("button", { name: "Play" });
		const plan = await suggestion(core);
		await user.click(play());
		await screen.findByRole("timer", {}, { timeout: 2500 });
		const sent = core.sent.filter((c) => c.kind === "match.play");
		expect(sent).toHaveLength(1);
		expect(sent[0]?.payload).toEqual({ strategy: plan.strategy });
		expect(screen.getByTestId("stage").dataset.stage).toBe("match");
	});

	test("a changed lever is what match.play sends", async () => {
		const user = userEvent.setup();
		const core = await render();
		await screen.findByRole("button", { name: "Play" });
		const plan = await suggestion(core);
		const other = plan.strategy.tempo === "slow" ? "fast" : "slow";
		await user.click(
			choice("tempo").getByRole("radio", {
				name: new RegExp(label.tempo[other]),
			}),
		);
		expect(checked("tempo")).toEqual([other]);
		await user.click(play());
		await screen.findByRole("timer", {}, { timeout: 2500 });
		const sent = core.sent.filter((c) => c.kind === "match.play");
		expect(sent[0]?.payload).toEqual({
			strategy: { ...plan.strategy, tempo: other },
		});
	});
});

test("U2: the game plan compares both moments and describes an unchanged range", async () => {
	await render();
	await screen.findByRole("button", { name: "Play" });
	expect(screen.getByText("Before draft")).toBeTruthy();
	expect(screen.getByText("After draft")).toBeTruthy();
	expect(await screen.findByText("The draft changes little")).toBeTruthy();
	expect(screen.getAllByText("45–65%")).toHaveLength(2);
});

test("U2: the chance before the draft shows while the other one is on its way", async () => {
	const { api } = await render();
	await screen.findByText("The draft changes little");
	const original = api.query.getMockImplementation();
	if (!original) throw new Error("Missing test core");
	let after: WinChance | null = null;
	api.query.mockImplementation(async (query) =>
		query.kind === "odds.view"
			? oddsAnswer({ before: oddsRange(50, 65), after })
			: original(query),
	);
	const [other] = screen.getAllByRole("radio", { checked: false });
	if (!other) throw new Error("Missing option");
	await userEvent.setup().click(other);
	await screen.findByText("50–65%");
	expect(screen.getByText("Calculating")).toBeTruthy();
	const live = document.querySelector('[data-odds] [aria-live="polite"]');
	expect(live?.textContent).toBe("");
	after = oddsRange(60, 75);
	await screen.findByText("60–75%");
	expect(screen.getByText("The draft favors you")).toBeTruthy();
	expect(live?.textContent).toContain("60–75%");
});

test("the profile compares both teams on the plan, and each lever moves only the user's side (#1783)", async () => {
	const user = userEvent.setup();
	const core = await render();
	const profile = within(
		await screen.findByRole("region", { name: "Team profiles" }),
	);
	expect(profile.getAllByRole("img", { name: /^\w+: / })).toHaveLength(8);
	const shown = async () => {
		const last = core.api.query.mock.calls
			.map(([query]) => query)
			.filter(({ kind }) => kind === "match.preview")
			.at(-1);
		if (!last) throw new Error("no preview asked");
		const result = await core.api.query(last);
		if (!result.ok) throw new Error(JSON.stringify(result));
		return result.view as MatchPreview;
	};
	const widths = () =>
		profile
			.getAllByRole("img", { name: /^\w+: / })
			.map((row) => row.innerHTML.match(/width: \d+%/g)?.join());
	const before = { view: await shown(), bars: widths() };
	// The plan starts on the suggestion: pick another tempo.
	const [tempo] = checked("tempo");
	await user.click(
		choice("tempo").getByRole("radio", {
			name: tempo === "fast" ? /^Slow/ : /^Fast/,
		}),
	);
	await waitFor(() => expect(widths()).not.toEqual(before.bars));
	// The bars never leave the screen while the new ones arrive.
	expect(profile.getAllByRole("img", { name: /^\w+: / })).toHaveLength(8);
	const after = await shown();
	const then = before.view.profile?.phases[0];
	const now = after.profile?.phases[0];
	expect(now?.own.total).not.toBe(then?.own.total);
	expect(now?.rival).toEqual(then?.rival);
});
