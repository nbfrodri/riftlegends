import type { Side } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { MapIcon } from "../assets/map-icon";
import { clockTime } from "./playback";
import type { TeamMap } from "./team-map";

const objectives = ["grub", "dragon", "herald", "baron", "elder"] as const;

/** Icon, count and name; mirrored on red, so both columns face the map. */
const row = {
	blue: {
		grid: "grid-cols-[auto_auto_minmax(0,1fr)]",
		icon: "col-start-1",
		value: "col-start-2",
		name: "col-start-3 text-left",
	},
	red: {
		grid: "grid-cols-[minmax(0,1fr)_auto_auto]",
		icon: "col-start-3",
		value: "col-start-2",
		name: "col-start-1 text-right",
	},
} as const;

/**
 * One team's column beside the map (#876): its name, the towers it keeps and
 * the objectives it took, in its side colour. The structures themselves stand
 * on the map.
 */
export function TeamPanel({
	side,
	name,
	view,
}: {
	side: Side;
	name: string;
	view: TeamMap;
}) {
	const { t } = useTranslation();
	const value = (kind: (typeof objectives)[number]) =>
		kind === "dragon"
			? t("draft.match.dragonCount", { count: view.objectives.dragons })
			: view.objectives[`${kind}s`];
	const effects: {
		kind: "baron" | "herald" | "elder" | "soul";
		remaining: number | null;
	}[] = [
		...view.effects,
		...(view.objectives.soul
			? [{ kind: "soul" as const, remaining: null }]
			: []),
	];
	const align = side === "red" ? "text-right" : "";
	return (
		<section
			aria-label={t("draft.match.teamMap", { team: name })}
			data-side={side}
			className={`flex min-h-0 min-w-0 flex-col gap-[clamp(6px,1.4vh,16px)] text-[clamp(13px,0.95vw,19px)] ${align}`}
		>
			<Tooltip content={name}>
				<h2 className="truncate font-bold font-display text-(--side) text-[clamp(16px,1.35vw,28px)] leading-[1.1] tracking-[-0.045em]">
					{name}
				</h2>
			</Tooltip>
			<p className="text-muted">
				{t("draft.match.towersStanding")}{" "}
				<b className="whitespace-nowrap text-text">
					{t("draft.match.ofTotal", {
						count: view.towers.standing,
						total: view.towers.total,
					})}
				</b>
			</p>
			{effects.length > 0 && (
				<ul
					aria-label={t("draft.match.effects")}
					className={`flex flex-col gap-1 ${side === "red" ? "items-end" : "items-start"}`}
				>
					{effects.map(({ kind, remaining }) => {
						const label =
							kind === "soul"
								? t("draft.match.soul")
								: t(`draft.match.kind.${kind}`);
						return (
							<li
								key={kind}
								aria-label={
									kind === "soul" || remaining === null
										? label
										: t("draft.match.effectLabel", {
												name: label,
												time: clockTime(remaining),
											})
								}
								className={`flex items-center gap-1.5 font-bold text-(--side) ${side === "red" ? "flex-row-reverse" : ""}`}
							>
								<MapIcon
									kind={kind === "soul" ? "dragon" : kind}
									size="size-[1.3em]"
								/>
								<span aria-hidden="true">
									{label}
									{remaining !== null && (
										<span className="font-normal text-text tabular-nums">
											{` ${clockTime(remaining)}`}
										</span>
									)}
								</span>
							</li>
						);
					})}
				</ul>
			)}
			{/* The rows share out the column's height: no gap pools under them. */}
			<dl className="grid flex-1 content-evenly gap-y-1">
				{objectives.map((kind) => {
					const taken = view.objectives[`${kind}s`] > 0;
					return (
						<div
							key={kind}
							data-taken={taken}
							className={`grid items-center gap-x-2 ${row[side].grid}`}
						>
							<dt className="contents">
								<span
									className={`row-start-1 inline-flex ${row[side].icon} ${taken ? "" : "opacity-45"}`}
								>
									<MapIcon kind={kind} size="size-[1.5em]" />
								</span>
								<span
									className={`row-start-1 truncate text-muted ${row[side].name}`}
								>
									{t(`draft.match.objective.${kind}`)}
								</span>
							</dt>
							<dd
								className={`row-start-1 whitespace-nowrap font-bold text-[1.1em] ${row[side].value} ${taken ? "text-(--side)" : ""}`}
							>
								{value(kind)}
							</dd>
						</div>
					);
				})}
			</dl>
		</section>
	);
}
