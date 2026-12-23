'use client';

import { useAuth } from '@/context/AuthContext';
import { useGameGuides } from '@/hooks/useGameGuides';
import GameGuideBoard, { type GameGuideActions } from '@/components/games/GameGuideBoard';
import DataReadError from '@/components/shared/DataReadError';
import LoginPrompt from '@/components/shared/LoginPrompt';
import { LoadingSpinner } from '@/components/shared/Loading';
import {
  addGame,
  addGameCodes,
  addGameGuide,
  deleteGameCode,
  deleteGameGuide,
  importGameGuides,
  updateGameCode,
  updateGameGuide,
} from '@/services/gameGuideRepository';

const ACTIONS: GameGuideActions = {
  addGame,
  addCodes: addGameCodes,
  updateCode: updateGameCode,
  deleteCode: deleteGameCode,
  addGuide: addGameGuide,
  updateGuide: updateGameGuide,
  deleteGuide: deleteGameGuide,
  importGuides: importGameGuides,
};

export default function GamesPage() {
  const { user, loading: authLoading } = useAuth();
  const { games, guides, codes, loading, loadError, canEdit } = useGameGuides();

  // 攻略是家庭共用資料，登入後才讀得到
  if (authLoading) return <LoadingSpinner key="auth" />;
  if (!user) return <LoginPrompt key="login" />;
  if (loading) return <LoadingSpinner key="loading" text="載入攻略中..." />;

  return (
    <div key="content">
      <DataReadError message={loadError} />
      <GameGuideBoard games={games} guides={guides} codes={codes} canEdit={canEdit} actions={ACTIONS} />
    </div>
  );
}
