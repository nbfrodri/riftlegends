import type { OddsRequest, OddsView, WinChance } from "@rift-legends/contracts";
import { act, cleanup, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { WinProbability } from "../src/renderer/draft/win-probability";
import type { CoreApi } from "../src/shared/bridge";
import { oddsRange } from "./draft-core";
import { renderWithCore } from "./season-core";

// Plan 37 (#1658): the colours, texts and states of the win chance, with the
// core's answers written by hand.

afterEach(cleanup);

type Answer = OddsView | "wrong-action" | "internal-error" | null;

const preview = { screen: "preview", series: "s" } as OddsRequest;
const plan = (tempo: "slow" | "fast") =>
	({
		screen: "plan",
		strategy: { tempo, risk: "safe", objectives: "baron" },
	}) as OddsRequest;

/** The screen around it, which can ask for another plan. */
function Asked(props: {
	first: OddsRequest;
	control: { change: (next: OddsRequest) => void };
}) {
	const [params, setParams] = useState(props.first);
	useEffect(() => {
		props.control.change = setParams;
	}, [props.control]);
	return <WinProbability sessionId={1} params={params as never} />;
}

async function show(first: Answer, params = preview, locale = "es-ES") {
	let answer = first;
	const query = vi.fn(async () =>
		answer === "wrong-action" || answer === "internal-error"
			? { ok: false as const, error: { code: answer, params: {} } }
			: { ok: true as const, view: answer },
	);
	const core = { query, subscribe: () => () => {} } as unknown as CoreApi;
	const control = { change: (_next: OddsRequest) => {} };
	await renderWithCore(
		<Asked first={params} control={control} />,
		core,
		locale,
	);
	return {
		answer: (next: Answer) => {
			answer = next;
		},
		change: (next: OddsRequest) => act(() => control.change(next)),
	};
}

const word = (word: "favorite" | "even" | "underdog"): WinChance => ({
	kind: "word",
	word,
	provisional: false,
});
const tones = ["good", "good-soft", "text", "bad-soft", "bad"];
/** The colour tokens an element paints its text with. */
const toneOf = (element: Element) =>
	tones.filter((tone) => element.classList.contains(`text-${tone}`));
const seen = (text: string) =>
	screen.findByText(text, { ignore: "[aria-hidden=true], [aria-live]" });

describe("the colour of the chance", () => {
	test.each([
		[60, 80, "good"],
		[60, 75, "good-soft"],
		[50, 70, "good-soft"],
		[50, 65, "text"],
		[35, 50, "text"],
		[30, 50, "bad-soft"],
		[25, 40, "bad-soft"],
		[20, 40, "bad"],
	])(
		"follows the centre of the range shown: %i–%i is %s",
		async (low, high, tone) => {
			await show({ chance: oddsRange(low, high), name: "Nova" });
			expect(toneOf(await seen(`${low}–${high} %`))).toEqual([tone]);
		},
	);

	test.each([
		["favorite", "Favorito", "good"],
		["even", "Igualado", "text"],
		["underdog", "No favorito", "bad"],
	] as const)("of the word %s", async (key, text, tone) => {
		await show({ chance: word(key), name: null });
		expect(toneOf(await seen(text))).toEqual([tone]);
	});

	test("is neutral while it calculates", async () => {
		await show({ chance: oddsRange(70, 100, true), name: "Nova" });
		expect(toneOf(await seen("70–100 %"))).toEqual(["text"]);
	});
});

describe("what the draft changed", () => {
	test.each([
		[oddsRange(50, 65), oddsRange(55, 70), "El draft no cambia mucho", "muted"],
		[oddsRange(50, 65), oddsRange(45, 60), "El draft no cambia mucho", "muted"],
		[oddsRange(50, 65), oddsRange(60, 75), "El draft te favorece", "good"],
		[oddsRange(50, 65), oddsRange(40, 55), "El draft favorece al rival", "bad"],
		[word("even"), word("favorite"), "El draft te favorece", "good"],
		[word("even"), word("underdog"), "El draft favorece al rival", "bad"],
		[word("even"), word("even"), "El draft no cambia mucho", "muted"],
	])(
		"needs two steps of the range or another word (%#)",
		async (before, after, text, tone) => {
			await show({ before, after }, plan("slow"));
			expect((await seen(text)).classList.contains(`text-${tone}`)).toBe(true);
		},
	);

	test("each moment has its own colour", async () => {
		await show(
			{ before: oddsRange(20, 35), after: oddsRange(65, 80) },
			plan("slow"),
		);
		expect(toneOf(await seen("20–35 %"))).toEqual(["bad"]);
		expect(toneOf(await seen("65–80 %"))).toEqual(["good"]);
	});
});

test.each([
	["es-ES", "Analista: Nova"],
	["en-US", "Analyst: Nova"],
])(
	"names the analyst in %s, from before the first range",
	async (locale, text) => {
		await show({ chance: null, name: "Nova" }, preview, locale);
		expect(await screen.findByText(text)).toBeTruthy();
	},
);

test.each(["wrong-action", "internal-error"] as const)(
	"%s with nothing read yet is not an endless «Calculando»",
	async (code) => {
		await show(code);
		expect(await seen("Estimación no disponible")).toBeTruthy();
		expect(screen.queryByText("Calculando")).toBeNull();
	},
);

test("the space of «Calculando» stays when the analyst takes it", async () => {
	const core = await show({ chance: oddsRange(30, 70, true), name: "Nova" });
	const note = await seen("Calculando");
	const name = screen.getByText("Analista: Nova");
	expect(note.parentElement).toBe(name.parentElement);
	core.answer({ chance: oddsRange(45, 60), name: "Nova" });
	await seen("Analista: Nova");
	expect(screen.getByText("Calculando").getAttribute("aria-hidden")).toBe(
		"true",
	);
});

test("changing the plan keeps the chance before the draft on screen", async () => {
	const before = oddsRange(50, 65);
	const core = await show({ before, after: oddsRange(60, 75) }, plan("slow"));
	await seen("60–75 %");
	core.answer(null);
	core.change(plan("fast"));
	expect(screen.getByText("50–65 %")).toBeTruthy();
	expect(screen.queryByText("60–75 %")).toBeNull();
	expect(await seen("Calculando")).toBeTruthy();
	core.answer({ before, after: oddsRange(40, 55) });
	expect(await seen("40–55 %")).toBeTruthy();
});
