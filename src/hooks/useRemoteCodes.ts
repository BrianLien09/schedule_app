import { useCallback, useEffect, useState } from 'react';
import type { RemoteCodeList } from '@/data/gameCodes';
import { fetchRemoteCodes } from '@/services/gameCodeService';

type RemoteState =
  | { status: 'loading'; list: RemoteCodeList | null }
  | { status: 'ready'; list: RemoteCodeList }
  | { status: 'error'; list: RemoteCodeList | null };

const cacheKey = (source: string): string => `schedule-app:game-codes:${source}`;

/** 上次成功的結果，抓取失敗時還有東西可看 */
function readCache(source: string): RemoteCodeList | null {
  try {
    const raw = window.localStorage.getItem(cacheKey(source));
    return raw ? (JSON.parse(raw) as RemoteCodeList) : null;
  } catch {
    return null;
  }
}

function writeCache(source: string, list: RemoteCodeList): void {
  try {
    window.localStorage.setItem(cacheKey(source), JSON.stringify(list));
  } catch {
    // 存不進去只是少了離線備份，不影響這次顯示
  }
}

/** 讀取巴哈兌換碼；沒有來源的遊戲回 null */
export function useRemoteCodes(source: string | undefined) {
  const [results, setResults] = useState<Record<string, RemoteState>>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    const update = (next: RemoteState): void => {
      if (!cancelled) setResults((current) => ({ ...current, [source]: next }));
    };

    fetchRemoteCodes(source)
      .then((list) => {
        writeCache(source, list);
        update({ status: 'ready', list });
      })
      .catch((error: unknown) => {
        console.warn('巴哈兌換碼讀取失敗', error);
        update({ status: 'error', list: readCache(source) });
      });
    return () => { cancelled = true; };
  }, [source, attempt]);

  const retry = useCallback(() => {
    if (source) setResults((current) => ({ ...current, [source]: { status: 'loading', list: current[source]?.list ?? null } }));
    setAttempt((value) => value + 1);
  }, [source]);

  const state: RemoteState | null = source ? (results[source] ?? { status: 'loading', list: null }) : null;
  return { state, retry };
}
