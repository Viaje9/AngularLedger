

export interface EditExpenseInitData {
  docId: string;
  bankId: string | null;
  date: Date;
  price: string;
  tagId: string;
  description: string;
}
