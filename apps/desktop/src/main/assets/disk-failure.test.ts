import { describe, expect, it } from "vitest";
import { diskFailure } from "./disk";

const error = (fields: Record<string, unknown>) =>
	Object.assign(new Error(String(fields.code)), fields);

describe("the disk's reason for a failed write (#1364)", () => {
	it.each([
		["ENOSPC", "disk-full"],
		["EACCES", "read-only"],
		["EPERM", "read-only"],
	] as const)("a file system %s is %s", (code, reason) => {
		expect(
			diskFailure(error({ code, syscall: "open", path: "/profile/x.part" })),
		).toBe(reason);
	});

	it.each(["EPERM", "EACCES"])(
		"an %s from a refused connection is not the disk's",
		(code) => {
			expect(
				diskFailure(
					error({
						code,
						syscall: "connect",
						address: "203.0.113.1",
						port: 443,
					}),
				),
			).toBeUndefined();
		},
	);
});
