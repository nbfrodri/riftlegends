import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tempDir } from "./toy";

// #1365: a rename that publishes a file is on disk only once its folder is
// synced. Without that, a power cut right after it can undo a career just
// created, imported or restored (the file stays whole, but under its old
// name). Windows cannot open a folder to sync it, and its rename is durable.

/** What the writer did to the disk, in order: `sync <path>` and `rename <to>`. */
const steps: string[] = [];

const platform = Object.getOwnPropertyDescriptor(process, "platform");
const pretend = (value: NodeJS.Platform) =>
	Object.defineProperty(process, "platform", { ...platform, value });

/** The error a sync of a folder throws, if the disk refuses it. */
const refusal = { code: undefined as string | undefined };
const refuseFolder = async (path: string) => {
	const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
	if (refusal.code && fs.statSync(path).isDirectory())
		throw Object.assign(new Error(`${refusal.code}: fsync`), {
			code: refusal.code,
		});
};
const refuseFolderSync = (path: string, fs: typeof import("node:fs")) => {
	if (refusal.code && fs.statSync(path).isDirectory())
		throw Object.assign(new Error(`${refusal.code}: fsync`), {
			code: refusal.code,
		});
};

/** `node:fs` that logs each sync and rename, with the path of each sync. */
const loggingFs = async () => {
	const real = await vi.importActual<typeof import("node:fs")>("node:fs");
	const paths = new Map<number, string>();
	vi.doMock("node:fs", () => ({
		...real,
		openSync: (...args: Parameters<typeof real.openSync>) => {
			const fd = real.openSync(...args);
			paths.set(fd, String(args[0]));
			return fd;
		},
		fsyncSync: (fd: number) => {
			steps.push(`sync ${paths.get(fd)}`);
			refuseFolderSync(String(paths.get(fd)), real);
			return real.fsyncSync(fd);
		},
		renameSync: (from: string, to: string) => {
			steps.push(`rename ${to}`);
			return real.renameSync(from, to);
		},
	}));
	return real;
};

/** `node:fs/promises` that logs each sync and rename, as `loggingFs`. */
const loggingFsPromises = async () => {
	const real =
		await vi.importActual<typeof import("node:fs/promises")>(
			"node:fs/promises",
		);
	vi.doMock("node:fs/promises", () => ({
		...real,
		open: async (...args: Parameters<typeof real.open>) => {
			const file = await real.open(...args);
			const sync = file.sync.bind(file);
			file.sync = async () => {
				steps.push(`sync ${String(args[0])}`);
				await refuseFolder(String(args[0]));
				return sync();
			};
			return file;
		},
		rename: async (from: string, to: string) => {
			steps.push(`rename ${to}`);
			return real.rename(from, to);
		},
	}));
};

describe("publishing a file with a rename (#1365)", () => {
	const root = tempDir();
	// `./toy` already loaded `../atomic` with the real fs: each test loads its own.
	beforeEach(() => {
		steps.length = 0;
		refusal.code = undefined;
		vi.resetModules();
	});
	afterEach(() => {
		if (platform) Object.defineProperty(process, "platform", platform);
		vi.doUnmock("node:fs");
		vi.doUnmock("node:fs/promises");
		vi.resetModules();
	});

	// Windows never syncs a folder: these run where one is synced.
	const syncsFolders = it.skipIf(process.platform === "win32");

	syncsFolders("finish syncs the folder after the rename", async () => {
		const fs = await loggingFs();
		const { finish } = await import("../atomic");
		const target = join(root(), "c1.sqlite");
		const part = `${target}.part`;
		fs.writeFileSync(part, "career");
		finish(part, target);
		expect(readFileSync(target, "utf8")).toBe("career");
		expect(steps).toEqual([
			`sync ${part}`,
			`rename ${target}`,
			`sync ${dirname(target)}`,
		]);
	});

	syncsFolders(
		"an async write syncs the folder after the rename too",
		async () => {
			await loggingFsPromises();
			const { writeAtomic } = await import("../atomic");
			const target = join(root(), "c1.rlcareer");
			await writeAtomic(target, async (path) => {
				(await import("node:fs")).writeFileSync(path, "exported");
			});
			expect(readFileSync(target, "utf8")).toBe("exported");
			expect(steps.slice(1)).toEqual([
				`rename ${target}`,
				`sync ${dirname(target)}`,
			]);
		},
	);

	it("does not open the folder on Windows, which cannot sync one", async () => {
		const fs = await loggingFs();
		await loggingFsPromises();
		const { finish, writeAtomic } = await import("../atomic");
		pretend("win32");
		const target = join(root(), "settings.json");
		fs.writeFileSync(`${target}.part`, "{}");
		finish(`${target}.part`, target);
		await writeAtomic(join(root(), "c1.rlcareer"), async () => {});
		expect(steps.filter((step) => step.startsWith("rename"))).toEqual([
			`rename ${target}`,
			`rename ${join(root(), "c1.rlcareer")}`,
		]);
		expect(steps.filter((step) => step === `sync ${root()}`)).toEqual([]);
	});

	// A disk or a file system that cannot sync a folder: the file is already
	// in place, so the write did succeed and must not be reported as failed.
	syncsFolders.each(["EINVAL", "EACCES", "ENOTSUP"])(
		"a folder the disk cannot sync (%s) does not fail a write that is done",
		async (code) => {
			const fs = await loggingFs();
			await loggingFsPromises();
			const { finish, writeAtomic } = await import("../atomic");
			refusal.code = code;
			const target = join(root(), "c1.sqlite");
			fs.writeFileSync(`${target}.part`, "career");
			expect(() => finish(`${target}.part`, target)).not.toThrow();
			await writeAtomic(join(root(), "c1.rlcareer"), async (path) =>
				fs.writeFileSync(path, "exported"),
			);
			expect(readFileSync(target, "utf8")).toBe("career");
			expect(readFileSync(join(root(), "c1.rlcareer"), "utf8")).toBe(
				"exported",
			);
			expect(steps).toContain(`sync ${root()}`);
		},
	);

	it("an import whose folder the disk cannot sync is listed and reported as done", async () => {
		const fs = await loggingFs();
		const dir = root();
		const { careerLibrary } = await import("../library");
		const { firstCareer, label } = await import("./toy");
		const { career } = firstCareer();
		careerLibrary(join(dir, "made"))
			.create("c1", { ...career, label })
			.close();
		const from = join(dir, "c1.rlcareer");
		fs.copyFileSync(join(dir, "made", "c1.sqlite"), from);
		refusal.code = "EINVAL";

		const careers = careerLibrary(join(dir, "careers"));
		expect(() => careers.import("n1", from)).not.toThrow();
		expect(careers.list()).toEqual([
			expect.objectContaining({ id: "n1", status: "ok" }),
		]);
	});
});
