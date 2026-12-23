/* =========================================================================
   [MODULE: src/core/SpatialGrid.ts]
   128px 셀 균일 공간 해시 그리드 (Zero-Allocation Intrusive Linked List — engine.json grid.cellSize)
   ========================================================================= */
export class SpatialGrid {
  readonly cellShift: number;
  private readonly tableSize: number;
  private readonly tableMask: number;
  readonly bucketHead: Int16Array;
  private readonly bucketStamp: Uint32Array;
  readonly nextNode: Int16Array;
  readonly entityCellX: Int32Array;
  readonly entityCellY: Int32Array;
  private frameStamp: number;
  private readonly insertedStamp: Uint32Array;
  constructor(maxEntities: number, cellShift: number, tableSize: number) {
    this.cellShift = cellShift;
    this.tableSize = tableSize;
    this.tableMask = tableSize - 1;
    this.bucketHead = new Int16Array(tableSize);
    this.bucketStamp = new Uint32Array(tableSize);
    this.nextNode = new Int16Array(maxEntities);
    this.entityCellX = new Int32Array(maxEntities);
    this.entityCellY = new Int32Array(maxEntities);
    this.frameStamp = 1;
    this.insertedStamp = new Uint32Array(maxEntities);
  }

  clear() {
    this.frameStamp++;
    if (this.frameStamp === 0xffffffff) {
      this.bucketStamp.fill(0);
      this.frameStamp = 1;
    }
  }

  insert(idx: number, x: number, y: number): void {
    if (idx < 0 || idx >= this.nextNode.length) return;
    if (this.insertedStamp[idx] === this.frameStamp) return; // 같은 프레임 중복 insert 무시 (자기 순환 방지)
    this.insertedStamp[idx] = this.frameStamp;
    const cx = Math.floor(x) >> this.cellShift;
    const cy = Math.floor(y) >> this.cellShift;
    this.entityCellX[idx] = cx;
    this.entityCellY[idx] = cy;

    const h = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & this.tableMask;
    if (this.bucketStamp[h] !== this.frameStamp) {
      this.bucketStamp[h] = this.frameStamp;
      this.nextNode[idx] = -1;
      this.bucketHead[h] = idx;
    } else {
      this.nextNode[idx] = this.bucketHead[h];
      this.bucketHead[h] = idx;
    }
  }

  getHead(cx: number, cy: number): number {
    const h = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & this.tableMask;
    if (this.bucketStamp[h] !== this.frameStamp) return -1;
    return this.bucketHead[h];
  }
}
