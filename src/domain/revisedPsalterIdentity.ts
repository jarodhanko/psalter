/** Revised Psalter URLs use the printed setting code, never the book-local array slot. */
export const revisedPsalterBookId = 'psalter-revised-2025';
export const isRevisedSettingCode = (raw: string) => /^(?:(?:[1-9]\d?|1[0-4]\d|150)[A-Z]?|SS(?:[1-9]|1[0-7]))$/.test(raw);
export const revisedSettingLabel = (id: string) => id.startsWith('SS') ? 'SS ' + id.slice(2) : id;
export const revisedSettingNumber = (bookId: string, id: string, number: number) =>
  bookId === revisedPsalterBookId ? id : String(number);
