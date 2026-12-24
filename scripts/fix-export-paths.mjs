/**
 * 修正 Windows 靜態匯出的預先載入檔名
 *
 * Next.js 換頁前會抓 __next.schedule.__PAGE__.txt 這類檔案，但在 Windows 建置時，
 * 檔名裡的「.」會變成資料夾分隔，上線後就會 404。這裡把它們搬回正確的檔名。
 * Linux（GitHub Actions）產生的檔名本來就對，跑了也不會有任何變動。
 */
import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIRECTORY = fileURLToPath(new URL('../out', import.meta.url));
let movedCount = 0;

/** 把資料夾裡的檔案全部搬到 targetDirectory，路徑用「.」接成檔名 */
function flatten(directory, targetDirectory, prefix) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const source = path.join(directory, entry.name);
    const name = `${prefix}.${entry.name}`;

    if (entry.isDirectory()) {
      flatten(source, targetDirectory, name);
    } else {
      renameSync(source, path.join(targetDirectory, name));
      movedCount += 1;
    }
  }
}

function visit(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const child = path.join(directory, entry.name);

    if (entry.name.startsWith('__next.')) {
      flatten(child, directory, entry.name);
      rmSync(child, { recursive: true });
    } else {
      visit(child);
    }
  }
}

if (existsSync(OUT_DIRECTORY)) visit(OUT_DIRECTORY);
if (movedCount > 0) console.log(`已修正 ${movedCount} 個預先載入檔的檔名`);
