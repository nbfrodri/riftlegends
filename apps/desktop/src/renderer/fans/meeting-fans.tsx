import type { CareerClubFans } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { useFinances } from "../careers/finances";
import { CoreErrorMessage } from "../core";
import { TeamCrest } from "../draft/team-crest";
import { useClubFans, useFansText } from "./club-fans";
import { FansChange } from "./fans-marks";
import { Stand } from "./stand";

/** The fans of the club over the preseason meeting (plan 30, U1; #2018). */
export function MeetingFans({ session }: { session: number }) {
	const finances = useFinances(session);
	const fans = useClubFans(session, finances.data?.team);
	const { t } = useTranslation();
	if (fans.data) return <Band session={session} fans={fans.data} />;
	const error = finances.error ?? fans.error;
	if (error)
		return (
			<div className="flex h-[92px] items-center bg-surface px-4">
				<CoreErrorMessage error={error} />
			</div>
		);
	// A club without a budget has no fans to tell.
	if (finances.data === null || fans.data === null) return null;
	// The meeting has its height from the start: it does not jump.
	return (
		<div role="status" className="h-[92px] bg-surface">
			<span className="sr-only">{t("draft.loading")}</span>
		</div>
	);
}

function Band({ session, fans }: { session: number; fans: CareerClubFans }) {
	const { t } = useTranslation();
	const text = useFansText(session, fans);
	const main = fans.moved?.main;
	const why = !fans.moved
		? t("career.fans.firstMeeting")
		: main && `${text.titleOf(main)}. ${text.noteOf(main)}.`;
	const asked = text.asked;
	const shown = (
		<div
			className="flex min-w-0 items-center gap-4 py-3"
			{...(asked && {
				role: "img",
				"aria-label": [
					text.move,
					text.change?.spoken,
					why?.replace(/\.$/, ""),
					`${t("career.fans.board")}: ${asked}`,
				]
					.filter(Boolean)
					.join(". "),
				tabIndex: 0,
			})}
		>
			<TeamCrest
				id={fans.team}
				name={text.clubName(fans.team)}
				className="size-14 shrink-0"
			/>
			<span className="grid min-w-0 gap-2">
				<span className="flex items-center gap-2.5">
					<b className="whitespace-nowrap font-bold font-display text-[clamp(17px,2.5vh,22px)] leading-none tracking-[-0.03em]">
						{text.move}
					</b>
					<FansChange text={text} size={18} className="text-[17px]" />
				</span>
				{why && (
					<span className="text-[14px] text-muted leading-snug">{why}</span>
				)}
			</span>
		</div>
	);
	return (
		<section
			aria-label={t("career.fans.title")}
			className="flex h-[92px] items-center justify-between gap-6 bg-surface pl-4"
		>
			{asked ? (
				<Tooltip heading={t("career.fans.board")} content={asked}>
					{shown}
				</Tooltip>
			) : (
				shown
			)}
			<Stand
				fans={fans}
				size="strip"
				className="h-[92px] w-[300px] shrink-0 self-end"
			/>
		</section>
	);
}
