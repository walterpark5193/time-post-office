/**
 * [MODULE: src/game/Letters.ts]
 * 미배달 편지 — 수취인 지정 소포 배달로 모은 조각(fragmentsPerLetter개)으로 완성되는
 * 짧은 사연 편지 8통의 정의와 저장값 정제·기본값.
 * - 저장 스키마(v6): SaveData.letters(완성한 편지 id · 모으는 중인 조각 수).
 *   기존 세이브(v1~v5)는 SaveManager.migrate 가 기본값으로 병합한다.
 * - 수취인 이름(recipient)은 소포의 이름표·배달 HUD·화면 표시기에도 쓰인다.
 * - 개인정보·실존 인물 없이 이 게임을 위해 지어낸 사연이며, 문장 수는 한 통에 4~5문장이다.
 * - 이 파일은 DOM·엔진 수치에 의존하지 않는다(순수 데이터·정제).
 */

import type { SaveLetters } from '../config/types';

export interface LetterDef {
  /** 저장에 남는 편지 id (완성한 편지 목록) */
  id: string;
  /** 도감 표제 — 봉투 앞면에 적힌 받는 이 */
  title: string;
  /** 수취인 이름 — 수취인 지정 소포의 이름표와 HUD에 쓰인다 */
  recipient: string;
  /** 도감에서 제목 아래에 붙는 한 줄 소개 */
  blurb: string;
  /** 편지 본문 (4~5문장 + 서명, 줄바꿈은 \n\n) */
  body: string;
}

export const LETTERS: readonly LetterDef[] = [
  {
    id: 'letter_grandma',
    title: '3층 김 할머니께',
    recipient: '김 할머니',
    blurb: '402호 청년이 마침내 부친 소금 두 스푼의 답장',
    body: '할머니, 창문 앞 화분에 물을 너무 자주 주시면 선인장이 화낸다고 하던데요. ' +
      '그래도 저는 할머니가 화분마다 이름을 붙여 부르는 소리가 좋아서, 매일 아침 일찍 출근하는 척하고 계단을 내려갔습니다. ' +
      '지난달에 빌린 소금 두 스푼은 아직 갚지 못했으니, 다음에 뵈면 계란 한 판으로 대신하겠습니다. ' +
      '부디 오래오래 건강하게, 화분들 이름처럼 웃어 주세요.\n\n— 402호 청년 드림',
  },
  {
    id: 'letter_yoona',
    title: '옥탑방 윤아에게',
    recipient: '옥탑방 윤아',
    blurb: '고양이 만두의 밥그릇이 두 개가 된 사연',
    body: '윤아야, 네가 이사 간 줄 알았는데 어제 옥상에서 또 세탁기 돌리는 소리가 났어. ' +
      '고양이 만두가 밥 달라고 벽을 긁는 소리인지, 네가 야식을 데우는 소리인지 나는 아직 구분을 못 하겠다. ' +
      '어쨌든 만두는 요즘 밥그릇을 두 개 이어 붙여 놓고도 배가 고프다고 울더라. ' +
      '네가 돌아오는 날에는 냉장고에 우유를 제일 먼저 넣어 둘게. ' +
      '늦게라도 꼭 한 번 들러 줘.\n\n— 옆집 사람이',
  },
  {
    id: 'letter_stationery',
    title: '골목 문구점 사장님께',
    recipient: '문구점 사장',
    blurb: '20년을 버틴 지우개 한 개에 대한 감사장',
    body: '사장님, 초등학생 때 산 지우개가 아직도 다 닳지 않아서 드리는 말씀이 있습니다. ' +
      '그때 「이거 20년 지나도 쓸 수 있어요?」 하고 물었더니 「그럼!」 하고 씩 웃으시던 얼굴이 아직도 생각납니다. ' +
      '그 지우개로 지운 건 숙제만이 아니었던 것 같아서, 오늘은 고맙다는 말을 대신 적어 봅니다. ' +
      '가게 간판의 전구 하나가 깜빡거리던데, 다음에 지나갈 때 제가 바꿔 드리겠습니다.\n\n— 지우개를 아직 쓰는 제자',
  },
  {
    id: 'letter_guard',
    title: '야간 경비 박 씨께',
    recipient: '경비 박 씨',
    blurb: '매일 밤 우동 두 그릇에 담긴 다정한 눈치',
    body: '박 씨, 매일 밤 순찰하시면서 우리 동네 어묵집에서 우동 두 그릇을 담아 가시는 거 다 보고 있었습니다. ' +
      '하나는 본인 것, 하나는 늦게 귀가하는 사람에게 남겨 두는 거였죠? ' +
      '지난주에는 제가 그 사람이었습니다. ' +
      '그날 우동을 먹고 집에 와서 울다가 웃었습니다. ' +
      '오늘은 제가 미리 사다 놓을 테니, 어묵 국물은 아끼지 말고 잔뜩 담아 가세요.\n\n— 그 우동을 먹은 사람',
  },
  {
    id: 'letter_snack',
    title: '분식집 정 이모께',
    recipient: '정 이모',
    blurb: '「덜 맵게」가 늘 한 숟갈 더 매워지던 이유',
    body: '이모, 떡볶이를 덜 맵게 해 달라고 하면 늘 한 숟갈 더 넣으시는 거 알고 있었습니다. ' +
      '이모가 「이 정도면 안 매워」라고 하실 때, 그건 매운 게 아니라 이모 마음이 넉넉한 거더라고요. ' +
      '오늘은 저희 팀에서 제일 어린 친구가 처음으로 이모 가게에서 「매운 거 돼요」라고 말했습니다. ' +
      '다 이모 덕분입니다. ' +
      '다음에 갈 때는 제가 이모 몫까지 매운 걸로 주문할게요.\n\n— 단골 3년 차',
  },
  {
    id: 'letter_hanyang',
    title: '한양 저잣거리 떡장수 할매께',
    recipient: '떡장수 할매',
    blurb: '통금 종이 울리기 전에 전하지 못한 감사',
    body: '할매, 어제 파발길에 오르기 전에 건네주신 인절미 덕분에 밤길을 버텼습니다. ' +
      '값은 다음 장날에 치르겠다고 했는데, 그날은 통금에 걸려 성문 앞에서 돌아섰습니다. ' +
      '늦은 만큼 콩고물을 두 배로 묻혀 달라고, 이제는 제가 먼저 청하겠습니다. ' +
      '부디 그 자리에서 오래오래 떡을 쪄 주십시오.\n\n— 파발꾼 한결',
  },
  {
    id: 'letter_west',
    title: '황야 역참의 마부 샘에게',
    recipient: '마부 샘',
    blurb: '모래바람 속에서 빌린 물통 하나의 행방',
    body: '샘, 지난번 역참에서 빌린 물통은 아직 내 안장 뒤에 매달려 있어. ' +
      '황야를 건널 때마다 그 물통이 덜컹거리는 소리가, 네가 「천천히 가」 하고 말하는 것 같더라. ' +
      '다음 우편 마차가 닿으면 물통에 우물물을 가득 채워 돌려보낼게. ' +
      '그때까지 말들한테 내 안부 전해 줘.\n\n— 제시',
  },
  {
    id: 'letter_orbit',
    title: '궤도 정거장 7번 도크의 정비사에게',
    recipient: '7번 도크 정비사',
    blurb: '데이터 패킷 사이에 끼어 있던 손글씨 메모',
    body: '정비사님, 드론 날개에 붙여 주신 손글씨 메모를 오늘에야 발견했습니다. ' +
      '「이 드론은 겁이 많으니 천천히 날려 주세요」라고 적혀 있더군요. ' +
      '덕분에 저도 배달 속도를 조금 늦추는 법을 배웠습니다. ' +
      '다음 정비 때는 제가 커피를 사 가겠습니다. 무중력이라 빨대는 필수겠지만요.\n\n— 노바',
  },
];

/** 저장된 미배달 편지 기본값 */
export function createDefaultLetters(): SaveLetters {
  return { completed: [], fragments: 0 };
}

/** 아직 완성하지 않은 첫 편지 — 모두 완성했으면 null */
export function nextIncompleteLetter(completed: readonly string[]): LetterDef | null {
  for (const def of LETTERS) {
    if (!completed.includes(def.id)) return def;
  }
  return null;
}

/** 저장된 미배달 편지 정제: 정의된 편지 id만(중복 없이), 조각 수는 0 이상 목표 미만 정수 */
export function sanitizeLetters(raw: unknown, fragmentsPerLetter: number): SaveLetters {
  const out = createDefaultLetters();
  const goal = Number.isFinite(fragmentsPerLetter) ? Math.max(1, Math.floor(fragmentsPerLetter)) : 1;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  const completed = src.completed;
  if (Array.isArray(completed)) {
    for (const id of completed) {
      if (typeof id !== 'string') continue;
      if (!LETTERS.some((l) => l.id === id)) continue;
      if (out.completed.includes(id)) continue;
      if (out.completed.length >= LETTERS.length) break;
      out.completed.push(id);
    }
  }
  if (out.completed.length < LETTERS.length) {
    const f = src.fragments;
    if (typeof f === 'number' && Number.isFinite(f) && f > 0) {
      out.fragments = Math.min(goal - 1, Math.floor(f));
    }
  }
  return out;
}
