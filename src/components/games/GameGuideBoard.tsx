'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useConfirm } from '@/context/ConfirmContext';
import { useToast } from '@/context/ToastContext';
import type { Game, GameInput } from '@/data/games';
import type { GameCode, GameCodeInput, RemoteCodeList } from '@/data/gameCodes';
import type { GameGuide, GuideInput } from '@/data/gameGuides';
import { getGameProfile } from '@/data/gameProfiles';
import type { VersionEventList } from '@/data/versionEvents';
import { useRemoteList } from '@/hooks/useRemoteList';
import Button from '@/components/shared/Button';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { PlusIcon, RefreshIcon } from '@/components/shared/Icons';
import { SPRING_SOFT, riseIn, staggerContainer, tabContent } from '@/lib/motion';
import { mergeCodes, taipeiDateKey, type CodeView } from '@/utils/gameCodes';
import { buildTaptapGuides, planImport, type ImportPlan, type TaptapPayload } from '@/utils/guideImport';
import type { PasteResult } from '@/utils/smartPaste';
import CaptureDialog, { type CaptureResult } from './CaptureDialog';
import CodeForm from './CodeForm';
import CodeTickets from './CodeTickets';
import GameForm from './GameForm';
import GuideDetail from './GuideDetail';
import GuideForm from './GuideForm';
import GuideWall from './GuideWall';
import { ImportConfirm, TaptapGuideDialog } from './ImportDialogs';
import SmartPasteBar from './SmartPasteBar';
import VersionTimeline from './VersionTimeline';
// 標題字體：自架並切成許多小檔，瀏覽器只下載畫面上用到的字
import '@fontsource/noto-serif-tc/900.css';
import dialogStyles from './Dialogs.module.css';
import styles from './GameGuideBoard.module.css';

/** 資料寫入全部由外面傳入，這個元件只管畫面與流程 */
export interface GameGuideActions {
  addGame: (game: GameInput) => Promise<string>;
  addCodes: (codes: GameCodeInput[]) => Promise<void>;
  updateCode: (id: string, updates: Partial<GameCodeInput>) => Promise<void>;
  deleteCode: (id: string) => Promise<void>;
  addGuide: (guide: GuideInput) => Promise<string>;
  updateGuide: (id: string, updates: Partial<GuideInput>) => Promise<void>;
  deleteGuide: (id: string) => Promise<void>;
  importGuides: (plan: ImportPlan) => Promise<void>;
}

type Dialog =
  | { type: 'capture'; result: CaptureResult; raw: string }
  | { type: 'code'; view: CodeView }
  | { type: 'guide'; guideId: string }
  | { type: 'guide-edit'; guideId: string }
  | { type: 'import'; plan: ImportPlan }
  | { type: 'taptap-help' }
  | { type: 'game' };

interface GameGuideBoardProps {
  games: Game[];
  guides: GameGuide[];
  codes: GameCode[];
  canEdit: boolean;
  actions: GameGuideActions;
}

export default function GameGuideBoard({ games, guides, codes, canEdit, actions }: GameGuideBoardProps) {
  const { toast } = useToast();
  const { confirm } = useConfirm();

  // ========== 狀態 ==========

  const [selectedId, setSelectedId] = useState(games[0].id);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [preparing, setPreparing] = useState(false);

  const game = games.find((item) => item.id === selectedId) ?? games[0];
  const profile = getGameProfile(game.id);
  const remote = useRemoteList<RemoteCodeList>(game.codeSource);
  const events = useRemoteList<VersionEventList>(game.eventSource);
  // 進頁面時的時間就夠用，倒數以天為單位不必每秒更新
  const [now] = useState(() => Date.now());
  const today = taipeiDateKey(new Date(now));

  const gameGuides = guides.filter((guide) => guide.gameId === game.id);
  const codeViews = mergeCodes(codes.filter((code) => code.gameId === game.id), remote.state?.list?.codes ?? [], today);
  const canImportSeed = canEdit && profile.seed !== null && !gameGuides.some((guide) => guide.sourceId);

  const openGuide = dialog?.type === 'guide' || dialog?.type === 'guide-edit'
    ? guides.find((guide) => guide.id === dialog.guideId)
    : undefined;

  const close = (): void => setDialog(null);

  // 手機上遊戲列會超出畫面，選到的那個（尤其是剛新增的）要自己捲進來
  const activeGameRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeGameRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [game.id]);

  // ========== 匯入 ==========

  const prepareImport = async (load: () => Promise<GuideInput[]>): Promise<void> => {
    setPreparing(true);
    try {
      setDialog({ type: 'import', plan: planImport(await load(), gameGuides) });
    } catch {
      toast.error('攻略清單載入失敗，請稍後再試');
    } finally {
      setPreparing(false);
    }
  };

  const importPayload = (payload: TaptapPayload): Promise<void> => prepareImport(async () => {
    // 簡繁字典很大，真的要匯入時才下載
    const { Converter } = await import('opencc-js/cn2t');
    return buildTaptapGuides(payload, game.id, Converter({ from: 'cn', to: 'tw' }), Date.now());
  });

  const importSeed = (): Promise<void> => prepareImport(async () => {
    const seed = await profile.seed?.load() ?? [];
    const now = Date.now();
    return seed.map((guide) => ({ ...guide, order: now + guide.order }));
  });

  const handleDetect = (result: PasteResult, raw: string): void => {
    if (result.kind === 'empty') return;
    if (result.kind === 'taptap') void importPayload(result.payload);
    else if (result.kind === 'taptap-collection') setDialog({ type: 'taptap-help' });
    else setDialog({ type: 'capture', result, raw });
  };

  // ========== 儲存與刪除 ==========

  /** 表單自己處理失敗訊息，這裡只管成功後的收尾 */
  const finish = (message: string): void => {
    close();
    toast.success(message);
  };

  const saveNewCodes = async (items: GameCodeInput[]): Promise<void> => {
    const existing = new Map(codes.filter((code) => code.gameId === game.id).map((code) => [code.code.toUpperCase(), code]));
    // 已經手動加過的碼改成更新，才不會同一組出現兩份
    const fresh = items.filter((item) => !existing.has(item.code.toUpperCase()));
    const repeated = items.flatMap((item) => {
      const current = existing.get(item.code.toUpperCase());
      return current ? [{ id: current.id, item }] : [];
    });
    if (fresh.length > 0) await actions.addCodes(fresh);
    await Promise.all(repeated.map(({ id, item }) => actions.updateCode(id, item)));
    finish(`已儲存 ${items.length} 組兌換碼`);
  };

  const saveCode = async (view: CodeView, input: GameCodeInput): Promise<void> => {
    // 自動抓來的碼沒有自己的文件，改動時建立一筆同名資料蓋過去
    if (view.manual) await actions.updateCode(view.manual.id, input);
    else await actions.addCodes([input]);
    finish('已更新兌換碼');
  };

  /** 票券上的快速標註；invalid 傳 false 代表恢復可用 */
  const markCode = async (view: CodeView, invalid: boolean): Promise<void> => {
    const { manual } = view;
    try {
      if (invalid && manual) {
        await actions.updateCode(manual.id, { invalid: true });
      } else if (invalid) {
        // 期限和備註留空，來源之後更新時才會跟著變
        await actions.addCodes([{ gameId: game.id, code: view.code, expiresOn: '', note: '', invalid: true }]);
      } else if (manual && view.fromRemote && !manual.expiresOn && !manual.note) {
        // 這筆只用來記標註，恢復後就沒有用處了
        await actions.deleteCode(manual.id);
      } else if (manual) {
        await actions.updateCode(manual.id, { invalid: false });
      }
      toast.success(invalid ? `已把 ${view.code} 移到下方的「已失效」` : `已恢復 ${view.code}`);
    } catch {
      toast.error('標註失敗，請確認網路後再試一次');
    }
  };

  const removeCode = async (view: CodeView): Promise<void> => {
    if (!view.manual) return;
    const confirmed = await confirm({
      title: view.fromRemote ? '還原成自動來源的資料' : '刪除兌換碼',
      message: view.fromRemote
        ? `會刪掉你對「${view.code}」填的期限、備註與失效標註。`
        : `確定要刪除「${view.code}」嗎？刪除後無法復原。`,
      confirmText: view.fromRemote ? '還原' : '刪除',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await actions.deleteCode(view.manual.id);
      finish(view.fromRemote ? '已還原' : '已刪除兌換碼');
    } catch {
      toast.error('刪除失敗，請稍後再試');
    }
  };

  const removeGuide = async (guide: GameGuide): Promise<void> => {
    const confirmed = await confirm({
      title: '刪除攻略',
      message: `確定要刪除「${guide.title}」嗎？刪除後無法復原。`,
      confirmText: '刪除',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await actions.deleteGuide(guide.id);
      finish('已刪除攻略');
    } catch {
      toast.error('刪除失敗，請稍後再試');
    }
  };

  // ========== 畫面 ==========

  return (
    <m.div className={styles.board} variants={staggerContainer} initial="hidden" animate="show">
      <m.header className={styles.header} variants={riseIn}>
        <h1 className={`hide-on-mobile ${styles.title}`}>遊戲攻略</h1>
        <div className={styles.games} role="group" aria-label="選擇遊戲">
          {games.map((item) => {
            const active = item.id === game.id;
            return (
              <button
                key={item.id}
                ref={active ? activeGameRef : undefined}
                type="button"
                aria-pressed={active}
                className={`${styles.game} ${active ? styles.gameActive : ''}`}
                onClick={() => setSelectedId(item.id)}
              >
                {active && <m.span layoutId="game-pill" className={styles.gamePill} transition={SPRING_SOFT} />}
                <span className={styles.seal} style={{ backgroundColor: item.accent }} aria-hidden="true">{[...item.name][0]}</span>
                <span className={styles.gameName}>{item.name}</span>
              </button>
            );
          })}
          {canEdit && (
            <button type="button" className={styles.addGame} aria-label="新增遊戲" title="新增遊戲" onClick={() => setDialog({ type: 'game' })}>
              <PlusIcon size={20} />
            </button>
          )}
        </div>
      </m.header>

      {canEdit && (
        <m.div variants={riseIn}>
          <SmartPasteBar today={today} paused={dialog !== null} onDetect={handleDetect} />
        </m.div>
      )}

      <m.div variants={riseIn}>
        <AnimatePresence mode="wait" initial={false}>
          <m.div key={game.id} className={styles.sections} variants={tabContent} initial="hidden" animate="show" exit="exit">
            {events.state && <VersionTimeline remote={events.state} profile={profile} guides={gameGuides} now={now} onRetry={events.retry} />}

            <CodeTickets
              gameId={game.id}
              profile={profile}
              codes={codeViews}
              remote={remote.state}
              canEdit={canEdit}
              onRetry={remote.retry}
              onAdd={() => setDialog({ type: 'capture', result: { kind: 'codes', codes: [] }, raw: '' })}
              onEdit={(view) => setDialog({ type: 'code', view })}
              onMark={markCode}
            />

            {canImportSeed && profile.seed && (
              <div className={styles.seed}>
                <div>
                  <strong>{profile.seed.title}</strong>
                  <p>{profile.seed.description}</p>
                </div>
                <Button loading={preparing} onClick={() => void importSeed()}>匯入攻略</Button>
              </div>
            )}

            <GuideWall guides={gameGuides} onOpen={(guide) => setDialog({ type: 'guide', guideId: guide.id })} />

            {canEdit && profile.collections.length > 0 && !canImportSeed && (
              <Button variant="ghost" className={styles.update} loading={preparing} onClick={() => setDialog({ type: 'taptap-help' })}>
                <RefreshIcon size={18} /> 從 TapTap 更新攻略
              </Button>
            )}
          </m.div>
        </AnimatePresence>
      </m.div>

      {/* ========== 彈窗 ========== */}
      {dialog?.type === 'capture' && (
        <CaptureDialog
          gameId={game.id}
          gameName={game.name}
          result={dialog.result}
          raw={dialog.raw}
          profile={profile}
          onSaveCodes={saveNewCodes}
          onSaveGuide={async (guide) => {
            await actions.addGuide(guide);
            finish('已新增攻略');
          }}
          onClose={close}
        />
      )}

      {dialog?.type === 'code' && (
        <Modal isOpen onClose={close} title="編輯兌換碼" maxWidth="560px">
          <ModalContent
            render={(requestClose) => (
              <div className={dialogStyles.scroll}>
                <CodeForm
                  editing
                  gameId={game.id}
                  initialCodes={[{ code: dialog.view.code, expiresOn: dialog.view.expiresOn }]}
                  initialNote={dialog.view.note}
                  initialInvalid={dialog.view.invalid}
                  onSave={([input]) => saveCode(dialog.view, input)}
                  onCancel={requestClose}
                  onDelete={dialog.view.manual ? () => void removeCode(dialog.view) : undefined}
                />
              </div>
            )}
          />
        </Modal>
      )}

      {dialog?.type === 'guide' && openGuide && (
        <GuideDetail
          guide={openGuide}
          guides={gameGuides}
          canEdit={canEdit}
          onClose={close}
          onEdit={() => setDialog({ type: 'guide-edit', guideId: openGuide.id })}
          onDelete={() => void removeGuide(openGuide)}
        />
      )}

      {dialog?.type === 'guide-edit' && openGuide && (
        <Modal isOpen onClose={close} title="編輯攻略" maxWidth="640px" animateIn={false}>
          <ModalContent
            render={(requestClose) => (
              <div className={dialogStyles.scroll}>
                <GuideForm
                  mode="edit"
                  initial={openGuide}
                  profile={profile}
                  onSave={async (guide) => {
                    // 表單以整份攻略當初始值，文件 ID 不用再存進欄位裡
                    const updates: Partial<GameGuide> = { ...guide };
                    delete updates.id;
                    await actions.updateGuide(openGuide.id, updates);
                    finish('已更新攻略');
                  }}
                  onCancel={requestClose}
                />
              </div>
            )}
          />
        </Modal>
      )}

      {dialog?.type === 'import' && (
        <ImportConfirm
          gameName={game.name}
          plan={dialog.plan}
          onConfirm={async () => {
            await actions.importGuides(dialog.plan);
            finish(`已匯入 ${dialog.plan.toCreate.length + dialog.plan.toEnrich.length} 篇攻略`);
          }}
          onClose={close}
        />
      )}

      {dialog?.type === 'taptap-help' && <TaptapGuideDialog profile={profile} onClose={close} />}

      {dialog?.type === 'game' && (
        <GameForm
          existingNames={games.map((item) => item.name)}
          onSave={async (input) => {
            const id = await actions.addGame(input);
            setSelectedId(id);
            finish(`已新增${input.name}`);
          }}
          onClose={close}
        />
      )}
    </m.div>
  );
}
