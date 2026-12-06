'use client';

import ExpenseManager from '@/components/expense/ExpenseManager';
import { useAuth } from '@/context/AuthContext';
import LoginPrompt from '@/components/shared/LoginPrompt';
import { LoadingSpinner } from '@/components/shared/Loading';

export default function ExpensePage() {
  const { user, loading: authLoading } = useAuth();

  // 記帳是個人財務資料，一定要登入後才讀 Firestore
  if (authLoading) return <LoadingSpinner />;
  if (!user) return <LoginPrompt />;

  return <ExpenseManager />;
}
