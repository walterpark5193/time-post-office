/**
 * [MODULE: src/ui/repoSnippets.ts]
 * 'Vite·TS 저장소' 뷰어 모달의 탭 내용.
 * 단일 HTML 시절에는 같은 내용이 문자열로 복사돼 있었지만, 이제 저장소의 실제 파일을
 * Vite `?raw` 로 읽어 보여준다 → 화면과 저장소가 어긋나지 않는다.
 */
import pkgJson from '../../package.json?raw';
import viteConfigTs from '../../vite.config.ts?raw';
import tsconfigJson from '../../tsconfig.json?raw';
import deployWorkflow from '../../.github/workflows/deploy.yml?raw';
import subsetFontScript from '../../scripts/subset-font.mjs?raw';
import mainTs from '../main.ts?raw';
import typesTs from '../config/types.ts?raw';
import engineJson from '../config/engine.json?raw';

export interface RepoSnippets {
  pkg: string;
  vitecfg: string;
  gha: string;
  subset: string;
  main: string;
  types: string;
  json: string;
}

export function buildViteRepoSnippets(): RepoSnippets {
  return {
    pkg: pkgJson,
    vitecfg: `// vite.config.ts\n${viteConfigTs}\n\n// tsconfig.json\n${tsconfigJson}`,
    gha: deployWorkflow,
    subset: subsetFontScript,
    main: mainTs,
    types: typesTs,
    json: engineJson
  };
}
