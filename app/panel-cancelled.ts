export const isPanelCancelled=(payload:Record<string,unknown>|undefined)=>/\bbatal\b/i.test(String(payload?.cancellationNote??""));
