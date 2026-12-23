/**
 * [MODULE: src/ui/DeliveryJournal.ts]
 * 배달 일지 화면 — 탭 2종(최고 기록 · 업적)의 목록 DOM을 그린다.
 * - 상단 탭·하단 버튼은 index.html에 고정되어 있고, 여기서는 #journal-body 내용만 만든다.
 * - 저장 데이터(SaveData.records/achievements)만 읽는다 — 게임 수치·밸런스에 관여하지 않는다.
 * - DOM 생성은 화면 진입·탭 전환 때만 일어난다(핫패스 아님).
 */

import type { SaveData } from '../config/types';
import {
  ACHIEVEMENTS, ACHIEVEMENT_REWARD_TOTAL, buildRecordView, formatClock, formatProgress,
  type RecordView,
} from '../game/Journal';
import { CONFIG } from '../config/loadConfig';
import { orderedContracts, type MasteryDef } from '../game/Mastery';
import { STAGES } from '../game/Stages';

export type JournalTab = 'records' | 'achievements' | 'mastery';

const JOURNAL_TABS: readonly JournalTab[] = ['records', 'achievements', 'mastery'];

export function isJournalTab(value: string | undefined): value is JournalTab {
  return !!value && (JOURNAL_TABS as readonly string[]).includes(value);
}

export function renderJournal(body: HTMLElement, tab: JournalTab, data: SaveData): void {
  const view = buildRecordView(data);
  body.dataset.journalTab = tab;
  body.textContent = '';

  const intro = document.createElement('p');
  intro.className = 'codex-intro';

  const list = document.createElement('div');
  list.className = 'journal-list';

  if (tab === 'mastery') {
    const contractList = orderedContracts(CONFIG.game.characters.map((c) => c.id));
    const done = contractList.filter((d) => !!data.mastery.completed[d.id]).length;
    intro.textContent = '숙련 의뢰 ' + done + '/' + contractList.length +
      ' 완료 — 배달원마다 한 판 안에서 지켜야 하는 행동 제약입니다. 완료 보상: 칭호 · 기념 우표 +50 · 배달원 전용 영구 퍼크.';
    for (const def of contractList) {
      list.append(buildMasteryCard(def, !!data.mastery.completed[def.id],
        data.mastery.completed[def.id]));
    }
  } else if (tab === 'achievements') {
    const unlocked = ACHIEVEMENTS.filter((a) => !!data.achievements.unlocked[a.id]).length;
    intro.textContent = '업적 ' + unlocked + '/' + ACHIEVEMENTS.length +
      ' 달성 — 업적을 달성하면 해당 배달원의 기념 우표를 1회 지급합니다(합계 +' +
      ACHIEVEMENT_REWARD_TOTAL + ').';
    for (const def of ACHIEVEMENTS) {
      list.append(buildAchievementCard(def, view, !!data.achievements.unlocked[def.id],
        data.achievements.unlocked[def.id]));
    }
  } else {
    intro.textContent = '누적 ' + view.totalRuns + '판 · 배달 완료 ' + data.totalClears +
      '회 — 판이 끝날 때마다 최고 기록이 갱신됩니다.';
    list.append(buildTotalCard(view, data));
    for (const stage of STAGES) {
      list.append(buildStageCard(stage.name, stage.era, stage.id, view));
    }
  }

  body.append(intro, list);
}

/* ---------------- 숙련 의뢰 ---------------- */

/** 배달원 id → 표시 이름 (engine.json characters) */
function characterName(characterId: string): string {
  const ch = CONFIG.game.characters.find((c) => c.id === characterId);
  return ch ? ch.name : characterId;
}

/**
 * 숙련 의뢰 카드 — 배달원 · 의뢰명 · 조건 · 완료 여부 · 보상(칭호·기념 우표 +50·전용 퍼크).
 * 업적 카드와 같은 장부 모양(journal-ach)을 그대로 쓰고, class 만 mastery 로 구분한다.
 * 보상 3종은 완료/미완료 카드 모두에 보인다(완료 시 칭호에 '획득' 을 붙인다).
 */
function buildMasteryCard(def: MasteryDef, completed: boolean, completedAtIso: string | undefined): HTMLElement {
  const card = document.createElement('article');
  card.className = 'journal-card journal-ach journal-mastery' + (completed ? ' is-unlocked' : '');
  card.dataset.masteryId = def.id;

  const head = document.createElement('div');
  head.className = 'journal-ach-head';
  const medal = document.createElement('span');
  medal.className = 'journal-ach-medal';
  medal.setAttribute('aria-hidden', 'true');
  medal.textContent = completed ? '★' : '☆';
  const titles = document.createElement('div');
  titles.className = 'journal-ach-titles';
  const nameEl = document.createElement('span');
  nameEl.className = 'journal-ach-name';
  nameEl.textContent = def.name;
  const descEl = document.createElement('span');
  descEl.className = 'journal-ach-desc';
  descEl.textContent = def.cond;
  titles.append(nameEl, descEl);
  const state = document.createElement('span');
  state.className = 'journal-ach-state' + (completed ? ' is-done' : '');
  state.textContent = completed ? '달성' : '진행 중';
  head.append(medal, titles, state);

  const foot = document.createElement('div');
  foot.className = 'journal-ach-foot';
  const who = document.createElement('span');
  who.className = 'journal-mastery-who';
  who.textContent = characterName(def.characterId) + ' · ' + def.target;
  const bar = document.createElement('span');
  bar.className = 'journal-ach-bar';
  const fill = document.createElement('span');
  fill.className = 'journal-ach-fill';
  fill.style.width = completed ? '100%' : '0%';
  bar.append(fill);
  foot.append(who, bar);
  // 보상 줄 — 칭호 · 기념 우표 +50 · 배달원 전용 퍼크 (보상이 늘어난 만큼 별도 줄로 내린다)
  const rewards = document.createElement('div');
  rewards.className = 'journal-mastery-rewards';
  const titleReward = document.createElement('span');
  titleReward.className = 'journal-ach-reward journal-mastery-title';
  titleReward.textContent = '칭호 ' + (completed ? '「' + def.title + '」 획득' : '「' + def.title + '」');
  const stampReward = document.createElement('span');
  stampReward.className = 'journal-ach-reward journal-mastery-stamp';
  stampReward.textContent = '기념 우표 +' + def.rewardStamps;
  const perkReward = document.createElement('span');
  perkReward.className = 'journal-ach-reward journal-mastery-perk';
  perkReward.textContent = def.perk.label;
  rewards.append(titleReward, stampReward, perkReward);
  // P1 퀘스트 체크리스트: 조건·보상을 체크 항목으로 명시
  const checklist = document.createElement('ul');
  checklist.className = 'quest-checklist';
  const items = [
    (completed ? '☑ ' : '☐ ') + '조건: ' + def.cond,
    (completed ? '☑ ' : '☐ ') + '보상: 칭호 「' + def.title + '」 · 기념 우표 +' + def.rewardStamps,
    (completed ? '☑ ' : '☐ ') + '전용 퍼크: ' + def.perk.label,
  ];
  for (const text of items) {
    const li = document.createElement('li');
    li.textContent = text;
    checklist.appendChild(li);
  }
  card.append(head, foot, rewards, checklist);

  if (completedAtIso) {
    const at = new Date(completedAtIso);
    if (!Number.isNaN(at.getTime())) card.title = '달성: ' + at.toLocaleDateString('ko-KR');
  }
  return card;
}

/* ---------------- 최고 기록 ---------------- */

function buildCard(title: string, sub: string): { card: HTMLElement; stats: HTMLElement } {
  const card = document.createElement('section');
  card.className = 'journal-card';
  const head = document.createElement('div');
  head.className = 'journal-card-head';
  const nameEl = document.createElement('span');
  nameEl.className = 'journal-card-title';
  nameEl.textContent = title;
  const subEl = document.createElement('span');
  subEl.className = 'journal-card-sub';
  subEl.textContent = sub;
  head.append(nameEl, subEl);
  const stats = document.createElement('dl');
  stats.className = 'journal-stats';
  card.append(head, stats);
  return { card, stats };
}

function addStat(stats: HTMLElement, label: string, value: string, emphasis = false): void {
  const row = document.createElement('div');
  row.className = 'journal-stat' + (emphasis ? ' is-zero' : '');
  const dt = document.createElement('dt');
  dt.textContent = label;
  const dd = document.createElement('dd');
  dd.textContent = value;
  row.append(dt, dd);
  stats.append(row);
}

function buildTotalCard(view: RecordView, data: SaveData): HTMLElement {
  const { card, stats } = buildCard('누적 기록', '전체 근무지 합산');
  card.classList.add('is-wide');
  addStat(stats, '총 플레이 판수', view.totalRuns.toLocaleString('ko-KR') + '판');
  addStat(stats, '총 처치 수', view.totalKills.toLocaleString('ko-KR') + '체');
  addStat(stats, '긴급 배달 완료', view.totalDeliveries.toLocaleString('ko-KR') + '회');
  addStat(stats, '필드 아이템 획득', view.totalFieldItems.toLocaleString('ko-KR') + '개');
  addStat(stats, '특급 피버 발동', view.totalFevers.toLocaleString('ko-KR') + '회');
  addStat(stats, '무기 진화', view.totalEvolutions.toLocaleString('ko-KR') + '회');
  addStat(stats, '한 판 최다 처치', view.bestKills.toLocaleString('ko-KR') + '체');
  addStat(stats, '보유 기념 우표', data.commemorativeStamps.toLocaleString('ko-KR') + '개');
  return card;
}

function buildStageCard(name: string, era: string, stageId: string, view: RecordView): HTMLElement {
  const rec = view.stages[stageId];
  const { card, stats } = buildCard(name, era);
  // 기록이 없는 근무지도 항목 구성이 같게 보이도록 다섯 줄을 그대로 두고 값만 '—'로 표기한다
  addStat(stats, '클리어 횟수', rec && rec.clears > 0 ? rec.clears.toLocaleString('ko-KR') + '회' : '—', !rec || rec.clears === 0);
  addStat(stats, '최고 생존 시간', rec && rec.bestSurvivalSec > 0 ? formatClock(rec.bestSurvivalSec) : '—', !rec || rec.bestSurvivalSec === 0);
  addStat(stats, '최다 처치 수', rec && rec.bestKills > 0 ? rec.bestKills.toLocaleString('ko-KR') + '체' : '—', !rec || rec.bestKills === 0);
  addStat(stats, '최단 클리어 시간', rec && rec.bestClearSec > 0 ? formatClock(rec.bestClearSec) : '—', !rec || rec.bestClearSec === 0);
  addStat(stats, '최고 레벨', rec && rec.bestLevel > 0 ? 'Lv.' + rec.bestLevel : '—', !rec || rec.bestLevel === 0);
  return card;
}

/* ---------------- 업적 ---------------- */

function buildAchievementCard(
  def: (typeof ACHIEVEMENTS)[number],
  view: RecordView,
  unlocked: boolean,
  unlockedAtIso: string | undefined,
): HTMLElement {
  const card = document.createElement('article');
  card.className = 'journal-card journal-ach' + (unlocked ? ' is-unlocked' : '');
  card.dataset.achievementId = def.id;

  const head = document.createElement('div');
  head.className = 'journal-ach-head';
  const medal = document.createElement('span');
  medal.className = 'journal-ach-medal';
  medal.setAttribute('aria-hidden', 'true');
  medal.textContent = unlocked ? '★' : '☆';
  const titles = document.createElement('div');
  titles.className = 'journal-ach-titles';
  const nameEl = document.createElement('span');
  nameEl.className = 'journal-ach-name';
  nameEl.textContent = def.name;
  const descEl = document.createElement('span');
  descEl.className = 'journal-ach-desc';
  descEl.textContent = def.desc;
  titles.append(nameEl, descEl);
  const state = document.createElement('span');
  state.className = 'journal-ach-state' + (unlocked ? ' is-done' : '');
  state.textContent = unlocked ? '달성' : '진행 중';
  head.append(medal, titles, state);

  const foot = document.createElement('div');
  foot.className = 'journal-ach-foot';
  const pct = Math.min(100, def.target > 0 ? def.progress(view) / def.target * 100 : 0);
  const progress = document.createElement('span');
  progress.className = 'journal-ach-progress';
  progress.textContent = unlocked ? '달성 완료' : formatProgress(def, view);
  const bar = document.createElement('span');
  bar.className = 'journal-ach-bar';
  const fill = document.createElement('span');
  fill.className = 'journal-ach-fill';
  fill.style.width = pct.toFixed(1) + '%';
  bar.append(fill);
  const reward = document.createElement('span');
  reward.className = 'journal-ach-reward';
  reward.textContent = '기념 우표 +' + def.reward;
  foot.append(progress, bar, reward);
  card.append(head, foot);

  if (unlockedAtIso) {
    const at = new Date(unlockedAtIso);
    if (!Number.isNaN(at.getTime())) {
      card.title = '달성: ' + at.toLocaleDateString('ko-KR');
    }
  }
  return card;
}
