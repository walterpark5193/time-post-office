/**
 * [MODULE: src/game/ShuffleBag.ts]
 * 게임필 트릭 — 셔플 백 (레벨업 카드 가뭄 방지).
 *
 * 순수 가중치 무작위는 후보가 있어도 특정 카드가 끝까지 안 나오는 가뭄이 생긴다.
 * 가중치를 복사본 수로 바꿔 주머니에 넣고, 다 뽑을 때까지 다시 채우지 않으면
 * 모든 후보가 주기 안에 최소 가중치만큼 등장한다.
 *
 * - 풀은 레벨업마다 바뀐다(신규 무기 해금·만렙·제외). sync()가 주머니를 현재 풀에 맞춘다:
 *   사라진 카드는 제거, 새 카드는 복사본을 채워 넣는다.
 * - 같은 3장 안에서 중복이 나오지 않게, 뽑힌 카드는 그 회차 동안 옆에 둔다(호출부가 exclude로 전달).
 * - 보장 카드(민준 규칙·특급 첫 카드)는 호출부가 먼저 뽑고 consume()으로 주머니에서 1장 뺀다.
 * 판정·밸런스 수치는 건드리지 않는다 — 등장 순서의 분산만 줄인다.
 */
export class ShuffleBag {
  private bag: string[] = [];
  private copies = new Map<string, number>();

  clear(): void {
    this.bag.length = 0;
    this.copies.clear();
  }

  /** 현재 후보 풀(id → 복사본 수)에 주머니를 맞춘다. 가중치가 바뀌면 복사본 수도 갱신한다. */
  sync(pool: ReadonlyMap<string, number>): void {
    // 사라진 카드 제거
    if (this.bag.length > 0) this.bag = this.bag.filter((id) => pool.has(id));
    for (const id of [...this.copies.keys()]) {
      if (!pool.has(id)) this.copies.delete(id);
    }
    // 새 카드·가중치 변경 반영: 부족한 복사본만 채운다 (이미 뽑힌 만큼은 가뭄 방지 주기 유지)
    for (const [id, want] of pool) {
      const prev = this.copies.get(id);
      if (prev === undefined) {
        for (let i = 0; i < want; i++) this.bag.push(id);
        this.copies.set(id, want);
      } else if (want > prev) {
        for (let i = 0; i < want - prev; i++) this.bag.push(id);
        this.copies.set(id, want);
      } else if (want < prev) {
        this.copies.set(id, want);
      }
    }
  }

  /** 보장 카드 등 외부에서 뽑힌 카드 1장을 주머니에서 뺀다 (없으면 무시). */
  consume(id: string): void {
    const idx = this.bag.indexOf(id);
    if (idx >= 0) this.bag.splice(idx, 1);
  }

  /**
   * 주머니에서 1장 뽑는다. exclude(이미 표시 중인 카드)는 이번 회차에서 건너뛰고
   * 주머니에 남긴다. 뽑을 게 없으면 현재 풀로 다시 채워서 뽑는다.
   * 풀 자체가 비었거나 전부 exclude면 null.
   */
  draw(pool: ReadonlyMap<string, number>, exclude: ReadonlySet<string>, rand: () => number): string | null {
    this.sync(pool);
    let eligible: number[] = [];
    for (let i = 0; i < this.bag.length; i++) {
      if (!exclude.has(this.bag[i])) eligible.push(i);
    }
    if (eligible.length === 0) {
      // 주머니가 비었거나 남은 게 전부 표시 중 — 새 주기로 다시 채운다
      this.bag.length = 0;
      for (const [id, n] of pool) {
        if (exclude.has(id)) continue;
        for (let i = 0; i < n; i++) this.bag.push(id);
      }
      if (this.bag.length === 0) return null;
      eligible = this.bag.map((_, i) => i);
    }
    const pick = eligible[Math.min(eligible.length - 1, (rand() * eligible.length) | 0)];
    const id = this.bag[pick];
    this.bag.splice(pick, 1);
    return id;
  }

  get size(): number { return this.bag.length; }
}
