/**
 * A clock sweep over an icon (#1496): a dark shade covering the share of the
 * wait still to go, from twelve o'clock back round to twelve, so it empties
 * like a clock hand. A still picture of the state: the playback redraws it.
 * Nothing draws while `fraction` is undefined.
 */
export function CooldownSweep({ fraction }: { fraction: number | undefined }) {
	if (fraction === undefined) return null;
	const shade = `conic-gradient(transparent ${(1 - fraction) * 360}deg, black 0)`;
	return (
		<span
			aria-hidden="true"
			data-cooldown-fraction={fraction}
			className="pointer-events-none absolute inset-0 rounded-[inherit] bg-black/65"
			style={{ maskImage: shade, WebkitMaskImage: shade }}
		/>
	);
}
