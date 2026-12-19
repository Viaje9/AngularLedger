import { TagInfo } from './tag.model';

export interface LedgerItem {
  id: string;
  date: Date;
  bankId?: string | null;
  source?: string;
  price: string;
  tagId: string;
  description: string;
  bankName?: string | null;
  tagInfo: TagInfo;
}

export interface AddLedgerItem {
  date: Date;
  bankId?: string | null;
  source?: string;
  price: string;
  tagId: string;
  description: string;
}
