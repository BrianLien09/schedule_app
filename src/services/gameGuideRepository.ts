import { orderBy } from 'firebase/firestore';
import type { Game, GameInput } from '@/data/games';
import type { GameCode, GameCodeInput } from '@/data/gameCodes';
import type { GameGuide, GuideInput } from '@/data/gameGuides';
import type { ImportPlan } from '@/utils/guideImport';
import {
  addSharedDocument,
  deleteSharedDocument,
  subscribeToSharedCollection,
  updateSharedDocument,
  writeSharedDocuments,
} from '@/services/firestoreService';
import { SHARED_COLLECTIONS } from '@/services/firestoreCollections';

const { gameGuides, games, gameCodes } = SHARED_COLLECTIONS;

type Listener<T> = (items: T[]) => void;
type ErrorListener = (error: Error) => void;

// ========== 攻略 ==========

export function subscribeToGameGuides(callback: Listener<GameGuide>, onError: ErrorListener) {
  return subscribeToSharedCollection<GameGuide>(gameGuides, callback, onError, orderBy('order', 'desc'));
}

export function addGameGuide(guide: GuideInput): Promise<string> {
  return addSharedDocument(gameGuides, guide);
}

export function updateGameGuide(id: string, updates: Partial<GuideInput>): Promise<void> {
  return updateSharedDocument(gameGuides, id, updates);
}

export function deleteGameGuide(id: string): Promise<void> {
  return deleteSharedDocument(gameGuides, id);
}

export function importGameGuides({ toCreate, toEnrich }: ImportPlan): Promise<void> {
  return writeSharedDocuments(gameGuides, [
    ...toCreate.map((data) => ({ data })),
    ...toEnrich.map(({ id, updates }) => ({ id, data: updates })),
  ]);
}

// ========== 遊戲 ==========

export function subscribeToGames(callback: Listener<Game>, onError: ErrorListener) {
  return subscribeToSharedCollection<Game>(games, callback, onError);
}

export function addGame(game: GameInput): Promise<string> {
  return addSharedDocument(games, game);
}

// ========== 兌換碼 ==========

export function subscribeToGameCodes(callback: Listener<GameCode>, onError: ErrorListener) {
  return subscribeToSharedCollection<GameCode>(gameCodes, callback, onError);
}

export function addGameCodes(codes: GameCodeInput[]): Promise<void> {
  return writeSharedDocuments(gameCodes, codes.map((data) => ({ data })));
}

export function updateGameCode(id: string, updates: Partial<GameCodeInput>): Promise<void> {
  return updateSharedDocument(gameCodes, id, updates);
}

export function deleteGameCode(id: string): Promise<void> {
  return deleteSharedDocument(gameCodes, id);
}
