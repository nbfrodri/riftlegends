// The Web Animations spec marks a cancelled animation's rejected `finished`
// promise as handled; happy-dom does not. Then a Motion animation that stops
// while the test environment closes (its stop runs in the next frame) fails
// the run with an unhandled "AbortError: The animation was canceled" (#1323).
// This gives happy-dom the browser's behaviour.
const { prototype } = globalThis.Animation;
const cancel = prototype.cancel;
prototype.cancel = function (this: Animation) {
	this.finished.catch(() => {});
	cancel.call(this);
};
