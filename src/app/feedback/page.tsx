'use client';

import { useAuth } from '@/context/AuthContext';
import FeedbackBoard from '@/components/feedback/FeedbackBoard';
import LoginPrompt from '@/components/shared/LoginPrompt';
import { LoadingSpinner } from '@/components/shared/Loading';

export default function FeedbackPage() {
  const { user, loading } = useAuth();

  // 回報要知道是誰送的，登入後才能填
  if (loading) return <LoadingSpinner key="auth" />;
  if (!user) return <LoginPrompt key="login" />;

  return <FeedbackBoard key="content" user={user} />;
}
