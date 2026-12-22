/** The text with its first letter in upper case, to start a sentence. */
export const capitalize = (text: string, language: string) =>
	text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
