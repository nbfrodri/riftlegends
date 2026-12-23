import { vi } from "vitest";
import type { CareersApi } from "../src/shared/bridge";

/** A career library with no careers. */
export const noCareers = (): CareersApi => ({
	list: vi.fn(async () => ({ ok: true as const, careers: [] })),
	remove: vi.fn(async (id: string) => ({
		ok: false as const,
		error: { code: "unknown-career" as const, params: { id } },
	})),
	backups: vi.fn(async (id: string) => ({
		ok: false as const,
		error: { code: "unknown-career" as const, params: { id } },
	})),
	check: vi.fn(async (id: string) => ({
		ok: false as const,
		error: { code: "unknown-career" as const, params: { id } },
	})),
	restore: vi.fn(async (id: string) => ({
		ok: false as const,
		error: { code: "unknown-career" as const, params: { id } },
	})),
	export: vi.fn(async (id: string) => ({
		ok: false as const,
		error: { code: "unknown-career" as const, params: { id } },
	})),
	import: vi.fn(async () => ({ ok: true as const, canceled: true as const })),
});
