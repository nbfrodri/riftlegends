import type {
	MarketOverview,
	StaffId,
	StaffPositions,
} from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useSeasonYear } from "../../careers/career-session";
import { Photo, PostIcon } from "../../database/staff-person";
import type { Member } from "../../database/staff-table";
import { useMarketOverview } from "../market-data";
import { dayText } from "../window-text";
import type { Scout } from "./search-text";

// Who goes (plan 58, E1 and E2): when each one would be back, how good an eye
// they have and what nobody does meanwhile.

/** The post they leave for some days. */
const postOf = (person: string, positions: StaffPositions | undefined) =>
	(["assistantCoach", "sportingDirector"] as const).find(
		(post) => positions?.[post] === person,
	) ?? "analyst";

export function ScoutChoice({
	scouts,
	members,
	positions,
	value,
	onChange,
}: {
	scouts: readonly Scout[];
	members: readonly Member[];
	positions: StaffPositions | undefined;
	value: StaffId | null;
	onChange: (person: StaffId) => void;
}) {
	const { t, i18n } = useTranslation();
	const year = useSeasonYear() ?? 0;
	const id = useId();
	const market = useMarketOverview().data;
	const chosen = scouts.find(({ person }) => person === value);
	return (
		<div className="flex flex-1 flex-col gap-2.5">
			<span
				id={id}
				className="-mb-1 text-center text-[14px] text-muted leading-none"
			>
				{t("market.search.who")}
			</span>
			<div role="radiogroup" aria-labelledby={id} className="grid gap-1.5">
				{scouts.map(({ person, days, until, inTime, confidence }) => {
					const member = members.find((one) => one.id === person);
					const post = postOf(person, positions);
					const date = dayText(year, until, i18n.language);
					return (
						<label
							key={person}
							className={cn(
								"relative",
								inTime ? "press cursor-pointer" : "cursor-default",
							)}
						>
							<input
								type="radio"
								name={id}
								value={person}
								checked={person === value}
								disabled={!inTime}
								onChange={() => onChange(person)}
								className="peer absolute size-px opacity-0"
							/>
							<span className="flex items-center gap-3 border border-line bg-surface py-1.5 ps-1.5 pe-3 peer-checked:border-action peer-checked:bg-canvas peer-not-checked:peer-enabled:hover:bg-line peer-focus-visible:outline-2 peer-focus-visible:outline-action peer-focus-visible:outline-offset-2">
								<span className={cn(!inTime && "opacity-60 grayscale")}>
									<Photo
										person={{ id: person, name: member?.name ?? person }}
										size="h-14 w-11"
									/>
								</span>
								<span className="grid min-w-0 flex-1 gap-1 leading-tight">
									<b className="truncate font-semibold text-[16px]">
										{member?.name ?? person}{" "}
									</b>
									<span className="flex items-center gap-1.5 text-[13px] text-muted">
										<PostIcon post={post} />
										{t(`staff.role.${post}`)}{" "}
									</span>
								</span>
								{inTime ? (
									<span className="grid w-[116px] shrink-0 justify-items-center gap-1 leading-tight">
										<b className="font-semibold text-[15px] tabular-nums">
											{t("market.search.days", { count: days })}{" "}
										</b>
										<span className="text-[13px] text-muted">
											{t(`market.search.confidence.${confidence}`)}
										</span>
									</span>
								) : (
									<span className="max-w-[150px] text-center text-[13px] text-warn leading-tight">
										{t("market.search.late", { date })}
									</span>
								)}
							</span>
						</label>
					);
				})}
			</div>
			{chosen && (
				<div
					aria-live="polite"
					className="grid flex-1 content-center gap-1.5 bg-surface p-3 text-center text-[14px] leading-snug"
				>
					<b className="font-semibold text-[16px]">
						{t("market.search.back", {
							date: dayText(year, chosen.until, i18n.language),
						})}
					</b>
					{market && isClosedOn(chosen.until, market.window) && (
						<p className="text-warn">{t("market.search.closedThen")}</p>
					)}
					<Meanwhile
						scout={chosen}
						scouts={scouts}
						members={members}
						positions={positions}
					/>
				</div>
			)}
		</div>
	);
}

/** Whether the window of now is over by then, or the next one is yet to open. */
const isClosedOn = (day: number, window: MarketOverview["window"]) =>
	window.status === "open"
		? day > window.closes
		: window.opens === null || day < window.opens;

/** What their post no longer does until they are back (E2). */
function Meanwhile({
	scout: { person },
	scouts,
	members,
	positions,
}: {
	scout: Scout;
	scouts: readonly Scout[];
	members: readonly Member[];
	positions: StaffPositions | undefined;
}) {
	const { t } = useTranslation();
	const post = postOf(person, positions);
	if (post !== "analyst") return <p>{t(`market.search.without.${post}`)}</p>;
	// Those already away are not among the scouts.
	const stays = (id: string | null | undefined) =>
		id !== person && scouts.some((scout) => scout.person === id);
	const nameOf = (id: string | null | undefined) =>
		members.find((member) => member.id === id)?.name;
	const analyst = nameOf(positions?.analysts.find(stays));
	if (analyst !== undefined)
		return <p>{t("market.search.without.oneAnalyst", { name: analyst })}</p>;
	const director = positions?.sportingDirector;
	const name = stays(director) ? nameOf(director) : undefined;
	return (
		<p>
			{name === undefined
				? t("market.search.without.analyst")
				: t("market.search.without.onlyDirector", { name })}
		</p>
	);
}
