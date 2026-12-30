import { cn } from "@rift-legends/ui-kit/lib/utils";
import { toneOf, withSign } from "../../fans/club-fans";
import { useMoney } from "../../money";
import { useEffectText } from "../decision/stakes";
import type { FigureOf } from "./cover-people";
import { display } from "./drawing-parts";

/**
 * What a decision of the user's gave or took (plan 55, §4; #2090), over whom
 * it was about; nothing if it moved no money.
 */
export function OutcomeOver({
	figure: { amounts },
}: {
	figure: FigureOf<"outcome">;
}) {
	const { money } = useMoney();
	const what = useEffectText();
	if (!amounts.length) return null;
	return (
		<span className="absolute top-[5%] right-[3%] z-3 grid gap-[calc(8*var(--u))] bg-canvas px-[calc(14*var(--u))] py-[calc(10*var(--u))]">
			{amounts.map(({ kind, season, amount }) => (
				<span key={`${kind}-${season}`}>
					<b
						className={cn(
							"block [font-size:calc(22*var(--u))]",
							display,
							toneOf(amount),
						)}
					>
						{withSign(amount, money(Math.abs(amount)))}
					</b>
					<span className="mt-1 block leading-tight [font-size:calc(14*var(--u))]">
						{what({ kind, season })}
					</span>
				</span>
			))}
		</span>
	);
}
