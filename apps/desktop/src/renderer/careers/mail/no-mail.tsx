import type { ContentDatabase } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { UserCog } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Crest, display, Person } from "../news/drawing-parts";
import { useCast } from "../news/news-data";
import { someone } from "./letter";

function Sender({
	kind,
	children,
}: {
	kind: "clubs" | "players" | "board" | "staff";
	children: ReactNode;
}) {
	const { t } = useTranslation();
	return (
		<li className="flex min-h-0 min-w-0 flex-col bg-panel">
			<span className="relative block min-h-0 w-full flex-1 overflow-hidden bg-surface [container-type:size]">
				{children}
			</span>
			<span className="grid shrink-0 gap-1.5 p-4">
				<h3 className={cn("text-[18px]", display)}>
					{t(`career.mail.from.${kind}`)}
				</h3>
				<span className="text-[14px] text-muted leading-snug">
					{t(`career.mail.from.${kind}.detail`)}
				</span>
			</span>
		</li>
	);
}

/** Nobody has written yet: who will (plan 56, U1). */
export function NoMail({
	database,
	team,
}: {
	database: ContentDatabase | undefined;
	/** The user's club, if they have one. */
	team: string | undefined;
}) {
	const { t } = useTranslation();
	const cast = useCast();
	const teams = database?.teams.filter(({ id }) => id !== team) ?? [];
	const league = team === undefined ? undefined : cast.leagueOf(team);
	const rivals = teams.filter((other) => !league || other.league === league);
	const five = team === undefined ? [] : cast.lineupOf(team);
	const star = five[2] ?? five[0];
	const member = database?.staff?.members.find((one) => one.team === team);
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<div className="grid shrink-0 gap-2 bg-panel px-6 py-7">
				<h2 className={cn("text-[30px]", display, "whitespace-normal")}>
					{t("career.mail.empty")}
				</h2>
				<p className="text-[16px] text-muted">
					{t("career.mail.empty.detail")}
				</p>
			</div>
			<ul className="grid min-h-0 flex-1 auto-cols-fr grid-flow-col gap-2">
				<Sender kind="clubs">
					<span className="absolute inset-[12%] grid grid-cols-2 place-items-center gap-4">
						{rivals.slice(0, 4).map(({ id }) => (
							<Crest key={id} club={id} className="h-[21cqh] w-[34cqw]" />
						))}
					</span>
				</Sender>
				{star && (
					<Sender kind="players">
						<Person
							{...someone(cast, team)(star.player)}
							className="inset-x-0 h-[92%]"
						/>
					</Sender>
				)}
				{team !== undefined && (
					<Sender kind="board">
						<span className="absolute inset-0 grid place-items-center">
							<Crest club={team} className="h-[40cqh] w-[56cqw]" />
						</span>
					</Sender>
				)}
				<Sender kind="staff">
					{member ? (
						<Person
							{...someone(cast, team)(member.id)}
							className="inset-x-0 h-[92%]"
						/>
					) : (
						<UserCog
							aria-hidden="true"
							strokeWidth={1.4}
							className="absolute inset-[28%] size-[44%] text-muted"
						/>
					)}
				</Sender>
			</ul>
		</div>
	);
}
