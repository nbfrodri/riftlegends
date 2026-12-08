import { resources } from "@rift-legends/i18n";
import { describe, expect, it } from "vitest";
import {
	careerCommands,
	careerSessionCommands,
	careersRequest,
	ERROR_CODES,
	EXPORT_FAILURES,
	parseCommand,
} from "../index";

// Plan 28, #805: what the renderer may ask the career library, and the name
// and ironman a new career takes. The renderer only ever names careers by id.

const ID = "0b0e7c1e-2f43-4d3a-9a51-6f0e8f1c2d3b";

describe("a careers request", () => {
	it("lists the careers or removes one by its id", () => {
		expect(careersRequest.parse({ action: "list" })).toEqual({
			action: "list",
		});
		expect(careersRequest.parse({ action: "remove", id: ID })).toEqual({
			action: "remove",
			id: ID,
		});
	});

	it.each([
		["an unknown action", { action: "export", id: ID }],
		["no action", { id: ID }],
		["a field it does not know", { action: "list", path: "/tmp/x" }],
		["a path as the id", { action: "remove", id: "../careers/x" }],
		["a Windows path as the id", { action: "remove", id: "careers\\x" }],
		["a parent folder as the id", { action: "remove", id: ".." }],
		["an id with an extension", { action: "remove", id: "x.sqlite" }],
		["an empty id", { action: "remove", id: "" }],
		["a number as the id", { action: "remove", id: 7 }],
		["no id", { action: "remove" }],
		["a text", "list"],
		["an array", [{ action: "list" }]],
	])("rejects %s", (_case, request) => {
		expect(careersRequest.safeParse(request).success).toBe(false);
	});
});

describe("career.create in a career session (N1, N2)", () => {
	const create = (payload: object) =>
		parseCommand(careerSessionCommands, {
			v: 1,
			kind: "career.create",
			sessionId: 1,
			expectedPosition: 0,
			payload,
		});
	const career = { team: "T1", seed: 9, name: "Mi carrera", ironman: true };

	it("takes the name and ironman on top of the core's payload", () => {
		const parsed = create(career);
		expect(parsed.ok && parsed.command.payload).toEqual({
			...career,
			content: "real",
			sacking: true,
		});
	});

	it("trims the name and takes up to 60 characters", () => {
		const parsed = create({ ...career, name: `  ${"a".repeat(60)}  ` });
		expect(parsed.ok && parsed.command.payload).toMatchObject({
			name: "a".repeat(60),
		});
	});

	it.each([
		["no name", { team: "T1", seed: 9, ironman: false }],
		["an empty name", { ...career, name: "   " }],
		["a name of 61 characters", { ...career, name: "a".repeat(61) }],
		["no ironman", { team: "T1", seed: 9, name: "x" }],
		["an ironman that is not a boolean", { ...career, ironman: 1 }],
	])("rejects %s", (_case, payload) => {
		expect(create(payload)).toMatchObject({
			ok: false,
			error: { code: "invalid-command" },
		});
	});

	it("leaves the core's career.create without them", () => {
		expect(
			parseCommand(careerCommands, {
				v: 1,
				kind: "career.create",
				sessionId: 1,
				expectedPosition: 0,
				payload: career,
			}).ok,
		).toBe(false);
	});
});

it("has the errors of the career library", () => {
	expect(ERROR_CODES).toEqual(
		expect.arrayContaining([
			"career-busy",
			"career-damaged",
			"career-invalid",
			"export-failed",
		]),
	);
});

it.each(Object.entries(resources))(
	"explains each reason of export-failed in the %s catalog (#810)",
	(_, { translation }) => {
		expect(EXPORT_FAILURES).toContain("careers-folder");
		for (const reason of EXPORT_FAILURES)
			expect(translation, reason).toHaveProperty([
				`exportFailed.reason.${reason}`,
			]);
	},
);
