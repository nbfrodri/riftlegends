import { describe, expect, it } from "vitest";
import { careerDispatcher } from "../career/handlers";
import { seasonDispatcher } from "../competition/handlers";
import { draftDispatcher } from "../draft/index";
import { debugDispatcher } from "./debug";

const kinds = (record: object) => Object.keys(record).sort();

describe.each([
	["draft", draftDispatcher],
	["season", seasonDispatcher],
	["debug", debugDispatcher],
	["career", careerDispatcher],
])("the %s dispatcher (E3)", (_name, dispatcher) => {
	it("has one handler for each command of its catalog, and no other", () => {
		expect(kinds(dispatcher.handlers.commands)).toEqual(
			kinds(dispatcher.catalogs.commands.kinds),
		);
	});

	it("has one handler for each query of its catalog, and no other", () => {
		expect(kinds(dispatcher.handlers.queries)).toEqual(
			kinds(dispatcher.catalogs.queries.kinds),
		);
	});
});
