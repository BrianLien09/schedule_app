import { startTransition, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { hasGameGuideWriteAccess } from '@/config/permissions';
import { mergeGames, type Game } from '@/data/games';
import type { GameCode } from '@/data/gameCodes';
import type { GameGuide } from '@/data/gameGuides';
import { subscribeToGameCodes, subscribeToGameGuides, subscribeToGames } from '@/services/gameGuideRepository';

interface Snapshot {
  guides: GameGuide[] | null;
  games: Game[];
  codes: GameCode[];
}

const EMPTY: Snapshot = { guides: null, games: [], codes: [] };

/**
 * 訂閱攻略頁需要的三個共用集合
 *
 * 只有攻略沒讀到才算整頁失敗：遊戲有內建清單、兌換碼還有巴哈來源，
 * 其中一個讀不到不該讓其他內容也看不見。
 */
export function useGameGuides() {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [failed, setFailed] = useState<string[]>([]);
  const userId = user?.uid;

  useEffect(() => {
    if (!userId) return;
    const markFailed = (label: string) => (): void => {
      setFailed((current) => (current.includes(label) ? current : [...current, label]));
    };

    const unsubscribers: (() => void)[] = [];
    try {
      unsubscribers.push(
        subscribeToGameGuides((guides) => setSnapshot((current) => ({ ...current, guides })), markFailed('攻略')),
        subscribeToGames((games) => setSnapshot((current) => ({ ...current, games })), markFailed('遊戲清單')),
        subscribeToGameCodes((codes) => setSnapshot((current) => ({ ...current, codes })), markFailed('手動兌換碼')),
      );
    } catch {
      startTransition(markFailed('攻略'));
    }

    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      // 換帳號時清掉上一個人的畫面
      setSnapshot(EMPTY);
      setFailed([]);
    };
  }, [userId]);

  const games = useMemo(() => mergeGames(snapshot.games), [snapshot.games]);

  return {
    games,
    guides: snapshot.guides ?? [],
    codes: snapshot.codes,
    loading: snapshot.guides === null && !failed.includes('攻略'),
    loadError: failed.length > 0 ? `${failed.join('、')}讀取失敗` : null,
    canEdit: hasGameGuideWriteAccess(user?.email),
  };
}
