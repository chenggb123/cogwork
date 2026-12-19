export type ParsedCoworkPlanCommand =
  | { matched: false }
  | { matched: true; active: boolean; message: string };

export function parseCoworkPlanCommand(value: string): ParsedCoworkPlanCommand {
  const match = /^\/plan(?:\s+([\s\S]*))?$/iu.exec(value.trim());
  if (!match) return { matched: false };
  const message = (match[1] ?? '').trim();
  if (message.toLowerCase() === 'off') {
    return { matched: true, active: false, message: '' };
  }
  return { matched: true, active: true, message };
}
