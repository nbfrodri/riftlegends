import { PLAYER_REQUEST_RULES } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { useUntil } from "../../../market/window-text";
import { actionStates, whyNotSold } from "./action-state";
import { Act, Acts } from "./acts";
import { Signed } from "./contract-terms";
import { HubSays, Scene } from "./scene";
import type { TalkProps } from "./talk-props";
import type { Asked } from "./talks";

// What a player asks his club for (plan 17, U3; #1620): how he sees it, what
// meets it and what a no means.

export function PlayerRequest({
	talk: { player, request },
	file,
	own,
	titleId,
	words: { handle },
	stateWords,
	off,
	offer,
	answer,
}: TalkProps<Asked>) {
	const { t } = useTranslation();
	const untilText = useUntil(own.season);
	const { kind, until, upsets, refusal } = request;
	const balanced = PLAYER_REQUEST_RULES.balanced;
	const { person } = file;
	const { contract } = person.market;
	// Only players ask for anything: the staff has no personality.
	const rules =
		person.kind === "player"
			? PLAYER_REQUEST_RULES[person.market.personality]
			: balanced;
	function explanation() {
		if (kind === "leave" && request.missedSeason)
			return t("contract.request.ambitious");
		if (kind === "minutes" && rules.benchDivisor !== balanced.benchDivisor)
			return t("contract.request.competitor");
		if (
			kind === "renew" &&
			rules.earlyWagePercent &&
			contract?.untilSeason === own.season + 1
		)
			return t("contract.request.mercenary");
		return t(`contract.request.${kind}How`);
	}
	// Nothing at all can be answered: it is not about him.
	const halted = refusal && whyNotSold(refusal, stateWords);
	const renewal =
		own.club &&
		actionStates(own, own.club.outlook.actions, stateWords).find(
			({ key }) => key === "renew",
		);
	const reply = (yes: boolean) =>
		answer(
			{
				kind: "market.answerRequest",
				payload: { player, answer: yes ? "accept" : "reject" },
			},
			() =>
				t(yes ? "contract.told.listed" : "contract.told.denied", { handle }),
		);
	return (
		<>
			<Scene
				file={file}
				reasons={file.club?.outlook.reasons ?? []}
				titleId={titleId}
				hub={
					<HubSays
						says={t("contract.answer.asksFor")}
						figure={t(`contract.request.${kind}`)}
					/>
				}
			>
				<div className="grid gap-5">
					<div className="grid gap-2">
						<b className="text-[19px] leading-tight">
							{t(`career.mail.requests.${kind}`, { player: handle, count: 1 })}
						</b>
						<span className="text-[15px] text-warn">{untilText(until)}</span>
						<p className="text-[15px] text-muted leading-snug">
							{explanation()}
						</p>
					</div>
					<hr className="border-line" />
					<Signed file={own} whole />
				</div>
			</Scene>
			<Acts>
				<Act
					off={off || !!halted}
					warn={upsets && !halted}
					note={
						halted ??
						t(upsets ? "contract.request.upsets" : "contract.request.remembers")
					}
					onClick={() => reply(false)}
				>
					{t("contract.request.deny")}
				</Act>
				{kind === "renew" && (
					<Act
						main
						off={off || !!halted || !renewal || renewal.off}
						note={halted ?? (renewal?.off && renewal.text)}
						onClick={() => offer("offer")}
					>
						{t("contract.act.renew")}
					</Act>
				)}
				{kind === "leave" && (
					<Act
						main
						off={off || !!halted}
						note={halted ?? t("contract.request.sellNote")}
						onClick={() => reply(true)}
					>
						{t("contract.request.sell")}
					</Act>
				)}
			</Acts>
		</>
	);
}
