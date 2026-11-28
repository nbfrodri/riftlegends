/**
 * Builds a fixture on first use and keeps it for the rest of the file. Fixtures that play games go through it
 * instead of being built when the file or its `describe` loads: Stryker can only tie the code a test runs to
 * that test when it runs inside the test (#650).
 */
export const lazy = <T>(build: () => T): (() => T) => {
	let built: { readonly value: T } | undefined;
	return () => {
		built ??= { value: build() };
		return built.value;
	};
};
