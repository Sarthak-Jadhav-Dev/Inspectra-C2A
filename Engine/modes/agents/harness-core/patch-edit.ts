import { formatPatch } from "../diff-view";

export interface PatchEditResult {
  updated: string;
  replacements: number;
  diff: string;
}

/**
 * Targeted string-replacement edit with uniqueness check to prevent
 * full-file overwrites and accidental broad replacements.
 */
export function applyTargetedEdit(
  filePath: string,
  original: string,
  oldText: string,
  newText: string,
  replaceAll: boolean = false,
): PatchEditResult {
  if (!oldText) {
    throw new Error("oldText must be a non-empty string.");
  }

  const occurrences = original.split(oldText).length - 1;
  if (occurrences === 0) {
    throw new Error(
      `Target snippet not found in ${filePath}. Read the latest lines before editing.`,
    );
  }
  if (occurrences > 1 && !replaceAll) {
    throw new Error(
      `Target snippet matched ${occurrences} times in ${filePath}. Provide more surrounding context or set replaceAll: true.`,
    );
  }

  const updated = replaceAll
    ? original.split(oldText).join(newText)
    : original.replace(oldText, newText);

  return {
    updated,
    replacements: replaceAll ? occurrences : 1,
    diff: formatPatch(filePath, original, updated),
  };
}
