// The most findings a results payload holds.
export const maxFindings = 5000;
export const maxFileLength = 1024;
export const maxRuleIdLength = 128;

// A control character, so a text can never end a line or start a workflow command, and a dollar
// sign or a backtick, so a text never reads as shell syntax if a later step puts it in a command.
export const unsafeCharacter = /[\p{Cc}$`]/u;
