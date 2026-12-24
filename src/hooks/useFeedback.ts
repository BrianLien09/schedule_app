import { startTransition, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import type { Feedback } from '@/data/feedback';
import { subscribeToFeedback } from '@/services/feedbackRepository';

interface FeedbackState {
  items: Feedback[];
  loading: boolean;
  loadError: string | null;
}

const LOADING: FeedbackState = { items: [], loading: true, loadError: null };
const FAILED: FeedbackState = { items: [], loading: false, loadError: '回報紀錄讀取失敗' };

/** 訂閱回報紀錄；開發端改了狀態，畫面會立刻更新 */
export function useFeedback(): FeedbackState {
  const { user } = useAuth();
  const [state, setState] = useState<FeedbackState>(LOADING);
  const userId = user?.uid;

  useEffect(() => {
    if (!userId) return;
    let unsubscribe: () => void = () => {};
    try {
      unsubscribe = subscribeToFeedback(
        (items) => setState({ items, loading: false, loadError: null }),
        () => setState(FAILED),
      );
    } catch {
      // 沒設定 Firebase 時會同步丟錯
      startTransition(() => setState(FAILED));
    }

    return () => {
      unsubscribe();
      setState(LOADING);
    };
  }, [userId]);

  return state;
}
