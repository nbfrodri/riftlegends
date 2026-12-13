/**
 * A clock sweep over an icon (#1496): a dark shade covering the share of the
 * wait still to go, from twelve o'clock back round to twelve, so it empties
 * like a clock hand. A still picture of the state: the playback redraws it.
 * Nothing draws while `fraction` is undefined. `shade` is the colour class: dark
 * over bright icons, light over the photo of a dead player, which is already dark.
 */
export function CooldownSweep({
	fraction,
	shade = "bg-black/65",
}: {
	fraction: number | undefined;
	shade?: string;
}) {
	if (fraction === undefined) return null;
	const mask = `conic-gradient(transparent ${(1 - fraction) * 360}deg, black 0)`;
	return (
		<span
			aria-hidden="true"
			data-cooldown-fraction={fraction}
			className={`pointer-events-none absolute inset-0 rounded-[inherit] ${shade}`}
			style={{ maskImage: mask, WebkitMaskImage: mask }}
		/>
	);
}
