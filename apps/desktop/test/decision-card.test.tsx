import type { NewsItem } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { seenMail } from "../src/renderer/careers/seen-marks";
import { currency } from "../src/renderer/settings/currency";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore } from "./careers-core";
import {
	bet,
	challenge,
	messageOf,
	promise,
	withDecisions,
} from "./decision-kit";
import { kept, withMail } from "./mail-kit";
import { newsItem, withNews } from "./news-kit";
import { openCareer } from "./open-career";

// Plan 55, U1 and U2 (#2090): the card of a decision, the same one in Correo
// and in Noticias, says what each answer gives and costs before it is chosen.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	seenMail.set({});
	currency.set("usd");
	mySeries.set("stop");
	setViewportHeight(720);
});

const careers = careersCore();
const plain = (text: string | null | undefined) =>
	(text ?? "")
		.replace(/[\u00a0\u202f]/g, " ")
		.replace(/\s+/g, " ")
		.trim();

interface Told {
	readonly open?: ReturnType<typeof challenge> | null;
	readonly promises?: ReturnType<typeof promise>[];
	readonly kept?: object[];
	readonly news?: NewsItem[];
	readonly locale?: "es-ES" | "en-US";
}

const SECTIONS = {
	mail: /^(Correo|Mail)/,
	news: /^(Noticias|News)/,
} as const;

async function open(
	section: keyof typeof SECTIONS,
	{ open = null, promises = [], kept = [], news = [], locale }: Told,
) {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	const isLetter = open && !["press", "fans"].includes(open.asker);
	withDecisions(apis, open, promises);
	withMail(apis, { waiting: isLetter ? [messageOf(open)] : [], kept });
	const listeners: Parameters<typeof apis.core.subscribe>[0][] = [];
	const { subscribe } = apis.core;
	apis.core.subscribe = (listener) => {
		listeners.push(listener);
		return subscribe(listener);
	};
	withNews(apis, [{ year: 2026, monday: -3, weeks: [[], news] }]);
	const career = await openCareer({ ...careers, apis: () => apis }, locale);
	await career.user.click(
		await career.sidebar.findByRole("button", { name: SECTIONS[section] }),
	);
	await screen.findByRole("heading", { level: 1, name: SECTIONS[section] });
	await screen.findAllByRole("heading", { level: 2 });
	/** The core tells the user's answer to every screen. */
	const tellAnswer = () => {
		for (const listener of listeners)
			listener([{ type: "dilemma.answered" }] as never);
	};
	return { ...career, apis, tellAnswer };
}

const card = () => screen.getByRole("article");
const answers = () => within(card()).getAllByRole<HTMLInputElement>("radio");
const describedBy = (element: HTMLElement) =>
	plain(
		(element.getAttribute("aria-describedby") ?? "")
			.split(" ")
			.map((id) => document.getElementById(id)?.textContent)
			.join(" "),
	);
const nameOf = (radio: HTMLElement) =>
	plain(
		document.getElementById(radio.getAttribute("aria-labelledby") ?? "")
			?.textContent,
	);
const send = () =>
	within(card()).getByRole("button", { name: /^(Responder|Answer)$/ });
const isOff = (button: HTMLElement) =>
	button.getAttribute("aria-disabled") === "true" ||
	(button as HTMLButtonElement).disabled;
const answered = (apis: { core: { send: ReturnType<typeof vi.fn> } }) =>
	apis.core.send.mock.calls
		.map(([command]) => command as { kind: string; payload: unknown })
		.filter(({ kind }) => kind === "dilemma.answer")
		.map(({ payload }) => payload);

/** The core takes the answer, and tells nothing more of the question. */
function takesAnswers(apis: Awaited<ReturnType<typeof open>>["apis"]) {
	apis.core.send.mockImplementation(async (command) => {
		withDecisions(apis, null);
		const { expectedPosition } = command as { expectedPosition: number };
		return { ok: true, facts: [], position: expectedPosition } as never;
	});
}

describe.each([
	["Correo", "mail", challenge()],
	["Noticias", "news", challenge({ asker: "press" })],
] as const)("a decision in %s", (_, section, question) => {
	test("says of each answer what it gives and what it costs", async () => {
		await open(section, { open: question });
		expect(within(card()).getByRole("heading", { level: 2 }).textContent).toBe(
			"El reto",
		);
		expect(plain(card().textContent)).toContain(
			"Puesto 3 en el split, cuando el objetivo era llegar a los playoffs.",
		);
		expect(answers().map(nameOf)).toEqual([
			"«Acepto»",
			"«Acepto, sin adelanto»",
			"«Prefiero sitio en los sueldos»",
		]);
		const [accept, later, wages] = answers().map(describedBy);
		expect(accept).toMatch(/^\+208\.000 \$ para fichar, ya Final será/);
		expect(accept).toContain("la directiva pierde confianza en ti");
		expect(later).toBe(
			"Prometes llegar a la final +260.000 $ para fichar, el año que viene Si cumples −156.000 $ para fichar, el año que viene Si no cumples",
		);
		expect(wages).toBe("+234.000 $ para sueldos −104.000 $ para fichar, ya");
	});

	test("is answered with the keyboard", async () => {
		const { user, apis } = await open(section, { open: question });
		takesAnswers(apis);
		expect(isOff(send())).toBe(true);
		answers()[0]?.focus();
		await user.keyboard(" {ArrowDown}");
		expect(answers().map(({ checked }) => checked)).toEqual([
			false,
			true,
			false,
		]);
		await user.click(send());
		expect(answered(apis)).toEqual([{ id: question.id, option: "no-advance" }]);
	});

	test("takes no comment as an answer", async () => {
		const { user, apis } = await open(section, { open: question });
		takesAnswers(apis);
		const silence = within(card()).getByRole("button", {
			name: "Sin comentarios",
		});
		expect(describedBy(silence)).toBe("No cambia nada");
		await user.click(silence);
		expect(answered(apis)).toEqual([{ id: question.id, option: null }]);
	});
});

test("in English", async () => {
	await open("mail", { open: bet(), locale: "en-US" });
	const [accept, later] = answers().map(describedBy);
	expect(accept).toMatch(/^\+\$208,000 for signings, now Final will be/);
	expect(later).toContain("If it comes off 31%");
});

test("a bet says its odds", async () => {
	await open("mail", { open: bet() });
	expect(describedBy(answers()[1] as HTMLElement)).toBe(
		"Apuestas por llegar a la final +260.000 $ para fichar, el año que viene Si sale bien 31 % −156.000 $ para fichar, el año que viene Si sale mal 69 %",
	);
});

test.each([
	["transfers", "No queda dinero para fichar"],
	["leagueCap", "Pasaría el tope de sueldos de la liga"],
	["objective", "El objetivo de ese split ya está decidido"],
	["window", "El mercado cierra antes"],
	["rounds", "Ya no puedes hacerle más ofertas"],
])("an answer that is off for %s says why", async (blocked, why) => {
	const [first, ...rest] = challenge().options;
	const { user } = await open("mail", {
		open: challenge({ options: [{ ...first, blocked }, ...rest] }),
	});
	const [off] = answers();
	expect(off?.getAttribute("aria-disabled")).toBe("true");
	expect(describedBy(off as HTMLElement)).toContain(why);
	await user.click(off as HTMLElement);
	expect(off?.checked).toBe(false);
	expect(isOff(send())).toBe(true);
});

test.each([
	[challenge(), /^Hasta el 28 ene$/],
	[challenge({ day: null }), "Antes de tus dos próximas series"],
	[challenge({ day: null, until: "nextSeries" }), "Antes de tu próxima serie"],
	[
		challenge({ day: null, until: "windowClose" }),
		"Hasta que cierre el mercado",
	],
])("says until when", async (question, text) => {
	await open("mail", { open: question });
	expect(
		within(card()).getByText((content) =>
			typeof text === "string" ? content === text : text.test(plain(content)),
		),
	).toBeTruthy();
});

test("the core's refusal is told and the answer stays", async () => {
	const { user, apis } = await open("mail", { open: challenge() });
	const real = apis.core.send.getMockImplementation();
	apis.core.send.mockImplementation(async (command) =>
		(command as { kind: string }).kind === "dilemma.answer"
			? ({ ok: false, error: { code: "over-budget" } } as never)
			: (real?.(command) as never),
	);
	await user.click(answers()[2] as HTMLElement);
	await user.click(send());
	expect(await screen.findByRole("alert")).toBeTruthy();
	expect(answers()[2]?.checked).toBe(true);
});

const [, noAdvance] = challenge().options;
const closed = (change: object) => {
	const { id: _, kind: __, day: ___, ...about } = messageOf(challenge());
	return kept("dilemma", 900, {
		...about,
		id: `${challenge().id}@900`,
		option: noAdvance,
		outcome: "answered",
		...change,
	});
};

describe("once it is over", () => {
	test("the mail says what was chosen and what it brings", async () => {
		await open("mail", { kept: [closed({})] });
		expect(within(card()).getByRole("heading", { level: 2 }).textContent).toBe(
			"El reto",
		);
		const text = plain(card().textContent);
		expect(text).toContain("Acepto, sin adelanto");
		expect(text).toContain("+260.000 $");
		expect(within(card()).queryByRole("radio")).toBeNull();
	});

	test.each([
		["silent", "Sin comentarios"],
		["void", "Se quedó en nada"],
		["left", "Cambiaste de club"],
	])("the mail says it ended %s", async (outcome, text) => {
		await open("mail", { kept: [closed({ option: null, outcome })] });
		expect(plain(card().textContent)).toContain(text);
	});

	test("the mail stays on it, with the focus", async () => {
		const { user, apis, tellAnswer } = await open("mail", {
			open: challenge(),
		});
		apis.core.send.mockImplementation(async (command) => {
			withDecisions(apis, null);
			withMail(apis, { kept: [closed({})] });
			tellAnswer();
			const { expectedPosition } = command as { expectedPosition: number };
			return { ok: true, facts: [], position: expectedPosition } as never;
		});
		await user.click(answers()[1] as HTMLElement);
		await user.click(send());
		await waitFor(() => expect(within(card()).queryByRole("radio")).toBeNull());
		expect(plain(card().textContent)).toContain("Acepto, sin adelanto");
		expect(card().contains(document.activeElement)).toBe(true);
	});

	test("the news stay on it until the user leaves", async () => {
		const { user, apis } = await open("news", {
			open: challenge({ asker: "press" }),
		});
		takesAnswers(apis);
		await user.click(answers()[1] as HTMLElement);
		await user.click(send());
		await waitFor(() => expect(within(card()).queryByRole("radio")).toBeNull());
		expect(plain(card().textContent)).toContain("Acepto, sin adelanto");
		expect(card().contains(document.activeElement)).toBe(true);
	});
});

describe("«Tus promesas»", () => {
	const promises = () =>
		within(screen.getByRole("region", { name: "Tus promesas" }))
			.getAllByRole("listitem")
			.map(({ textContent }) => plain(textContent));

	test("go with the news, each with how it goes", async () => {
		await open("news", {
			news: [newsItem({})],
			promises: [
				promise(),
				promise({
					dilemma: "wages",
					situation: "wages-over-cap",
					on: { kind: "wagesUnderCap" },
					kept: [],
					day: 150,
					progress: { value: 8_900_000, goal: 8_500_000 },
				}),
			],
		});
		const [place, wages] = promises();
		expect(place).toMatch(/^Llegar a la final/);
		expect(place).toContain("Hasta que acabe el split");
		expect(wages).toMatch(/^Bajar los sueldos hasta el tope/);
		expect(wages).toContain("8,90 M$ en sueldos, con un tope de 8,50 M$");
		expect(wages).toContain("Hasta el 31 may");
	});

	test("a bet says its odds", async () => {
		await open("news", {
			promises: [promise({ on: { kind: "bet", on: "qualify", odds: 4_000 } })],
		});
		expect(promises()[0]).toContain("40 %");
		expect(promises()[0]).toContain("Hasta que acabe la temporada");
	});

	test("are not there without any", async () => {
		await open("news", { news: [newsItem({})] });
		expect(screen.queryByRole("region", { name: "Tus promesas" })).toBeNull();
	});
});
