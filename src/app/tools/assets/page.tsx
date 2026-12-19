'use client';

import AssetManager from '@/components/assets/AssetManager';
import { useAuth } from '@/context/AuthContext';
import LoginPrompt from '@/components/shared/LoginPrompt';
import { LoadingSpinner } from '@/components/shared/Loading';

export default function AssetsPage() {
  const { user, loading: authLoading } = useAuth();

  // 資產是個人財務資料，跟記帳一樣一定要登入後才讀 Firestore
  if (authLoading) return <LoadingSpinner />;
  if (!user) return <LoginPrompt />;

  return <AssetManager />;
}
