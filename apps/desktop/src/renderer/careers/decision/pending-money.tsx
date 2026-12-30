import type { CareerFinances, OpenPromise } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { toneOf, withSign } from "../../fans/club-fans";
import { useMoney } from "../../money";
import { useDecisionName } from "./decision-money";

// What next year already has to come from the user's decisions (plan 55, §4;
// #2090): what is settled, and both ends of what is not.

interface Line {
	readonly key: string;
	readonly situation: string | undefined;
	readonly amounts: readonly {
		readonly kind: "transfers" | "wageCap";
		readonly amount: number;
		/** What it depends on, if it is not settled. */
		readonly if?: "kept" | "broken" | "won" | "lost";
	}[];
}

function settled({ adjusted = [], season }: CareerFinances): Line[] {
	return adjusted
		.filter((line) => line.season > season)
		.map(({ dilemma, kind, situation, amount }) => ({
			key: `${dilemma}-${kind}`,
			situation,
			amounts: [{ kind, amount }],
		}));
}

function promised({ dilemma, situation, on, kept, broken }: OpenPromise): Line {
	const [good, bad] =
		on.kind === "bet"
			? (["won", "lost"] as const)
			: (["kept", "broken"] as const);
	const next = (ending: OpenPromise["kept"], name: typeof good | typeof bad) =>
		ending.flatMap((effect) =>
			effect.kind !== "target" && effect.season === "next"
				? [{ kind: effect.kind, amount: effect.amount, if: name }]
				: [],
		);
	return {
		key: dilemma,
		situation,
		amounts: [...next(kept, good), ...next(broken, bad)],
	};
}

export function PendingMoney({
	finances,
	promises,
}: {
	finances: CareerFinances;
	promises: readonly OpenPromise[];
}) {
	const { t } = useTranslation();
	const { money } = useMoney();
	const nameOf = useDecisionName();
	const id = useId();
	const lines = [...settled(finances), ...promises.map(promised)].filter(
		({ amounts }) => amounts.length > 0,
	);
	if (!lines.length) return null;
	return (
		<section
			aria-labelledby={id}
			className="flex shrink-0 items-center gap-x-6 bg-panel px-[clamp(12px,1.9vh,22px)] py-2.5 text-[clamp(13px,1vw,17px)] leading-tight"
		>
			<h2 id={id} className="shrink-0 font-semibold">
				{t("career.decision.pending", { year: finances.season + 1 })}
			</h2>
			<ul className="flex min-w-0 flex-wrap gap-x-8 gap-y-1.5">
				{lines.map(({ key, situation, amounts }) => (
					<li key={key} className="flex flex-wrap items-baseline gap-x-3">
						<span className="text-muted">{nameOf(situation)}</span>{" "}
						{amounts.map(({ kind, amount, if: when }) => (
							<span key={`${kind}-${when}`}>
								{when && `${t(`career.decision.if.${when}`)} `}
								<b className={cn("font-semibold tabular-nums", toneOf(amount))}>
									{withSign(amount, money(Math.abs(amount)))}
								</b>{" "}
								{t(`career.decision.pending.${kind}`)}{" "}
							</span>
						))}
					</li>
				))}
			</ul>
		</section>
	);
}
