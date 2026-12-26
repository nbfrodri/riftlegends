import { useTranslation } from "react-i18next";
import { dayDate } from "../../../competition/names";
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
	const { t, i18n } = useTranslation();
	const { kind, until, upsets, refusal } = request;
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
							{t(`career.requests.${kind}`, { player: handle })}
						</b>
						<span className="text-[15px] text-warn">
							{t("career.alerts.until", {
								date: dayDate(own.season, until, i18n.language),
							})}
						</span>
						<p className="text-[15px] text-muted leading-snug">
							{t(`contract.request.${kind}How`)}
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
