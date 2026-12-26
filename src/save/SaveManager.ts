import type { ImportResult, LoadResult, SaveAdState, SaveConfig, SaveData, SaveDiscovered, SavePurchases } from '../config/types';
import {
  createDefaultAchievements, createDefaultRecords, createStageRecord,
  sanitizeAchievements, sanitizeRecords,
} from '../game/Journal';
import { createDefaultLetters, sanitizeLetters } from '../game/Letters';
import { createDefaultMastery, sanitizeMastery } from '../game/Mastery';
import { STAGES } from '../game/Stages';
import { AppStorage } from './AppStorage';
import { getIapSku, type IapSkuDefinition } from '../platform/iapCatalog';
import { IAP_GRANT_TIMEOUT_MS, type IapCompletedOrRefundedOrder } from '../platform/iap';
import {
  activeEntitlements, cloneOrderLedger, hasAnyOrderHistory, isOrderGranted, loadOrderLedger, normalizeOrderId,
  recordGrantedOrder, recordRefundedOrder, restoreOrderLedger, saveOrderLedger, type OrderLedger,
} from './OrderLedger';

/* =========================================================================
   [MODULE: src/save/SaveManager.ts]
   - Major 6: JSON 손상 시 원본 문자열을 backupKey에 보관 후 기본값 복구 + 알림
   - Minor: version > currentVersion 미래 버전은 로드·가져오기 거부 및 원본 보호
   - 유지: v0 -> v1 -> v2 -> v3 -> v4 -> v5 -> v6 순차 마이그레이션 & UTF-8 안전 Base64 코드
   - v3 (2단계 메타): unlockedCharacters/selectedCharacter/totalRuns/totalClears/bestSurvivalSec 추가
   - v4 (밸런스): permanentUpgrades(영구 강화 단계) 추가
   - v5 (배달 일지): records(누적·근무지별 최고 기록)·achievements(업적 해금) 추가
     — 기존 세이브는 records/achievements 기본값으로 병합되고 다른 값은 그대로 보존된다.
     근무지별 기록이 비어 있는데 기존 bestSurvivalSec/totalClears가 있으면 첫 근무지
     기록으로 시드해 일지가 빈칸으로 보이지 않게 한다 (이미 시드됐으면 다시 하지 않음).
   - v6 (미배달 편지): letters(완성한 편지 id · 모으는 중인 조각 수) 추가
     — 기존 세이브는 { completed: [], fragments: 0 } 기본값으로 병합되고 다른 값은 그대로 보존된다.
   - v7 (숙련 의뢰): mastery(완료한 의뢰 id → 완료 시각) 추가
     — 기존 세이브는 { completed: {} } 기본값으로 병합되고 다른 값은 그대로 보존된다.
     완료 목록은 비수치 보상(칭호)의 근거일 뿐이라 우표·강화 수치는 건드리지 않는다.
   - v8 (도감 발견): discovered(실제로 얻거나 마주친 무기·진화·보조 장비·적·엘리트·보스 id) 추가
     — 기존 세이브는 빈 목록으로 병합된다. 빈 목록이면 도감의 모든 항목이 ???로 가려진다.
   - v9 (앱인토스 뼈대): purchases({ adFree, starterPack, stampBoost }) · adState({ runsFinished, lastInterstitialRun })
     · settings.aiNoticeSeen(첫 실행 1회 AI 고지 확인) 추가 — 기존 v8 이하 세이브는 손실 없이 기본값으로 승격된다.
     PR E(광고)가 adState 를 ensureAdState·recordRunFinished·recordInterstitialShown 으로 실제로 쓰고,
     purchases 를 hasAdFree 로 읽는다. PR F(인앱결제)가 purchases 지급을 채운다.
     (currentVersion 설정이 9 미만인 단위 테스트 설정에서는 예전 v8 동작을 그대로 유지한다.)
   - 런 중 addStamps는 동기 localStorage 쓰기를 묶어(debounce) 기록하고,
     페이지 숨김·종료 시점에 즉시 flush한다. 명시적 save()도 대기 중 저장을 함께 확정한다.
   - 저장소 접근은 §AppStorage(src/save/AppStorage.ts)로 일원화했다 — 부팅 preloadAll() 의 메모리 캐시를
     동기 getItem 으로 읽고, 쓰기는 캐시 즉시 반영 + 비동기 쓰기 큐로 나간다(웹은 localStorage 백엔드로 종전과 동일).
     save() 의 bool 반환은 「큐에 넣음」까지다 — 실제 백엔드 기록 완료는 `await AppStorage.flush()` 로 확인한다
     (인앱결제 지급 경로는 flush() 가 true 일 때만 지급을 확정한다 — AppStorage.ts 머리말 계약 참고).
   - 저장 코드 가져오기(importCode) 보안 규칙: purchases(유료 권한)는 OR 합집합, 구매 기록이 있는
     세이브(또는 주문 원장 이력이 있는 기기)를 가질 때는 기념 우표 잔액을 덮어쓰지 않는다
     (유료 우표 복제 방지 — importCode 주석 참고).
   - v9 인앱결제(PR F): grantPurchase(지급→flush 성공 후에만 확정 · 실패 시 롤백) ·
     revokePurchase(환불 회수: 보유분에서 차감·0에서 멈춤·주문당 1회) · reconcileOrders(완료/환불 주문 대조
     — 재설치·기기 변경 재지급과 환불 회수). 주문 원장은 `time_post_office_orders_v1`(src/save/OrderLedger.ts).
   ========================================================================= */
/** 런 중 기념 우표 지급을 묶어 저장하는 간격(ms) — 게임 수치가 아닌 저장 정책 상수 */
const STAMP_SAVE_DEBOUNCE_MS = 800;
export class SaveManager {
  private readonly key: string;
  private readonly backupKey: string;
  private readonly currentVersion: number;
  /** 미배달 편지 한 통을 완성하는 조각 수 (engine.json game.addresseeParcel.fragmentsPerLetter) */
  private readonly fragmentsPerLetter: number;
  /** Minor 5: 손상 테스트 직전 현재 저장을 보관하는 별도 키 (?bench=1 전용) */
  private readonly corruptTestStashKey: string;
  writeLockedFutureVersion: boolean;
  /** preload 미완료 상태에서 세이브가 아직 안 왔을 때 기본값으로 덮어쓰지 않게 잠근다. */
  private preloadWriteLocked = false;
  data: SaveData;
  /** IAP 주문 원장 캐시 — 지연 로드(AppStorage time_post_office_orders_v1), grant/revoke/reconcile 이 함께 갱신 */
  private orderLedger: OrderLedger | null = null;
  /** 묶어 저장(debounce) 대기 타이머 — null이면 대기 없음 */
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private flushListenersBound = false;
  constructor(saveConfig: SaveConfig, fragmentsPerLetter = 5) {
    this.key = saveConfig.storageKey;
    this.backupKey = saveConfig.backupKey;
    this.currentVersion = saveConfig.currentVersion;
    this.fragmentsPerLetter = Math.max(1, Math.floor(fragmentsPerLetter));
    this.corruptTestStashKey = saveConfig.corruptTestStashKey;
    this.writeLockedFutureVersion = false;
    this.data = this.createDefault();
  }

  /**
   * Minor 5: '손상 백업 테스트' 직전에 현재 저장 원본을 별도 키에 보관한다.
   * 실제 저장·기존 백업 키를 덮어쓰지 않고도 손상 복구 동작을 검증할 수 있다.
   */
  stashBeforeCorruptTest(): boolean {
    try {
      // Hark Minor: stash 가 이미 있으면 덮지 않는다 (두 번 눌러도 최초 원본 보존)
      if (AppStorage.getItem(this.corruptTestStashKey) !== null) return false;
      const raw = AppStorage.getItem(this.key);
      if (raw === null) return false;
      AppStorage.setItem(this.corruptTestStashKey, raw);
      return true;
    } catch (_) {
      return false;
    }
  }

  hasStash(): boolean {
    try {
      return AppStorage.getItem(this.corruptTestStashKey) !== null;
    } catch (_) {
      return false;
    }
  }

  /** 손상 테스트 전 stash 로 복원한다. 복원 후 stash 는 비운다. */
  restoreStash(): boolean {
    try {
      const raw = AppStorage.getItem(this.corruptTestStashKey);
      if (raw === null) return false;
      AppStorage.setItem(this.key, raw);
      AppStorage.removeItem(this.corruptTestStashKey);
      this.load();
      return true;
    } catch (_) {
      return false;
    }
  }

  createDefault(): SaveData {
    const v9 = this.currentVersion >= 9;
    const base: SaveData = {
      version: this.currentVersion,
      commemorativeStamps: 0,
      unlockedCharacters: ['minjun'],
      selectedCharacter: 'minjun',
      totalRuns: 0,
      totalClears: 0,
      bestSurvivalSec: 0,
      permanentUpgrades: {},
      records: createDefaultRecords(),
      achievements: createDefaultAchievements(),
      letters: createDefaultLetters(),
      mastery: createDefaultMastery(),
      discovered: createDefaultDiscovered(),
      benchRunsCompleted: 0,
      bestDesktopAvgFps: 0,
      bestMobileAvgFps: 0,
      lastCardChoice: 'none',
      settings: {
        showSpatialGrid: false,
        spamPopupEnabled: false,
        aiNoticeSeen: false
      },
      updatedAtIso: new Date().toISOString()
    };
    if (v9) {
      // v9 뼈대 — PR E(광고)·PR F(인앱결제)가 필드만 채운다
      base.purchases = createDefaultPurchases();
      base.adState = createDefaultAdState();
    }
    return base;
  }

  migrate(raw: any): SaveData {
    if (!raw || typeof raw !== 'object') {
      return this.createDefault();
    }
    let cur = Object.assign({}, raw);
    const startVer = typeof cur.version === 'number' ? cur.version : 0;

    if (startVer < 1) {
      cur = {
        version: 1,
        stamps: Number(cur.stamps || cur.commemorativeStamps || 0),
        runs: Number(cur.runs || 0),
        showGrid: Boolean(cur.showGrid)
      };
    }

    if (cur.version === 1) {
      cur = {
        version: 2,
        commemorativeStamps: Number(cur.stamps || 0),
        benchRunsCompleted: Number(cur.runs || 0),
        bestDesktopAvgFps: 0,
        bestMobileAvgFps: 0,
        lastCardChoice: 'none',
        settings: {
          showSpatialGrid: Boolean(cur.showGrid),
          spamPopupEnabled: false
        },
        updatedAtIso: new Date().toISOString()
      };
    }

    if (cur.version === 2) {
      cur = Object.assign({}, cur, {
        version: 3,
        unlockedCharacters: ['minjun'],
        selectedCharacter: 'minjun',
        totalRuns: 0,
        totalClears: 0,
        bestSurvivalSec: 0
      });
    }

    if (cur.version === 3) {
      cur = Object.assign({}, cur, { version: 4, permanentUpgrades: {} });
    }

    if (cur.version === 4) {
      // v5 배달 일지: 기존 세이브에는 기록·업적이 없다 — 기본값으로 병합한다
      cur = Object.assign({}, cur, {
        version: 5,
        records: createDefaultRecords(),
        achievements: createDefaultAchievements()
      });
    }

    if (cur.version === 5) {
      // v6 미배달 편지: 기존 세이브에는 편지 기록이 없다 — 기본값으로 병합한다
      cur = Object.assign({}, cur, { version: 6, letters: createDefaultLetters() });
    }

    if (cur.version === 6) {
      // v7 숙련 의뢰: 기존 세이브에는 의뢰 완료 기록이 없다 — 빈 목록으로 병합한다
      cur = Object.assign({}, cur, { version: 7, mastery: createDefaultMastery() });
    }

    if (cur.version === 7) {
      // v8 도감 발견: 기존 세이브에는 발견 기록이 없다 — 빈 목록으로 병합(도감은 ???로 시작)
      cur = Object.assign({}, cur, { version: 8, discovered: createDefaultDiscovered() });
    }

    if (cur.version === 8) {
      // v9 (앱인토스 뼈대): purchases · adState · settings.aiNoticeSeen — 기존 값이 있으면 아래
      // 마지막 정제에서 보존하고, 없으면 기본값(false/0)으로 병합된다.
      cur = Object.assign({}, cur, { version: 9 });
    }

    const def = this.createDefault();
    // v5 이전 세이브(또는 시드 전에 마이그레이션된 v5 세이브): 근무지별 기록이
    // 비어 있는데 최고 생존·클리어 횟수가 남아 있으면 첫 근무지 기록에 넣는다.
    // 어느 근무지 기록인지 알 수 없어 첫 근무지로 두는 근사이며, 시드 뒤에는
    // stages가 비어 있지 않아 다시 실행되지 않는다.
    const records = sanitizeRecords(cur.records);
    const legacyBest = Number.isFinite(cur.bestSurvivalSec)
      ? Math.max(0, Math.floor(cur.bestSurvivalSec)) : 0;
    const legacyClears = Number.isFinite(cur.totalClears)
      ? Math.max(0, Math.floor(cur.totalClears)) : 0;
    if (Object.keys(records.stages).length === 0 &&
      (legacyBest > 0 || legacyClears > 0) && STAGES.length > 0) {
      const seed = createStageRecord();
      seed.bestSurvivalSec = legacyBest;
      seed.clears = legacyClears;
      records.stages[STAGES[0].id] = seed;
    }
    const unlocked: string[] = Array.isArray(cur.unlockedCharacters)
      ? [...new Set((cur.unlockedCharacters as unknown[]).filter((v: unknown): v is string => typeof v === 'string' && /^[a-z0-9_-]{1,32}$/.test(v)))].slice(0, 64)
      : [];
    if (!unlocked.includes('minjun')) unlocked.unshift('minjun');
    const migrated: SaveData = {
      version: this.currentVersion,
      unlockedCharacters: unlocked,
      selectedCharacter: typeof cur.selectedCharacter === 'string' && unlocked.includes(cur.selectedCharacter)
        ? cur.selectedCharacter : 'minjun',
      totalRuns: Number.isFinite(cur.totalRuns) ? Math.min(1000000, Math.max(0, Math.floor(cur.totalRuns))) : 0,
      totalClears: Number.isFinite(cur.totalClears) ? Math.min(1000000, Math.max(0, Math.floor(cur.totalClears))) : 0,
      bestSurvivalSec: Number.isFinite(cur.bestSurvivalSec) ? Math.min(86400, Math.max(0, cur.bestSurvivalSec)) : 0,
      permanentUpgrades: sanitizeUpgrades(cur.permanentUpgrades),
      records,
      achievements: sanitizeAchievements(cur.achievements),
      letters: sanitizeLetters(cur.letters, this.fragmentsPerLetter),
      mastery: sanitizeMastery(cur.mastery),
      discovered: sanitizeDiscovered(cur.discovered),
      commemorativeStamps: Number.isFinite(cur.commemorativeStamps) ? Math.min(1000000, Math.max(0, Math.floor(cur.commemorativeStamps))) : def.commemorativeStamps,
      benchRunsCompleted: Number.isFinite(cur.benchRunsCompleted) ? Math.max(0, Math.floor(cur.benchRunsCompleted)) : def.benchRunsCompleted,
      bestDesktopAvgFps: Number.isFinite(cur.bestDesktopAvgFps) ? cur.bestDesktopAvgFps : 0,
      bestMobileAvgFps: Number.isFinite(cur.bestMobileAvgFps) ? cur.bestMobileAvgFps : 0,
      lastCardChoice: typeof cur.lastCardChoice === 'string' ? cur.lastCardChoice : 'none',
      settings: {
        showSpatialGrid: Boolean(cur.settings && cur.settings.showSpatialGrid),
        spamPopupEnabled: Boolean(cur.settings && cur.settings.spamPopupEnabled),
        aiNoticeSeen: Boolean(cur.settings && cur.settings.aiNoticeSeen === true)
      },
      updatedAtIso: typeof cur.updatedAtIso === 'string' ? cur.updatedAtIso : def.updatedAtIso
    };
    if (this.currentVersion >= 9) {
      // v9 뼈대 — 알려진 불리언/정수 필드만 정제해 보존하고 없으면 기본값
      migrated.purchases = sanitizePurchases(cur.purchases);
      migrated.adState = sanitizeAdState(cur.adState);
    } else {
      // v8 이하 설정(단위 테스트) — 종전처럼 있으면 불리언 키만 보존한다.
      const purchases = readPurchases(cur);
      if (purchases !== null) migrated.purchases = purchases as unknown as SavePurchases;
      else delete migrated.purchases;
    }
    return migrated;
  }

  backupCorruptedRaw(rawStr: string): void {
    try {
      AppStorage.setItem(this.backupKey, rawStr);
    } catch (_) {
      // 저장소 용량 부족 시 예외 무시
    }
  }

  hasBackup(): boolean {
    try {
      return AppStorage.getItem(this.backupKey) !== null;
    } catch (_) {
      return false;
    }
  }

  load(): LoadResult {
    this.writeLockedFutureVersion = false;
    let rawStr = null;
    try {
      rawStr = AppStorage.getItem(this.key);
    } catch (_) {
      this.data = this.createDefault();
      return { status: 'default', message: '' };
    }

    if (!rawStr) {
      this.data = this.createDefault();
      if (!AppStorage.isPreloadComplete()) {
        // 비동기 백엔드(토스) preload 가 타임아웃으로 먼저 끝난 경우 — 실제 세이브가
        // 뒤늦게 도착할 수 있어 기본값을 저장해 덮어쓰면 안 된다. 완료 뒤 재로드한다.
        this.preloadWriteLocked = true;
        return {
          status: 'default',
          message: '저장 데이터를 불러오는 중입니다. 잠시 뒤 자동으로 반영됩니다.',
        };
      }
      this.preloadWriteLocked = false;
      this.save();
      return { status: 'default', message: '' };
    }
    this.preloadWriteLocked = false;

    let parsed;
    try {
      parsed = JSON.parse(rawStr);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('non-object JSON');
      }
    } catch (_) {
      // Major 6: 손상된 원본을 backupKey에 보관 후 기본값으로 복구
      this.backupCorruptedRaw(rawStr);
      this.data = this.createDefault();
      this.save();
      return {
        status: 'corrupted',
        message: '저장 데이터가 손상되어 "' + this.backupKey + '"에 백업 후 초기화했습니다.'
      };
    }

    // Minor: 미래 버전 저장 데이터는 로드 거부 + 원본 덮어쓰기 차단
    if (typeof parsed.version === 'number' && parsed.version > this.currentVersion) {
      this.writeLockedFutureVersion = true;
      this.data = this.createDefault();
      return {
        status: 'futureVersion',
        message: '미래 버전(v' + parsed.version + ') 저장 데이터라 로드를 거부했습니다. 원본 보호를 위해 자동 저장을 잠급니다.'
      };
    }

    const prevVer = typeof parsed.version === 'number' ? parsed.version : 0;
    this.data = this.migrate(parsed);
    if (prevVer !== this.currentVersion) {
      this.save();
      return {
        status: 'migrated',
        message: '저장 데이터를 v' + prevVer + ' → v' + this.currentVersion + '로 옮겼습니다.'
      };
    }
    return { status: 'ok', message: '' };
  }

  /**
   * 메모리 캐시를 갱신하고 AppStorage 쓰기 큐에 넣는다. 웹(localStorage 백엔드)에서는 큐가 비어 있을 때
   * 그 자리에서 동기로 기록되므로 종전과 동일하다. 실제 백엔드 기록 완료는 `await AppStorage.flush()` 로 확인한다.
   */
  save(): boolean {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.writeLockedFutureVersion) return false;
    if (this.preloadWriteLocked) {
      if (!AppStorage.isPreloadComplete()) return false; // 실제 세이브 도착 전 덮어쓰기 금지
      this.preloadWriteLocked = false;
      // 늦게 도착한 실제 세이브가 있으면 그쪽을 다시 읽는다(기본값 세션 변경보다 원본 보호 우선).
      if (AppStorage.getItem(this.key) !== null) {
        this.load();
        return true;
      }
    }
    try {
      this.data.updatedAtIso = new Date().toISOString();
      AppStorage.setItem(this.key, JSON.stringify(this.data));
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * 런 중 잦은 지급(addStamps)의 동기 저장을 묶는다. 마지막 지급 뒤
   * STAMP_SAVE_DEBOUNCE_MS가 지나면 한 번만 기록하고, 탭 숨김·페이지 종료
   * 시점에는 즉시 flush해 지급이 사라지지 않게 한다.
   */
  private scheduleSave(): void {
    if (this.writeLockedFutureVersion) return;
    if (!this.flushListenersBound && typeof window !== 'undefined') {
      this.flushListenersBound = true;
      const flush = (): void => {
        if (this.saveTimer !== null) this.save();
        // 묶어 저장한 값을 AppStorage 큐에서도 백엔드로 내보낸다(비동기 백엔드 대비 — 웹은 동기 기록).
        void AppStorage.flush();
      };
      window.addEventListener('pagehide', flush);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) flush();
      });
    }
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.save();
    }, STAMP_SAVE_DEBOUNCE_MS);
  }

  /* ---------------- 2단계 메타 (기념 우표/캐릭터 해금) ---------------- */

  addStamps(amount: number): void {
    if (!Number.isFinite(amount)) return;
    const delta = Math.max(-20000, Math.min(20000, Math.floor(amount))); // 1회 지급 상한
    this.data.commemorativeStamps = Math.min(1000000, Math.max(0, this.data.commemorativeStamps + delta));
    // 런 중 반복 지급이 매번 동기 localStorage 쓰기로 이어지지 않게 묶어 저장한다.
    // 업적 해금 상태처럼 함께 변경된 값도 같은 flush에 포함된다.
    this.scheduleSave();
  }

  /**
   * 도감 발견 기록 — 아직 없는 id면 목록에 넣고 묶어 저장을 예약한다.
   * 런 중 적 조우·무기 획득이 매번 동기 저장으로 이어지지 않도록 addStamps와 같은
   * 디바운스 타이머를 쓰고, 페이지 숨김·종료·명시적 save() 때 함께 flush된다.
   * 반환값: 새로 기록했으면 true (이미 발견한 id면 false — 저장 예약 없음).
   */
  markDiscovered(kind: keyof SaveDiscovered, id: string): boolean {
    if (!id) return false;
    const list = this.data.discovered[kind];
    if (list.includes(id)) return false;
    list.push(id);
    this.scheduleSave();
    return true;
  }

  /** 대기 중인 묶어 저장이 있으면 지금 확정한다 (일시정지·메뉴 전환 지점). */
  flushScheduledSave(): void {
    if (this.saveTimer !== null) this.save();
  }

  /* ---------------- v9 앱인토스 광고 상태 (PR E — E10) ---------------- */

  /** v9 adState — 없으면 기본값으로 채워 돌려준다(방어). 광고 컨트롤러가 이 객체를 갱신하고 save() 로 저장한다 */
  ensureAdState(): SaveAdState {
    if (!this.data.adState || typeof this.data.adState !== 'object') {
      this.data.adState = createDefaultAdState();
    }
    return this.data.adState;
  }

  /** v9 purchases — 없으면 기본값으로 채워 돌려준다(방어). PR F 인앱결제가 실제 지급을 채운다 */
  ensurePurchases(): SavePurchases {
    if (!this.data.purchases || typeof this.data.purchases !== 'object') {
      this.data.purchases = createDefaultPurchases();
    }
    return this.data.purchases;
  }

  /** 광고 제거 패스 보유 여부 — adFree 또는 첫 배달 스타터 팩(광고 제거 포함) */
  hasAdFree(): boolean {
    const p = this.data.purchases;
    return p?.adFree === true || p?.starterPack === true;
  }

  /** 판 종료 1회 — adState.runsFinished 증가(+1, 최대 1,000,000) 후 저장. 전면 빈도 계산의 분모 */
  recordRunFinished(): number {
    const st = this.ensureAdState();
    const cur = Number.isFinite(st.runsFinished) ? st.runsFinished : 0;
    st.runsFinished = Math.min(1000000, Math.max(0, Math.floor(cur)) + 1);
    this.save();
    return st.runsFinished;
  }

  /** 전면 광고 노출 확정 — adState.lastInterstitialRun = runsFinished 로 저장(2판에 1회 이하) */
  recordInterstitialShown(): void {
    const st = this.ensureAdState();
    st.lastInterstitialRun = st.runsFinished;
    this.save();
  }

  isUnlocked(characterId: string): boolean {
    return this.data.unlockedCharacters.includes(characterId);
  }

  /** 기념 우표로 해금. 잔액 부족/이미 해금이면 false (차감 없음). */
  unlockCharacter(characterId: string, cost: number): boolean {
    if (!Number.isFinite(cost) || cost < 0) return false;
    if (this.isUnlocked(characterId)) return false;
    if (this.data.commemorativeStamps < cost) return false;
    this.data.commemorativeStamps -= cost;
    this.data.unlockedCharacters.push(characterId);
    this.save();
    return true;
  }

  upgradeLevel(upgradeId: string): number {
    return this.data.permanentUpgrades[upgradeId] ?? 0;
  }

  /** 기념 우표로 영구 강화 1단계 구매. 잔액 부족/최대 단계면 false (차감 없음). */
  buyUpgrade(upgradeId: string, costs: number[]): boolean {
    const lv = this.upgradeLevel(upgradeId);
    if (lv >= costs.length) return false;
    const cost = costs[lv];
    if (!Number.isFinite(cost) || cost < 0) return false;
    if (this.data.commemorativeStamps < cost) return false;
    this.data.commemorativeStamps -= cost;
    this.data.permanentUpgrades[upgradeId] = lv + 1;
    this.save();
    return true;
  }

  selectCharacter(characterId: string): boolean {
    if (!this.isUnlocked(characterId)) return false;
    this.data.selectedCharacter = characterId;
    this.save();
    return true;
  }

  /* ---------------- v9 인앱결제 지급·환불 회수·대조 (PR F — 하크 Major 1·2·3) ---------------- */

  /** 주문 원장(지연 로드) — 지급 확정·환불 회수 이력은 SaveData 밖의 별도 키에 둔다 */
  getOrderLedger(): OrderLedger {
    if (this.orderLedger === null) this.orderLedger = loadOrderLedger();
    return this.orderLedger;
  }

  /** 지급·환불 직전 메모리 스냅샷 — flush 실패 시 되돌린다 */
  private snapshotPurchaseState(): { stamps: number; purchases: SavePurchases | undefined; ledger: OrderLedger } {
    return {
      stamps: this.data.commemorativeStamps,
      purchases: this.data.purchases ? { ...this.data.purchases } : undefined,
      ledger: cloneOrderLedger(this.getOrderLedger()),
    };
  }

  /** 스냅샷으로 메모리를 되돌리고, 큐에 남은 지급 직전 값을 되돌린 값으로 다시 쓴다 */
  private rollbackPurchaseState(snapshot: { stamps: number; purchases: SavePurchases | undefined; ledger: OrderLedger }): void {
    this.data.commemorativeStamps = snapshot.stamps;
    if (snapshot.purchases) this.data.purchases = { ...snapshot.purchases };
    else delete this.data.purchases;
    restoreOrderLedger(this.getOrderLedger(), snapshot.ledger);
    // 실패한 쓰기가 큐에 남아 있을 수 있다 — 지급 직전 값으로 덮어써야 뒤에 기록돼도 일관되다.
    try { this.save(); } catch (_) { /* 무시 */ }
    try { saveOrderLedger(this.getOrderLedger()); } catch (_) { /* 무시 */ }
  }

  /** 1차 5 SKU 지급 내용을 메모리에 반영한다(기념 우표 + 영구 권한) */
  private applySkuGrant(def: IapSkuDefinition): void {
    if (def.stamps > 0) {
      this.data.commemorativeStamps = Math.min(1_000_000, Math.max(0, this.data.commemorativeStamps + def.stamps));
    }
    if (def.grantsAdFree || def.grantsStarterPack) {
      const p = this.ensurePurchases();
      if (def.grantsAdFree) p.adFree = true;
      if (def.grantsStarterPack) p.starterPack = true;
    }
  }

  /**
   * 인앱결제 지급 — processProductGrant({ orderId }) 에서 부른다 (하크 Major 1 · iap-product-plan §5.3).
   *  1) 메모리 지급(SKU별 우표·권한) + 주문 원장에 지급 확정 기록
   *  2) save() + 원장 쓰기를 같은 AppStorage 쓰기 큐에 넣고 3) `await AppStorage.flush()` **성공 후에만** true
   *  · flush 실패·시간 초과 → 메모리 지급을 되돌리고 false(미결 유지 — 다음 복구 흐름에서 재지급)
   *  · 같은 orderId 로 두 번 불려도 한 번만 지급한다(processed 멱등) · 환불된 주문은 지급하지 않는다.
   */
  async grantPurchase(sku: string, orderId: string): Promise<boolean> {
    const def = getIapSku(sku);
    const id = normalizeOrderId(orderId);
    // 기록할 수 없는 orderId(문자셋·길이·예약 키)는 지급을 거부한다 — 원장에 남지 않아 재지급이 반복되는 일을 막는다(부작용 없음)
    if (!def || !id) return false;
    const ledger = this.getOrderLedger();
    if (ledger.refundedOrders.includes(id)) return false; // 환불된 주문 — 다시 지급하지 않는다
    if (isOrderGranted(ledger, id)) return true; // 이미 지급 확정(멱등 · 200건 상한과 분리된 기록 포함)
    const snapshot = this.snapshotPurchaseState();
    this.applySkuGrant(def);
    recordGrantedOrder(ledger, id, def.sku, def.stamps);
    if (!this.save()) {
      this.rollbackPurchaseState(snapshot);
      return false;
    }
    if (!saveOrderLedger(ledger)) {
      this.rollbackPurchaseState(snapshot);
      return false;
    }
    const persisted = await AppStorage.flush(IAP_GRANT_TIMEOUT_MS);
    if (!persisted) {
      this.rollbackPurchaseState(snapshot);
      return false;
    }
    return true;
  }

  /**
   * 환불 회수(하크 Major 3) — 그 주문으로 지급한 우표를 보유분에서 차감하고 영구 권한을 다시 계산한다.
   *  · 보유분이 부족하면 0에서 멈춘다(음수 금지).
   *  · refundedOrders 에 기록해 같은 주문은 한 번만 회수한다(중복 차감 금지).
   *  · flush 성공 후에만 확정 — 실패하면 되돌리고 false(다음 대조에서 재시도).
   */
  async revokePurchase(orderId: string, sku: string): Promise<boolean> {
    const id = normalizeOrderId(orderId);
    // 기록할 수 없는 orderId 는 회수하지 않고 false — 원장에 남지 않아 환불이 무음 실패하는 일을 막는다(부작용 없음)
    if (!id) return false;
    const ledger = this.getOrderLedger();
    if (ledger.refundedOrders.includes(id)) return true; // 이미 회수 — 중복 차감하지 않는다
    const def = getIapSku(sku);
    const snapshot = this.snapshotPurchaseState();
    // 그 주문으로 지급한 우표 — 원장 기록 우선. 기록이 없으면 지급 확정된 주문일 때만 SKU 정액.
    let deduct = 0;
    if (Object.prototype.hasOwnProperty.call(ledger.grantedByOrder, id)) {
      deduct = ledger.grantedByOrder[id];
    } else if (isOrderGranted(ledger, id) && def) {
      deduct = def.stamps;
    }
    if (deduct > 0) {
      this.data.commemorativeStamps = Math.max(0, this.data.commemorativeStamps - deduct);
    }
    recordRefundedOrder(ledger, id, def?.sku);
    this.recomputePurchasesFromLedger(ledger);
    if (!this.save()) {
      this.rollbackPurchaseState(snapshot);
      return false;
    }
    if (!saveOrderLedger(ledger)) {
      this.rollbackPurchaseState(snapshot);
      return false;
    }
    const persisted = await AppStorage.flush(IAP_GRANT_TIMEOUT_MS);
    if (!persisted) {
      this.rollbackPurchaseState(snapshot);
      return false;
    }
    return true;
  }

  /** 영구 권한을 「남은 유효 주문(processed − refunded)」으로 다시 계산한다(stampBoost 는 2차 후보 — 보존) */
  private recomputePurchasesFromLedger(ledger: OrderLedger): void {
    const ent = activeEntitlements(ledger);
    const p = this.ensurePurchases();
    p.adFree = ent.adFree;
    p.starterPack = ent.starterPack;
  }

  /**
   * 완료·환불 주문 대조(getCompletedOrRefundedOrders 응답) — iap-product-plan §5.5.
   *  · REFUNDED → 아직 회수하지 않은 주문만 환불 회수(우표 차감·권한 회수)
   *  · COMPLETED → 환불된 주문·이미 지급 확정된 주문은 건너뛴다. 지급 기록이 없는 주문만 재지급
   *    (기기 변경·재설치 복원 = 주문 단위 「원장 − 기지급분」 재지급).
   *  · 끝나면 lastReconciledAtIso 기록.
   */
  async reconcileOrders(orders: readonly IapCompletedOrRefundedOrder[]): Promise<ReconcileSummary> {
    const summary: ReconcileSummary = { granted: [], revoked: [], failed: [], skipped: 0 };
    for (const order of Array.isArray(orders) ? orders : []) {
      const orderId = normalizeOrderId(order?.orderId);
      const sku = typeof order?.sku === 'string' ? order.sku.trim() : '';
      const status = typeof order?.status === 'string' ? order.status.toUpperCase() : '';
      // 기록할 수 없는 orderId 는 대조에서 건너뛴다(지급·회수 부작용 없음 — skipped 로 집계)
      if (!orderId || !sku) { summary.skipped++; continue; }
      const ledger = this.getOrderLedger();
      if (status === 'REFUNDED') {
        if (ledger.refundedOrders.includes(orderId)) { summary.skipped++; continue; }
        const ok = await this.revokePurchase(orderId, sku);
        if (ok) summary.revoked.push(orderId); else summary.failed.push(orderId);
        continue;
      }
      if (status !== 'COMPLETED') { summary.skipped++; continue; }
      // 환불된 주문은 다시 지급하지 않는다 · 이미 지급 확정된 주문은 다시 지급하지 않는다(우표 무한 복제 방지)
      // isOrderGranted — processed 200건 상한 밖으로 밀린 오래된 주문도 재지급하지 않는다(PR #177 Major ②)
      if (ledger.refundedOrders.includes(orderId) || isOrderGranted(ledger, orderId)) { summary.skipped++; continue; }
      if (!getIapSku(sku)) { summary.skipped++; continue; } // 모르는 sku(2차 후보 등 — 1차 5 SKU 만 지급)
      const ok = await this.grantPurchase(sku, orderId);
      if (ok) summary.granted.push(orderId); else summary.failed.push(orderId);
    }
    const ledger = this.getOrderLedger();
    ledger.lastReconciledAtIso = new Date().toISOString();
    if (saveOrderLedger(ledger)) await AppStorage.flush(IAP_GRANT_TIMEOUT_MS);
    return summary;
  }

  exportCode(): string {
    const jsonStr = JSON.stringify(this.data);
    const bytes = new TextEncoder().encode(jsonStr);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return window.btoa(bin);
  }

  importCode(codeStr: string): ImportResult {
    const trimmed = (codeStr || '').trim();
    if (!trimmed) throw new Error('저장 코드가 비어 있습니다.');
    if (trimmed.length > 65536) throw new Error('저장 코드가 너무 큽니다.');
    const bin = window.atob(trimmed);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const jsonStr = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('올바른 저장 데이터 형식이 아닙니다.');
    }

    // Minor: 미래 버전 코드 가져오기 거부
    if (typeof parsed.version === 'number' && parsed.version > this.currentVersion) {
      throw new Error('지원하지 않는 미래 버전 코드입니다 (v' + parsed.version + ' > v' + this.currentVersion + ').');
    }

    const fromVersion = typeof parsed.version === 'number' ? parsed.version : 0;
    this.writeLockedFutureVersion = false;
    this.preloadWriteLocked = false; // 사용자가 명시적으로 가져온 코드가 우선

    // ── 저장 코드 가져오기 보안 규칙 (하크 Minor — iap-product-plan §5.1) ──
    //  ① purchases(유료 권한)는 가져온 코드로 덮어쓰지 않고 현재 기기 보유분과 OR 합집합한다
    //     (결제 권한은 코드 가져오기로 사라지지 않는다).
    //  ② 유료 우표 복제 방지 — 어느 쪽이든 구매 기록(purchases)이 있는 세이브를 가져올 때는
    //     가져온 코드의 기념 우표 잔액으로 덮지 않고 현재 기기 잔액을 유지한다.
    //     (다른 기기 코드를 반복 가져오기로 유료 우표를 불리거나 환불 회수를 우회하지 못하게.
    //      주문 원장 time_post_office_orders_v1 은 SaveData 밖의 별도 키라 importCode 가 건드리지 않는다.)
    //  ③ v8 이하의 순수 진행 데이터 코드(구매 기록 없음)는 종전과 동일하게 전체를 복원한다.
    //  ④ 주문 원장에 지급·환불 이력이 있으면(유료 우표를 산 적 있는 기기) 구매 기록이 있는 세이브로 본다 —
    //     우표 묶음만 산 사용자도 남의 코드로 잔액을 불릴 수 없게 한다.
    const merged = this.migrate(parsed);
    const currentPurchases = readPurchases(this.data);
    const incomingPurchases = readPurchases(parsed);
    // v9 세이브는 purchases 뼈대(모두 false)를 항상 들고 있어서 — 오브젝트 존재가 아니라
    // 실제로 하나라도 true 인 유료 권한이 있거나 주문 원장 이력이 있을 때만 「구매 기록이 있는 세이브」로 본다.
    // (v8 이하에서 purchases 오브젝트가 있으면 종전처럼 구매 기록으로 본다 — 호환 유지)
    const hasPurchaseRecord = hasPaidEntitlement(currentPurchases) || hasPaidEntitlement(incomingPurchases)
      || hasAnyOrderHistory(this.getOrderLedger());
    if (hasPurchaseRecord) {
      // 가져온 코드의 purchases 는 신뢰하지 않는다(공유·위조로 유료 권한 획득 차단).
      // 현재 기기 보유분만 유지, 기기 변경 복원은 주문 원장 조회로 처리.
      if (currentPurchases !== null) merged.purchases = currentPurchases as unknown as SavePurchases;
      else delete merged.purchases;
      merged.commemorativeStamps = this.data.commemorativeStamps;
    }
    this.data = merged;
    this.save();
    return { fromVersion, toVersion: this.data.version };
  }
}

/** 완료·환불 주문 대조 결과 — 지급·회수·실패한 orderId 목록 */
export interface ReconcileSummary {
  granted: string[];
  revoked: string[];
  failed: string[];
  skipped: number;
}

/** v9 purchases 기본값 — 아직 아무 유료 권한도 없다 */
export function createDefaultPurchases(): SavePurchases {
  return { adFree: false, starterPack: false, stampBoost: false };
}

/** v9 adState 기본값 — 판 종료 0회 · 전면 광고 마지막 노출 판 0 */
export function createDefaultAdState(): SaveAdState {
  return { runsFinished: 0, lastInterstitialRun: 0 };
}

/** 저장된 purchases 정제: 아는 키 3개만 불리언으로(문자열·숫자 등은 false) */
function sanitizePurchases(raw: unknown): SavePurchases {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  return {
    adFree: src.adFree === true,
    starterPack: src.starterPack === true,
    stampBoost: src.stampBoost === true,
  };
}

/** 저장된 adState 정제: 0 이상 정수만(상한 1,000,000) */
function sanitizeAdState(raw: unknown): SaveAdState {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const int = (v: unknown): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(1000000, Math.max(0, Math.floor(v))) : 0;
  return { runsFinished: int(src.runsFinished), lastInterstitialRun: int(src.lastInterstitialRun) };
}

/**
 * purchases 에 실제 유료 권한(true)이 하나라도 있는지.
 * v8 이하 세이브에서 purchases 오브젝트가 아예 있으면(값이 모두 false라도) 구매 기록으로 본다.
 */
function hasPaidEntitlement(p: Record<string, boolean> | null): boolean {
  if (p === null) return false;
  return Object.values(p).some((v) => v === true);
}

/**
 * purchases(유료 권한) 객체를 불리언 키만 골라 복사한다. 없으면 null.
 * v8 이하 세이브에서는 이 필드가 없어서 — 존재만으로도 「구매 기록이 있는 세이브」로 본다(호환).
 */
function readPurchases(raw: unknown): Record<string, boolean> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = (raw as Record<string, unknown>).purchases;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(p as Record<string, unknown>)) {
    // v9 키는 camelCase(adFree · starterPack · stampBoost) — 대문자도 허용한다
    if (/^[A-Za-z0-9_-]{1,64}$/.test(k) && typeof v === 'boolean') out[k] = v;
  }
  return out;
}


/** 도감 발견 기본값(v8): 모든 목록이 빈 배열 — 도감의 모든 항목이 미발견 상태에서 시작한다 */
export function createDefaultDiscovered(): SaveDiscovered {
  return { weapons: [], evolutions: [], passives: [], enemies: [], elites: [], bosses: [] };
}

/**
 * 저장된 도감 발견 목록 정제: 문자열 id만 허용 · 빈 값 제거 · 중복 제거.
 * 진화(evolutions) id는 GameScene이 'evo:<weaponId>' 형태로 기록하므로 콜론 접두를 허용한다
 * (허용하지 않으면 재접속 때 진화 발견 기록이 전부 탈락해 도감이 ???로 돌아간다).
 * 다른 종류는 종전대로 접두 없는 id만 허용한다.
 */
function sanitizeDiscovered(raw: unknown): SaveDiscovered {
  const out = createDefaultDiscovered();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  for (const kind of Object.keys(out) as (keyof SaveDiscovered)[]) {
    const list = src[kind];
    if (!Array.isArray(list)) continue;
    const idPattern = kind === 'evolutions'
      ? /^(?:evo:)?[a-z0-9_-]{1,64}$/
      : /^[a-z0-9_-]{1,64}$/;
    const seen = new Set<string>();
    for (const v of list) {
      if (typeof v !== 'string' || !idPattern.test(v)) continue;
      if (out[kind].length >= 512) break;
      if (seen.has(v)) continue;
      seen.add(v);
      out[kind].push(v);
    }
  }
  return out;
}

/** 저장된 영구 강화 단계 정제: 문자열 키 + 0 이상 정수만 유지 */
function sanitizeUpgrades(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (/^[a-z0-9_-]{1,64}$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
      out[k] = Math.min(10, Math.floor(v));
    }
  }
  return out;
}
