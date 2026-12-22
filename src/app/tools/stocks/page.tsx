'use client';

import StockManager from '@/components/stocks/StockManager';
import { useAuth } from '@/context/AuthContext';
import LoginPrompt from '@/components/shared/LoginPrompt';
import { LoadingSpinner } from '@/components/shared/Loading';

export default function StocksPage() {
  const { user, loading: authLoading } = useAuth();

  // 持股是個人財務資料，跟資產頁一樣要登入後才讀 Firestore
  if (authLoading) return <LoadingSpinner />;
  if (!user) return <LoginPrompt />;

  return <StockManager />;
}
