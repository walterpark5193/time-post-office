// scripts/subset-font.mjs
// 로컬 서브셋 생성기 — 두 벌의 글꼴을 만든다. (Google Fonts / Tailwind CDN 없음)
//
//   1) 'TpoPretendard' — 본문·버튼. 원본 Pretendard Bold.
//      → public/fonts/tpo-subset.woff2
//   2) 'TpoDisplay' — 제목·섹션 헤더·큰 숫자. 원본 Song Myung(송명) Regular.
//      → public/fonts/tpo-display-subset.woff2
//
// 두 글꼴 모두 '우체국 인쇄물' 톤의 디자인 개편에서 도입했다. 화면에 실제로 쓰는 글자만
// 남기므로(한글 완성형 + 자모 + ASCII) 각 woff2 는 100KB 안쪽으로 유지된다.
// 글꼴 스택은 'TpoDisplay', 'TpoPretendard', serif 순서라, 표시 글꼴에 없는 글리프
// (기호·드물게 쓰는 자모 등)는 자동으로 Pretendard 로 폴백한다.
//
// 사용법:
//   1) 원본 글꼴을 assets/fonts/ 에 둔다 — 저장소에 커밋하지 않는다(.gitignore).
//      · assets/fonts/Pretendard-Bold.otf (또는 .ttf)
//        https://github.com/orioncactus/pretendard — SIL Open Font License 1.1
//      · assets/fonts/SongMyung-Regular.ttf
//        https://github.com/google/fonts/tree/main/ofl/songmyung — SIL Open Font License 1.1
//        (raw: https://raw.githubusercontent.com/google/fonts/main/ofl/songmyung/SongMyung-Regular.ttf)
//   2) npm run subset-font
import fs from 'node:fs';
import path from 'node:path';
import subsetFont from 'subset-font';

const SCAN_TARGETS = [
  'index.html', 'src',
  // 화면에 보이는 저장소 뷰어(src/ui/repoSnippets.ts의 ?raw)가 보여 주는 파일들 —
  // 스캔 범위 밖이면 그 텍스트의 한글이 서본에서 빠진다 (?bench=1 코드 보기 포함).
  'scripts', 'package.json', 'vite.config.ts', 'tsconfig.json', '.github/workflows/deploy.yml'
];
const BODY_FONT_CANDIDATES = [
  'assets/fonts/Pretendard-Bold.otf',
  'assets/fonts/Pretendard-Bold.ttf'
];
const BODY_OUTPUT = 'public/fonts/tpo-subset.woff2';
// 제목·큰 숫자용 세리프. 정식 명칭 Song Myung, 구글 폰트 배포명 'Song Myung'.
const DISPLAY_FONT_CANDIDATES = [
  'assets/fonts/SongMyung-Regular.ttf',
  'assets/fonts/SongMyung-Regular.otf'
];
const DISPLAY_OUTPUT = 'public/fonts/tpo-display-subset.woff2';
// 스캐너는 한글·자모·ASCII만 모으므로 기호 문자는 여기서 명시한다.
// (PR #16 이월 Minor: 난이도 별 ★☆☆·조작 안내 •·—·…·※ 처럼 화면에 실제로 쓰는
//  기호가 빠져 대체 글꼴로 떨어지던 문제 — 아래 문자는 전부 원본 글꼴에 있다.)
const EXTRA_GLYPHS = '★☆—•…※≤「」↑↓▼▲';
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

  /** 한 벌의 글꼴을 서브셋해 저장한다. */
  async function buildFace(label, candidates, output) {
    const inputFont = candidates.find((p) => fs.existsSync(p));
    if (!inputFont) {
      console.error('[' + label + '] 원본 글꼴이 없습니다. 다음 중 하나를 준비하세요:');
      for (const p of candidates) console.error('  - ' + p);
      process.exit(1);
    }
    const rawBuffer = fs.readFileSync(inputFont);
    const woff2Buffer = await subsetFont(rawBuffer, text, { targetFormat: 'woff2' });
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, woff2Buffer);
    console.log(
      '[' + label + '] 완료: ' +
        glyphSet.size +
        '자 요청, ' +
        (woff2Buffer.length / 1024).toFixed(1) +
        'KB → ' +
        output +
        ' (원본: ' +
        inputFont +
        ')'
    );
  }

  await buildFace('subset-font', BODY_FONT_CANDIDATES, BODY_OUTPUT);
  await buildFace('subset-font:display', DISPLAY_FONT_CANDIDATES, DISPLAY_OUTPUT);
}

run().catch((err) => {
  console.error('[subset-font] 실패:', err);
  process.exit(1);
});
