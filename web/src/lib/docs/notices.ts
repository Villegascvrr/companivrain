// The five kinds of notice, written as GitHub writes them: > [!NOTE]
export const NOTICES = { NOTE: "Note", TIP: "Tip", IMPORTANT: "Important", WARNING: "Warning", CAUTION: "Caution" } as const;
export type NoticeKind = keyof typeof NOTICES;
