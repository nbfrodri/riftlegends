import { type CareerManager, CONTRACT_VERSION } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage, useCoreQuery } from "../core";
import { CountryFlag } from "../draft/country-flag";
import { ClubTrust } from "./club-trust";
import { Fact, factLabel } from "./fact";
import { useOffers } from "./offers";

// Who manages a club (plan 52, V1; #1762), on its page in a career: the user
// or a manager of the AI, whose profile says how they run it (#1763), with the
// way to their trajectory.

type Asked = { team: string } | { manager: string };

export function useManager(sessionId: number, params: Asked) {
	return useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "career.manager", sessionId, params },
		{ affectedBy: () => false },
	);
}

/** The strip under the header of the club's page. */
export function ClubManager({
	sessionId,
	team,
}: {
	sessionId: number;
	team: string;
}) {
	const { t } = useTranslation();
	const manager = useManager(sessionId, { team });
	if (manager.error) return <CoreErrorMessage error={manager.error} />;
	if (manager.data === undefined) return null;
	return (
		<section
			aria-label={t("career.manager.title")}
			className="flex items-center gap-x-[clamp(20px,2.6vw,44px)] bg-panel px-4 py-2.5"
		>
			{manager.data ? (
				<Known manager={manager.data} />
			) : (
				<Vacant sessionId={sessionId} team={team} />
			)}
		</section>
	);
}

/** «Manager» over the name, with the flag of an AI one. */
function Name({ children }: { children: ReactNode }) {
	const { t } = useTranslation();
	return (
		<div className="shrink-0">
			<p className="text-[12px] text-muted uppercase tracking-[0.08em]">
				{t("career.manager.title")}
			</p>
			<p className="mt-0.5 flex items-center gap-2 font-semibold text-[16px] leading-tight">
				{children}
			</p>
		</div>
	);
}

function Known({ manager }: { manager: CareerManager }) {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const open = () =>
		void (manager.kind === "user"
			? navigate({ to: "/carrera/trayectoria" })
			: navigate({
					to: "/carrera/manager/$manager",
					params: { manager: manager.id },
				}));
	return (
		<>
			<Name>
				{manager.kind === "user" ? (
					t("career.manager.you")
				) : (
					<>
						<span>{manager.nick}</span>
						<CountryFlag country={manager.nationality} />
					</>
				)}
			</Name>
			<dl className="flex shrink-0 gap-x-[clamp(20px,2.6vw,44px)] text-[14px]">
				{manager.kind === "ai" && (
					<div>
						<dt className={factLabel}>{t("career.manager.profile")}</dt>
						<dd className="mt-0.5 font-semibold">
							<Tooltip
								content={t(`career.manager.profile.${manager.profile}.about`)}
								focusable
							>
								<span>{t(`career.manager.profile.${manager.profile}`)}</span>
							</Tooltip>
						</dd>
					</div>
				)}
				<Fact
					name={t("career.manager.reputation")}
					value={new Intl.NumberFormat(i18n.language, {
						useGrouping: true,
					}).format(manager.reputation.value)}
				/>
				<Fact name={t("career.manager.since")} value={String(manager.since)} />
				{manager.board && (
					<div>
						<dt className={factLabel}>{t("career.clubTrust.board")}</dt>
						<dd className="mt-0.5">
							<ClubTrust board={manager.board} mine={manager.kind === "user"} />
						</dd>
					</div>
				)}
			</dl>
			<Button
				variant="secondary"
				className="ms-auto shrink-0 px-3 py-1.5"
				onClick={open}
			>
				{t("career.manager.open")}
			</Button>
		</>
	);
}

/** The word of a profile over the sentence that says what it does. */
export function ManagerProfile({
	profile,
}: {
	profile: Extract<CareerManager, { kind: "ai" }>["profile"];
}) {
	const { t } = useTranslation();
	return (
		<>
			<p className="font-semibold">{t(`career.manager.profile.${profile}`)}</p>
			<p className="mt-0.5 text-muted">
				{t(`career.manager.profile.${profile}.about`)}
			</p>
		</>
	);
}

function Vacant({ sessionId, team }: { sessionId: number; team: string }) {
	const { t } = useTranslation();
	const offers = useOffers(sessionId).data;
	const offered = offers?.some((offer) => offer.team === team);
	return (
		<>
			<Name>{t("career.manager.none")}</Name>
			{/* Until the offers arrive, it may be waiting for the user. */}
			{offers && (
				<p className="text-[14px] text-muted">
					{t(offered ? "career.manager.awaitsYou" : "career.manager.searching")}
				</p>
			)}
		</>
	);
}
