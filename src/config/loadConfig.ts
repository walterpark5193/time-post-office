/**
 * src/config/loadConfig.ts
 * 모든 수치를 src/config/engine.json 한 곳에서 단일 로드한다.
 * (단일 HTML 시절의 <script id="engine-config"> 를 resolveJsonModule import 로 대체)
 */
import engineConfig from './engine.json';
import type { EngineConfig } from './types';

// engine.json 의 'skip' / 'recycleOldest' 문자열은 import 시 string 으로 넓어진다.
// 수치는 이 파일을 단일 진입점으로 쓰고, 형태는 EngineConfig 로 고정한다.
export const CONFIG: EngineConfig = engineConfig as EngineConfig;
