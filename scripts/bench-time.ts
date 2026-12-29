import { appendFileSync } from "node:fs";

// bench-run.yml retries only unjudged times, and fails on the third runner.
export function reportTime({
	label,
	verdict,
	reason,
	figures,
	skip,
	notJudged = process.env.RIFT_BENCH_NOT_JUDGED,
}: {
	label: string;
	verdict: "fits" | "fails" | "not judged";
	reason: string;
	figures: string;
	skip: (note: string) => unknown;
	notJudged?: string | undefined;
}): void {
	if (verdict === "fits") return;
	if (verdict === "fails")
		throw new Error(`${label}: over its budget (${figures})`);
	const note = `${label}: not judged, ${reason} (${figures})`;
	console.log(note);
	if (notJudged) appendFileSync(notJudged, `${note}\n`);
	skip(note);
}
