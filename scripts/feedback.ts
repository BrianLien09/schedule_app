/**
 * 讀取與處理「問題回報」頁送出的內容（Firestore shared/data/feedback）
 *
 * 用 Firebase Admin SDK 連線，不受前端安全規則限制，所以只有拿得到金鑰的人能改狀態。
 *
 * 用法：
 *   npm run feedback                            列出待處理與處理中的回報
 *   npm run feedback -- all                     列出全部
 *   npm run feedback -- start <id>              標記為處理中
 *   npm run feedback -- resolve <id> "說明"     標記為已處理；說明會顯示在回報頁，可省略
 *   npm run feedback -- wontfix <id> "說明"     標記為暫不處理
 *
 * 憑證（依序尋找）：
 *   1. FIRESTORE_EMULATOR_HOST：本機測試用，連 Emulator
 *   2. .secrets/firebase-admin.json：服務帳戶金鑰，已列入 .gitignore
 *   3. GOOGLE_APPLICATION_CREDENTIALS：指向金鑰檔的環境變數
 */
import { existsSync } from 'node:fs';
import { applicationDefault, cert, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type CollectionReference } from 'firebase-admin/firestore';
import {
  ANSWER_KEYS,
  FEEDBACK_QUESTIONS,
  FREQUENCY_LABEL,
  KIND_LABEL,
  STATUS_LABEL,
  getFeedbackSummary,
  getImpactLabel,
  toFeedback,
  type Feedback,
  type FeedbackStatus,
} from '../src/data/feedback';

const KEY_FILE = '.secrets/firebase-admin.json';
const COLLECTION = 'shared/data/feedback';
const EMULATOR_PROJECT = 'demo-schedule';

const STATUS_COMMANDS: Record<string, FeedbackStatus> = {
  start: 'in_progress',
  resolve: 'resolved',
  wontfix: 'wontfix',
};

// ========== 連線 ==========

function connect(): App {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    return initializeApp({ projectId: process.env.GCLOUD_PROJECT ?? EMULATOR_PROJECT });
  }
  if (existsSync(KEY_FILE)) return initializeApp({ credential: cert(KEY_FILE) });
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) return initializeApp({ credential: applicationDefault() });
  throw new Error(
    `找不到服務帳戶金鑰。請到 Firebase 主控台 → 專案設定 → 服務帳戶 → 產生新的私密金鑰，存成 ${KEY_FILE}`,
  );
}

// ========== 列出回報 ==========

function indent(text: string): string {
  return text.split(/\r?\n/).map((line) => `    ${line}`).join('\n');
}

/** 整理成可讀的文字；沒填的題目不印 */
function format(feedback: Feedback): string {
  const { kind, frequency, createdAt } = feedback;
  const time = createdAt ? new Date(createdAt).toLocaleString('zh-TW', { hour12: false }) : '時間不明';
  const answers = ANSWER_KEYS
    .filter((key) => feedback[key])
    .map((key) => `- ${FEEDBACK_QUESTIONS[kind][key].label}\n${indent(feedback[key])}`);

  return [
    `## [${STATUS_LABEL[feedback.status]}] ${getFeedbackSummary(feedback)}`,
    `- id：${feedback.id}`,
    `- 類型：${KIND_LABEL[kind]}｜頁面：${feedback.page || '未填'}｜程度：${getImpactLabel(kind, feedback.impact)}`,
    ...(frequency ? [`- 頻率：${FREQUENCY_LABEL[frequency]}`] : []),
    `- 回報：${feedback.reporter}，${time}，版本 v${feedback.appVersion || '不明'}`,
    `- 裝置：${feedback.device || '不明'}`,
    ...answers,
    ...(feedback.resolution ? [`- 處理說明：${feedback.resolution}`] : []),
  ].join('\n');
}

async function list(collection: CollectionReference, showAll: boolean): Promise<void> {
  const snapshot = await collection.orderBy('createdAt', 'asc').get();
  const items = snapshot.docs
    .map((document) => toFeedback(document.id, document.data()))
    .filter(({ status }) => showAll || status === 'open' || status === 'in_progress');

  if (items.length === 0) {
    console.log(showAll ? '目前沒有任何回報' : '目前沒有待處理的回報');
    return;
  }
  console.log(`# 回報 ${items.length} 筆，由舊到新\n\n${items.map(format).join('\n\n')}`);
}

// ========== 更新狀態 ==========

async function updateStatus(
  collection: CollectionReference,
  id: string | undefined,
  status: FeedbackStatus,
  note: string,
): Promise<void> {
  if (!id) throw new Error('請提供回報 id');
  const document = collection.doc(id);
  if (!(await document.get()).exists) throw new Error(`找不到回報 ${id}`);

  await document.update({
    status,
    updatedAt: new Date().toISOString(),
    ...(note ? { resolution: note } : {}),
  });
  console.log(`已將 ${id} 標記為「${STATUS_LABEL[status]}」`);
}

// ========== 指令 ==========

async function main(): Promise<void> {
  const [command = 'list', id, ...note] = process.argv.slice(2);
  const status = STATUS_COMMANDS[command];
  if (!status && command !== 'list' && command !== 'all') {
    throw new Error(`不認得的指令：${command}（可用 list、all、start、resolve、wontfix）`);
  }

  const collection = getFirestore(connect()).collection(COLLECTION);
  if (status) await updateStatus(collection, id, status, note.join(' '));
  else await list(collection, command === 'all');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
