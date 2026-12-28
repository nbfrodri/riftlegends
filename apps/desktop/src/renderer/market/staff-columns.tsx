import type { StaffRole } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import type { DataTableColumn } from "@rift-legends/ui-kit/components/data-table";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { CellFilter, usePersonColumns } from "../database/player-columns";
import { Level, PostIcon } from "../database/staff-person";
import { knownRole, type Member } from "../database/staff-table";
import { TeamCrest } from "../draft/team-crest";
import { useMoney } from "../money";
import { FlaggedName, Free, LeagueMark, termColumns } from "./market-columns";
import type { StaffRow } from "./staff-rows";

type Column = DataTableColumn<StaffRow>;

/** What the user's club can pay for a clause; `null` without a club. */
export type Purse = { readonly open: boolean; readonly left: number } | null;

/** The club as its crest and its league: their names are in the tooltips. */
function ClubCell({
	row,
	onTeam,
}: {
	row: StaffRow;
	onTeam: (team: string) => void;
}) {
	const { t } = useTranslation();
	const { team, teamName, league } = row;
	if (team === null) return <Free />;
	return (
		<span className="inline-flex items-center gap-2 align-middle">
			<CellFilter
				label={t("market.filterBy", { value: teamName })}
				onClick={() => onTeam(team)}
			>
				<TeamCrest id={team} name={teamName} className="size-5 shrink-0" />
				<span className="sr-only">{teamName}</span>
			</CellFilter>
			{league && <LeagueMark league={league} />}
		</span>
	);
}

const TONES = { up: "text-good", down: "text-bad", same: "text-muted" };

/** The level in the post and how far it is from who would lose it. */
function LevelCell({
	row,
	rival,
}: {
	row: StaffRow;
	rival: Member | undefined;
}) {
	return (
		<span className="inline-grid grid-cols-[3ch_3ch] items-baseline gap-1.5">
			<Level value={row.level} className="text-right font-semibold" />
			{rival && rival.id !== row.id && (
				<Versus difference={row.level - rival.level} name={rival.name} />
			)}
		</span>
	);
}

/** How far a level is from that of somebody else. */
export function Versus({
	difference,
	name,
}: {
	difference: number;
	name: string;
}) {
	const { t, i18n } = useTranslation();
	const signed = new Intl.NumberFormat(i18n.language, {
		signDisplay: "exceptZero",
	})
		.format(difference)
		.replace("-", "−");
	const said = difference
		? t("market.staff.versus", { difference: signed, name })
		: t("market.staff.same", { name });
	const tone = difference > 0 ? "up" : difference < 0 ? "down" : "same";
	return (
		<Tooltip content={said}>
			<span
				data-row-tooltip
				className={cn("text-left text-[13px]", TONES[tone])}
			>
				<span aria-hidden="true">{signed}</span>
				<span className="sr-only">{said}</span>
			</span>
		</Tooltip>
	);
}

/** The buyout: grey while it cannot be paid, red if the club is short of it. */
function ClauseCell({ dollars, purse }: { dollars: number; purse: Purse }) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const lacks = purse ? dollars - purse.left : 0;
	const why =
		purse && !purse.open
			? t("contract.state.closed")
			: lacks > 0
				? t("contract.state.short", { amount: money(lacks) })
				: undefined;
	return (
		<Tooltip heading={money(dollars)} content={why}>
			<span
				data-row-tooltip
				className={cn(why && (purse?.open ? "text-bad" : "text-muted"))}
			>
				{short(dollars)}
				{why && <span className="sr-only"> {why}</span>}
			</span>
		</Tooltip>
	);
}

/** The role they are known for; an estimated one says so (plan 29, D2). */
const roleText = (member: Member, t: Translate) =>
	member.estimated?.includes("role")
		? `${knownRole(member, t)} (${t("staff.estimatedText")})`
		: knownRole(member, t);

/** Keep `onTeam` stable, or every render mounts the cells again. */
export function useStaffColumns({
	post,
	postHelp,
	rival,
	purse,
	mine,
	season,
	onTeam,
}: {
	post: StaffRole;
	/** Which attributes count in the post. */
	postHelp: string;
	/** Who would lose the post to a newcomer, by their level in it. */
	rival: Member | undefined;
	purse: Purse;
	mine: string | undefined;
	season: number;
	onTeam: (team: string) => void;
}) {
	const { t } = useTranslation();
	const role = useMemo<Column>(
		() => ({
			id: "role",
			header: t("market.staff.role"),
			headerHelp: { heading: t("staff.known") },
			value: (member) => knownRole(member, t),
			cell: (member) => (
				<Tooltip content={roleText(member, t)}>
					<span data-row-tooltip className="inline-flex align-middle">
						<PostIcon
							post={member.knownRole.role}
							position={
								"position" in member.knownRole
									? member.knownRole.position
									: undefined
							}
						/>
						<span className="sr-only">{roleText(member, t)}</span>
					</span>
				</Tooltip>
			),
			numeric: true,
			width: "3.5rem",
		}),
		[t],
	);
	const { columns } = usePersonColumns<StaffRow>(t("staff.name"), role);
	return useMemo((): Column[] => {
		const [value, contract] = termColumns<StaffRow>(t, season);
		// They add up to what a window of 1280 px leaves beside the panel.
		const own: Readonly<Record<string, Partial<Column>>> = {
			player: {
				width: "10.625rem",
				cell: (row) => <FlaggedName row={row} />,
			},
			age: { width: "3.25rem" },
			role: {},
			team: {
				width: "5.25rem",
				value: (row) =>
					row.team === null ? t("market.status.free") : row.teamName,
				cell: (row) => <ClubCell row={row} onTeam={onTeam} />,
			},
			rating: {
				width: "5.5rem",
				descFirst: true,
				headerHelp: {
					heading: t("market.staff.level", { post: t(`staff.role.${post}`) }),
					content: postHelp,
				},
				cell: (row) => <LevelCell row={row} rival={rival} />,
			},
		};
		return [
			...columns.flatMap((column) => {
				const change = own[column.id];
				return change ? [{ ...column, ...change }] : [];
			}),
			// Small values go whole: «60.000–90.000 $».
			{ ...value, width: "8rem" },
			{
				id: "clause",
				header: t("contract.clause"),
				value: ({ market }) => market?.contract?.buyout ?? null,
				cell: ({ team, market }) =>
					market?.contract?.buyout != null && (
						<ClauseCell
							dollars={market.contract.buyout}
							purse={team === mine ? null : purse}
						/>
					),
				numeric: true,
				width: "5.5rem",
			},
			contract,
		];
	}, [t, columns, post, postHelp, rival, purse, mine, season, onTeam]);
}
