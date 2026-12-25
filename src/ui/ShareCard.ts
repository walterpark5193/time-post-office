/**
 * 결과 공유 카드 이미지 (1080×1350, 4:5) — canvas 로 직접 그려 PNG Blob 으로 만든다.
 * 외부 이미지·폰트 로딩 없이 동작해야 토스 WebView 에서도 안전하다.
 *
 * i18n: 문구는 `t()`(현재 로케일, 없으면 한국어 폴백), 글꼴은 로케일 폰트 스택.
 * 긴 번역문은 drawFittedText(자동 축소 → 장평 → 말줄임)로 카드 밖으로 넘치지 않게 그린다.
 */
import { localeFontStack, t } from '../i18n';
import { drawFittedText } from '../utils/autofit';

export interface ShareCardData {
  cleared: boolean;
  characterName: string;
  stageName: string;
  modeName: string;
  level: number;
  kills: number;
  survivalSec: number;
  weapons: string[];
  letterTitle?: string;
}

const W = 1080, H = 1350;
const CREAM = '#f7f0e1', INK = '#3b2d1e', RED = '#b02f1e', BRASS = '#9a7a3a', PAPER = '#fffaf0';

/** 로케일 폰트 스택으로 만든 ctx.font 문자열 — 한국어 서브셋에 없는 글자는 다음 글꼴로 넘어간다 */
const cardFont = (weight: number, px: number): string => `${weight} ${px}px ${localeFontStack()}`;

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch; }
    else line += ch;
  }
  if (line) lines.push(line);
  return lines;
}

export function renderShareCard(d: ShareCardData): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  // 배경 — 크림 종이 + 우표 테두리(점선 천공)
  ctx.fillStyle = CREAM; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = PAPER; ctx.fillRect(48, 48, W - 96, H - 96);
  ctx.strokeStyle = BRASS; ctx.lineWidth = 3; ctx.setLineDash([2, 14]);
  ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.setLineDash([]);
  // 상단 붉은 띠 + 제목
  ctx.fillStyle = RED; ctx.fillRect(48, 48, W - 96, 150);
  ctx.fillStyle = CREAM; ctx.textAlign = 'center';
  drawFittedText(t('시간 우체국'), W / 2, 150, W - 180, 72, { ctx, fontFor: (px) => cardFont(800, px) });
  // 소인 스탬프 (우상단 원형)
  ctx.save();
  ctx.translate(W - 200, 300); ctx.rotate(-0.18);
  ctx.strokeStyle = RED; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(0, 0, 105, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 88, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = RED;
  drawFittedText(t(d.cleared ? '배달완료' : '반송'), 0, 20, 150, 54, { ctx, fontFor: (px) => cardFont(800, px) });
  ctx.restore();
  // 본문
  ctx.fillStyle = INK; ctx.textAlign = 'left';
  let y = 330;
  drawFittedText(t(d.cleared ? '새벽 배달 완료!' : '오늘의 배달 기록'), 110, y, W - 220, 58,
    { ctx, fontFor: (px) => cardFont(800, px) });
  y += 90;
  ctx.fillStyle = '#5b4632';
  const mm = Math.floor(d.survivalSec / 60), ss = Math.floor(d.survivalSec % 60);
  const infoLines = [
    t('배달원 {name} · {stage}', { name: d.characterName, stage: d.stageName }),
    t('{mode} · 레벨 {level} · 처치 {kills}체', { mode: d.modeName, level: d.level, kills: d.kills }),
    t('생존 {m}분 {s}초', { m: mm, s: ss }),
  ];
  for (const line of infoLines) {
    drawFittedText(line, 110, y, W - 220, 40, { ctx, fontFor: (px) => cardFont(600, px) });
    y += 62;
  }
  y += 30;
  ctx.fillStyle = INK;
  drawFittedText(t('이번 판 빌드'), 110, y, W - 220, 42, { ctx, fontFor: (px) => cardFont(800, px) });
  y += 70;
  ctx.font = cardFont(600, 38);
  for (const w of d.weapons.slice(0, 10)) {
    for (const line of wrap(ctx, '· ' + w, W - 240)) { ctx.fillText(line, 130, y); y += 54; }
    if (y > H - 260) break;
  }
  if (d.letterTitle) {
    ctx.fillStyle = RED;
    drawFittedText(t('답장 도착: {title}', { title: d.letterTitle }), 110, H - 170, W - 220, 38,
      { ctx, fontFor: (px) => cardFont(700, px) });
  }
  ctx.fillStyle = BRASS; ctx.textAlign = 'center';
  drawFittedText(t('이동만 하면 자동 공격! 5분 특급 배달'), W / 2, H - 100, W - 120, 34,
    { ctx, fontFor: (px) => cardFont(600, px) });
  return c;
}

export function shareCardBlob(d: ShareCardData): Promise<Blob | null> {
  return new Promise((resolve) => {
    try { renderShareCard(d).toBlob(resolve, 'image/png'); }
    catch { resolve(null); }
  });
}

/** 이미지 파일 공유 → 미지원 시 다운로드 → 실패 시 false (호출부가 텍스트 폴백) */
export async function shareCardImage(d: ShareCardData, text: string): Promise<boolean> {
  const blob = await shareCardBlob(d);
  if (!blob) return false;
  const file = new File([blob], 'time-post-office-card.png', { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  try {
    if (nav.canShare?.({ files: [file] }) && navigator.share) {
      await navigator.share({ title: t('시간 우체국'), text, files: [file] });
      return true;
    }
  } catch { return true; /* 사용자가 취소 — 다운로드로 넘기지 않음 */ }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
