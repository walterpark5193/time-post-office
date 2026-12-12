/* =========================================================================
   [MODULE: src/render/PoseAnim.ts]
   포즈 선택 전용 타이머 — 렌더 계층 전용이며 시뮬레이션·밸런스 값은 건드리지 않는다.
   - 캐릭터: 피격 직후 Pose4 > 공격(무기 발사) 직후 Pose3 > 이동 중 Pose1/Pose2 교대(180ms) > 대기 Pose1
     공격 포즈는 최소 재발동 간격(0.6초)을 두어, 후반 연사에서도 공격 포즈가 화면 시간의 25%(150/600)를
     넘지 않게 한다 (리뷰 Major 1: 발사마다 150ms 재충전 시 후반 60~68% 차지).
   - 적: 이동 중 기본/이동 교대(250ms). 개체 인덱스로 위상을 분산해 일제히 바뀌지 않게 한다.
     보스·엘리트도 같은 규칙을 쓴다 (적은 포즈 2종뿐이라 공격·피격 포즈가 없다).
   - 프레임마다 객체·문자열 할당 없음: 숫자 상수와 누적 시간만 사용한다.
   ========================================================================= */

/** 아틀라스 포즈 인덱스 (atlas-v2.json 프레임 테이블의 열) */
export const ART_POSE = { IDLE: 0, MOVE: 1, ATTACK: 2, HIT: 3, COUNT: 4 } as const;

const ATTACK_HOLD_SEC = 0.15;      // 무기 발사 직후 Pose3 유지
const ATTACK_MIN_INTERVAL_SEC = 0.6; // 공격 포즈 최소 재발동 간격 (진행 중이거나 이 간격 내 재발사는 무시)
const HIT_HOLD_SEC = 0.16;         // 피격 직후 Pose4 유지
const PLAYER_MOVE_ALT_SEC = 0.18;  // 캐릭터 이동 포즈 교대 주기
const ENEMY_MOVE_ALT_SEC = 0.25;   // 적 기본/이동 포즈 교대 주기
const ENEMY_PHASE_STEP_SEC = 0.037; // 개체 인덱스별 위상 오프셋 (약 250ms 주기의 1/7)
const PHASE_WRAP_SEC = 3600;       // 누적 시간 float 정밀도 유지용 랩

export class PoseAnim {
  private attackLeft = 0;
  private attackCooldown = 0;
  private hitLeft = 0;
  private phaseSec = 0;

  /** 고정 스텝 dt로 타이머·위상만 진행한다 (게임 상태·수치에 영향 없음) */
  update(dt: number): void {
    this.phaseSec += dt;
    if (this.phaseSec >= PHASE_WRAP_SEC) this.phaseSec -= PHASE_WRAP_SEC;
    if (this.attackLeft > 0) {
      this.attackLeft -= dt;
      if (this.attackLeft < 0) this.attackLeft = 0;
    }
    if (this.attackCooldown > 0) {
      this.attackCooldown -= dt;
      if (this.attackCooldown < 0) this.attackCooldown = 0;
    }
    if (this.hitLeft > 0) {
      this.hitLeft -= dt;
      if (this.hitLeft < 0) this.hitLeft = 0;
    }
  }

  /** 무기 발사 시점 (렌더 전용) — 공격 포즈 진행 중이거나 최소 간격 내면 무시 */
  noteAttack(): void {
    if (this.attackLeft > 0 || this.attackCooldown > 0) return;
    this.attackLeft = ATTACK_HOLD_SEC;
    this.attackCooldown = ATTACK_MIN_INTERVAL_SEC;
  }

  /** 피격 시점 (렌더 전용) */
  noteHit(): void {
    this.hitLeft = HIT_HOLD_SEC;
  }

  /** 피격 포즈(Pose4) 표시 중인지 — 이 구간은 i-frame 깜빡임으로 숨기지 않는다 (피격 피드백 보장) */
  hitActive(): boolean {
    return this.hitLeft > 0;
  }

  /** 캐릭터 포즈: 피격 > 공격 > 이동 교대 > 대기 */
  player(moving: boolean): number {
    if (this.hitLeft > 0) return ART_POSE.HIT;
    if (this.attackLeft > 0) return ART_POSE.ATTACK;
    if (moving) return (((this.phaseSec / PLAYER_MOVE_ALT_SEC) | 0) & 1) === 1 ? ART_POSE.MOVE : ART_POSE.IDLE;
    return ART_POSE.IDLE;
  }

  /** 적 포즈: 정지 시 기본, 이동 중 기본/이동 교대 (인덱스 위상 분산) */
  enemy(index: number, moving: boolean): number {
    if (!moving) return ART_POSE.IDLE;
    const t = this.phaseSec + index * ENEMY_PHASE_STEP_SEC;
    return (((t / ENEMY_MOVE_ALT_SEC) | 0) & 1) === 1 ? ART_POSE.MOVE : ART_POSE.IDLE;
  }
}
