/**
 * 결과 공유 카드 이미지 (1080×1350, 4:5) — canvas 로 직접 그려 PNG Blob 으로 만든다.
 * 외부 이미지·폰트 로딩 없이 동작해야 토스 WebView 에서도 안전하다.
 */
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
  // 배경: 크림 종이 + 우표 테두리(점선 천공)
  ctx.fillStyle = CREAM; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = PAPER; ctx.fillRect(48, 48, W - 96, H - 96);
  ctx.strokeStyle = BRASS; ctx.lineWidth = 3; ctx.setLineDash([2, 14]);
  ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.setLineDash([]);
  // 상단 붉은 띠 + 제목
  ctx.fillStyle = RED; ctx.fillRect(48, 48, W - 96, 150);
  ctx.fillStyle = CREAM; ctx.textAlign = 'center';
  ctx.font = '800 72px sans-serif';
  ctx.fillText('시간 우체국', W / 2, 150);
  // 소인 스탬프 (우상단 원형)
  ctx.save();
  ctx.translate(W - 200, 300); ctx.rotate(-0.18);
  ctx.strokeStyle = RED; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(0, 0, 105, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 88, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = RED; ctx.font = '800 54px sans-serif';
  ctx.fillText(d.cleared ? '배달완료' : '반송', 0, 20);
  ctx.restore();
  // 본문
  ctx.fillStyle = INK; ctx.textAlign = 'left';
  let y = 330;
  ctx.font = '800 58px sans-serif';
  ctx.fillText(d.cleared ? '새벽 배달 완료!' : '오늘의 배달 기록', 110, y); y += 90;
  ctx.font = '600 40px sans-serif'; ctx.fillStyle = '#5b4632';
  const mm = Math.floor(d.survivalSec / 60), ss = Math.floor(d.survivalSec % 60);
  for (const line of [
    '배달원 ' + d.characterName + ' · ' + d.stageName,
    d.modeName + ' · 레벨 ' + d.level + ' · 처치 ' + d.kills + '체',
    '생존 ' + mm + '분 ' + ss + '초',
  ]) { ctx.fillText(line, 110, y); y += 62; }
  y += 30;
  ctx.fillStyle = INK; ctx.font = '800 42px sans-serif';
  ctx.fillText('이번 판 빌드', 110, y); y += 70;
  ctx.font = '600 38px sans-serif';
  for (const w of d.weapons.slice(0, 10)) {
    for (const line of wrap(ctx, '· ' + w, W - 240)) { ctx.fillText(line, 130, y); y += 54; }
    if (y > H - 260) break;
  }
  if (d.letterTitle) {
    ctx.fillStyle = RED; ctx.font = '700 38px sans-serif';
    ctx.fillText('답장 도착: ' + d.letterTitle, 110, H - 170);
  }
  ctx.fillStyle = BRASS; ctx.font = '600 34px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('이동만 하면 자동 공격! 5분 특급 배달', W / 2, H - 100);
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
      await navigator.share({ title: '시간 우체국', text, files: [file] });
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
