// scripts/subset-font.mjs
// 로컬 서브셋 생성기 — 화면 전체가 쓰는 글꼴 한 벌을 만든다. (Google Fonts / Tailwind CDN 없음)
//
//   'TpoPretendard' — 제목·라벨·숫자·본문 전부. 원본 Pretendard 가변 글꼴(wght 45~930).
//      → public/fonts/tpo-subset.woff2
//
// 이전에는 제목·큰 숫자용 세리프 글꼴을 따로 썼지만, 2026-12-21 UI/UX 개선에서
// 글꼴을 TpoPretendard 하나로 통일했다. 가변 글꼴을 서브셋하면 wght 축(fvar·gvar)이
// 그대로 남아 한 파일로 굵기 400~800을 쓸 수 있다(woff2 ~180KB).
//
// 사용법:
//   1) 원본 글꼴을 assets/fonts/ 에 둔다 — 저장소에 커밋하지 않는다(.gitignore).
//      · assets/fonts/PretendardVariable.ttf
//        https://github.com/orioncactus/pretendard — SIL Open Font License 1.1
//        (raw: https://raw.githubusercontent.com/orioncactus/pretendard/main/packages/pretendard/dist/public/variable/PretendardVariable.ttf)
//   2) npm run subset-font
import fs from 'node:fs';
import path from 'node:path';
import subsetFont from 'subset-font';

const SCAN_TARGETS = [
  'index.html', 'src',
  // 화면에 보이는 저장소 뷰어(src/ui/repoSnippets.ts의 ?raw)가 보여 주는 파일들 —
  // 스캔 범위 밖이면 그 텍스트의 한글이 서브셋에서 빠진다 (?bench=1 코드 보기 포함).
  'scripts', 'package.json', 'vite.config.ts', 'tsconfig.json', '.github/workflows/deploy.yml'
];
const FONT_CANDIDATES = [
  'assets/fonts/PretendardVariable.ttf',
  'assets/fonts/PretendardVariable.otf'
];
const FONT_OUTPUT = 'public/fonts/tpo-subset.woff2';
// 스캐너는 한글·자모·ASCII만 모으므로 기호 문자는 여기서 명시한다.
// (PR #16 이월 Minor: 난이도 별 ★☆☆·조작 안내 •·—·…·※ 처럼 화면에 실제로 쓰는
//  기호가 빠져 대체 글꼴로 떨어지던 문제 — 아래 문자는 전부 원본 글꼴에 있다.
//  2026-12-21: 빌드 HUD 접기 토글의 ▾·▴ 추가.)
const EXTRA_GLYPHS = '★☆—•…※≤≥「」『』↑↓▼▲▾▴☑☐○°完';
const BASE_CHARS =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz !?.,:;+-*/()[]%·→←×~#' +
  EXTRA_GLYPHS;

function collectFiles(entry, out = []) {
  if (!fs.existsSync(entry)) return out;
  const stat = fs.statSync(entry);
  if (stat.isFile()) {
    if (/\.(ts|json|html|css|mjs)$/i.test(entry)) out.push(entry);
    return out;
  }
  for (const name of fs.readdirSync(entry)) {
    collectFiles(path.join(entry, name), out);
  }
  return out;
}

async function run() {
  const glyphSet = new Set(BASE_CHARS);
  const files = SCAN_TARGETS.flatMap((target) => collectFiles(target));
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    for (const ch of content) {
      const code = ch.codePointAt(0);
      if (
        (code >= 0xac00 && code <= 0xd7a3) ||
        (code >= 0x3131 && code <= 0x318e) ||
        (code >= 0x20 && code <= 0x7e)
      ) {
        glyphSet.add(ch);
      }
    }
  }

  const text = Array.from(glyphSet).sort().join('');

  const inputFont = FONT_CANDIDATES.find((p) => fs.existsSync(p));
  if (!inputFont) {
    console.error('[subset-font] 원본 글꼴이 없습니다. 다음 중 하나를 준비하세요:');
    for (const p of FONT_CANDIDATES) console.error('  - ' + p);
    process.exit(1);
  }
  const rawBuffer = fs.readFileSync(inputFont);
  const woff2Buffer = await subsetFont(rawBuffer, text, { targetFormat: 'woff2' });
  fs.mkdirSync(path.dirname(FONT_OUTPUT), { recursive: true });
  fs.writeFileSync(FONT_OUTPUT, woff2Buffer);
  console.log(
    '[subset-font] 완료: ' +
      glyphSet.size +
      '자 요청, ' +
      (woff2Buffer.length / 1024).toFixed(1) +
      'KB → ' +
      FONT_OUTPUT +
      ' (원본: ' +
      inputFont +
      ')'
  );
}

run().catch((err) => {
  console.error('[subset-font] 실패:', err);
  process.exit(1);
});
