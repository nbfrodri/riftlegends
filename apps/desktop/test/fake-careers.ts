import { vi } from "vitest";
import type { CareersApi } from "../src/shared/bridge";

/** A career library with no careers. */
export const noCareers = (): CareersApi => ({
	list: vi.fn(async () => ({ ok: true as const, careers: [] })),
	remove: vi.fn(async (id: string) => ({
		ok: false as const,
		error: { code: "unknown-career" as const, params: { id } },
	})),
	// The save and open dialogs of main, cancelled (#810).
	export: vi.fn(async () => ({ ok: true as const, canceled: true })),
	import: vi.fn(async () => ({ ok: true as const, canceled: true as const })),
});
