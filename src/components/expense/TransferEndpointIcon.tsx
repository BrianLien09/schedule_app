import { STOCK_ACCOUNT_ID, type ExpenseAccount } from '@/data/expenses';
import { BankIcon, BriefcaseIcon, TrendingUpIcon, UsersIcon, WalletIcon } from '@/components/shared/Icons';
import { externalName } from '@/utils/expenses';

interface TransferEndpointIconProps {
  id: string;
  accounts: ExpenseAccount[];
  size?: number;
}

/** 轉帳兩端的圖示：公司用公事包、其他人用人像，不看字也分得出是不是自己的帳戶 */
export default function TransferEndpointIcon({ id, accounts, size = 20 }: TransferEndpointIconProps) {
  const external = externalName(id);
  if (external !== null) {
    return /公司|打工|老闆|薪/.test(external) ? <BriefcaseIcon size={size} /> : <UsersIcon size={size} />;
  }
  if (id === STOCK_ACCOUNT_ID) return <TrendingUpIcon size={size} />;
  if (accounts.find((account) => account.id === id)?.type === 'bank') return <BankIcon size={size} />;
  return <WalletIcon size={size} />;
}
