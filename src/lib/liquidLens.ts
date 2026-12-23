/**
 * 液態玻璃鏡片的動作計算
 *
 * 換頁時主執行緒要忙著渲染新頁面，動畫如果每一格都靠 JS 更新就會跟著凍住。
 * 所以這裡在點下去的當下就把整段動作一次算完，輸出成只含 transform／opacity 的影格，
 * 交給瀏覽器的合成器自己播，之後頁面再忙也不會卡。
 */

interface SpringConfig {
  stiffness: number;
  damping: number;
  mass: number;
}

/** 某個瞬間的鏡片：左右邊緣的位置與速度；glass 為 0 是實心底板、1 是透明玻璃 */
export interface LensState {
  left: number;
  right: number;
  leftVelocity: number;
  rightVelocity: number;
  glass: number;
}

export interface LensGeometry {
  itemWidth: number;
  trackWidth: number;
}

/** 對應到 BottomNav 裡標了 data-lens 的元素 */
export type LensPart =
  | 'glow'
  | 'base-start'
  | 'base-start-faces'
  | 'base-end'
  | 'base-end-faces'
  | 'lens-start'
  | 'lens-end'
  | 'lens-faces'
  | 'solid'
  | 'rim-start'
  | 'rim-end';

export interface PartStyle {
  transform?: string;
  opacity?: string;
}

// 前緣快、後緣慢，移動時自然被拉長；後緣阻尼較低，落定時會像水滴一樣收縮再回彈
const LEAD: SpringConfig = { stiffness: 420, damping: 36, mass: 0.8 };
const TRAIL: SpringConfig = { stiffness: 160, damping: 16.5, mass: 0.8 };

export const FRAME_MS = 1000 / 60;
export const LENS_DURATION = 900;
export const GLOW_WIDTH = 180;

const TRACK_HEIGHT = 56;
// 拉長時壓扁、收縮時鼓起；上限避免跨三格時扁成一條線，下限避免超出玻璃列的內邊距
const MAX_SQUASH = 6;
const MAX_BULGE = -3;
const MAGNIFY = 0.12;

const mix = (from: number, to: number, progress: number): number => from + (to - from) * progress;

const smooth = (progress: number): number => {
  const t = Math.min(1, Math.max(0, progress));
  return t * t * (3 - 2 * t);
};

/** 靜止在某一格的鏡片 */
export function restingLens(index: number, itemWidth: number): LensState {
  return {
    left: index * itemWidth,
    right: (index + 1) * itemWidth,
    leftVelocity: 0,
    rightVelocity: 0,
    glass: 0,
  };
}

/** 往前推 1 毫秒；步長夠小，直接累加就很準 */
function stepSpring(position: number, velocity: number, target: number, config: SpringConfig): [number, number] {
  const dt = 0.001;
  const force = -config.stiffness * (position - target) - config.damping * velocity;
  const nextVelocity = velocity + (force / config.mass) * dt;
  return [position + nextVelocity * dt, nextVelocity];
}

/** 化成玻璃 → 維持 → 變回實心；從目前的透明度接著走，連續快點才不會閃 */
function glassAt(time: number, from: number): number {
  if (time < 84) return mix(from, 1, smooth(time / 84));
  if (time < 350) return 1;
  return 1 - smooth((time - 350) / 245);
}

/** 從目前的樣子（含速度）滑到目標格，算出每 1/60 秒的狀態 */
export function simulateLens(from: LensState, targetIndex: number, itemWidth: number): LensState[] {
  const target = restingLens(targetIndex, itemWidth);
  const isMovingRight = target.left > from.left;
  const leftSpring = isMovingRight ? TRAIL : LEAD;
  const rightSpring = isMovingRight ? LEAD : TRAIL;

  const frames: LensState[] = [from];
  const frameCount = Math.round(LENS_DURATION / FRAME_MS);
  let { left, right, leftVelocity, rightVelocity } = from;
  let elapsed = 0;

  for (let frame = 1; frame < frameCount; frame += 1) {
    for (; elapsed < Math.round(frame * FRAME_MS); elapsed += 1) {
      [left, leftVelocity] = stepSpring(left, leftVelocity, target.left, leftSpring);
      [right, rightVelocity] = stepSpring(right, rightVelocity, target.right, rightSpring);
    }
    frames.push({ left, right, leftVelocity, rightVelocity, glass: glassAt(elapsed, from.glass) });
  }

  // 最後一格直接落在目標上，播完放掉時才不會跳
  frames.push(target);
  return frames;
}

/**
 * 把鏡片狀態換算成每個圖層的樣式
 *
 * 不用 clip-path 是因為它每一格都要重畫。改成兩層 overflow: hidden 互相夾住：
 * 外層負責左緣、內層負責右緣，裡面的圖示再反向移回原位，看起來就是只有鏡片範圍露出來。
 */
export function lensStyles(lens: LensState, { itemWidth, trackWidth }: LensGeometry): Record<LensPart, PartStyle> {
  const { left, glass } = lens;
  const right = Math.max(left, lens.right);
  const center = (left + right) / 2;

  // 越寬就越扁，像同一滴水在變形
  const stretch = (right - left) / itemWidth - 1;
  const inset = Math.max(MAX_BULGE, Math.min(MAX_SQUASH, stretch * 14));
  const scaleY = 1 - (inset * 2) / TRACK_HEIGHT;

  // 圖示以鏡片中心微微放大，模擬玻璃折射；垂直方向先除掉外層的壓扁，字才不會變形
  const magnify = 1 + glass * MAGNIFY;
  const facesX = trackWidth - right + center * (1 - magnify);

  const x = (value: number): string => `translate3d(${value.toFixed(2)}px, 0, 0)`;
  const glassOpacity = glass.toFixed(3);

  return {
    glow: { transform: x(center - GLOW_WIDTH / 2), opacity: glassOpacity },
    'base-start': { transform: x(left - trackWidth) },
    'base-start-faces': { transform: x(trackWidth - left) },
    'base-end': { transform: x(right) },
    'base-end-faces': { transform: x(-right) },
    'lens-start': { transform: `${x(left)} scale(1, ${scaleY.toFixed(4)})` },
    'lens-end': { transform: x(right - trackWidth - left) },
    'lens-faces': { transform: `${x(facesX)} scale(${magnify.toFixed(4)}, ${(magnify / scaleY).toFixed(4)})` },
    solid: { opacity: (1 - glass).toFixed(3) },
    'rim-start': { opacity: glassOpacity },
    'rim-end': { opacity: glassOpacity },
  };
}
