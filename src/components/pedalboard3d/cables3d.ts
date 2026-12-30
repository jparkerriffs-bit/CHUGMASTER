import * as THREE from 'three';
import type { PedalId } from '../../audio/types';
import type { SharedPbrResources } from './materialsAndTextures';
import {
  BOARD_W,
  PEDAL_COL_SPAN,
  RAIL_TOP_Y,
  type BoardSlot3D,
  type PedalModelHandle,
  getSlotLocalPosition,
} from './types';

interface PlacedInfo {
  id: PedalId;
  row: 0 | 1;
  col: number;
  x: number;
  z: number;
  width: number;
  jackY: number;
  jackZ: number;
}

/** Manages dynamic 3D right-angle TS plugs & TubeGeometry patch cables connecting pedals along both rows */
export class PedalboardCables3D {
  readonly group = new THREE.Group();
  private shared: SharedPbrResources;
  private geometries: THREE.BufferGeometry[] = [];
  private lastLayoutKey = '';

  constructor(shared: SharedPbrResources) {
    this.shared = shared;
  }

  private clear(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    for (const g of this.geometries) g.dispose();
    this.geometries = [];
  }

  private addRightAnglePlug(x: number, y: number, z: number, side: -1 | 1): THREE.Vector3 {
    // side = +1 means right side of pedal (plug points +X), -1 means left side (plug points -X)
    const barrelGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.14, 12);
    barrelGeo.rotateZ(Math.PI / 2);
    this.geometries.push(barrelGeo);
    const barrel = new THREE.Mesh(barrelGeo, this.shared.cablePlugBodyMat);
    barrel.position.set(x + side * 0.06, y, z);
    barrel.castShadow = true;
    this.group.add(barrel);

    // Pancake right-angle elbow housing directing cable toward back (-Z)
    const capGeo = new THREE.BoxGeometry(0.11, 0.11, 0.19);
    this.geometries.push(capGeo);
    const cap = new THREE.Mesh(capGeo, this.shared.chromeMat);
    cap.position.set(x + side * 0.115, y, z - 0.04);
    cap.castShadow = true;
    this.group.add(cap);

    // Strain-relief rubber boot
    const bootGeo = new THREE.CylinderGeometry(0.038, 0.045, 0.08, 10);
    bootGeo.rotateX(Math.PI / 2);
    this.geometries.push(bootGeo);
    const boot = new THREE.Mesh(bootGeo, this.shared.rubberMat);
    boot.position.set(x + side * 0.115, y, z - 0.16);
    this.group.add(boot);

    return new THREE.Vector3(x + side * 0.115, y, z - 0.19);
  }

  private addCableCurve(points: THREE.Vector3[], radius = 0.034): void {
    const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.4);
    const geo = new THREE.TubeGeometry(curve, Math.max(18, points.length * 10), radius, 8, false);
    this.geometries.push(geo);
    const mesh = new THREE.Mesh(geo, this.shared.cableJacketMat);
    mesh.castShadow = true;
    this.group.add(mesh);
  }

  rebuild(
    slots: Record<PedalId, BoardSlot3D>,
    handles: Record<PedalId, PedalModelHandle>
  ): void {
    const key = (Object.keys(slots) as PedalId[])
      .sort()
      .map((id) => `${id}:${slots[id].row},${slots[id].col}`)
      .join('|');
    if (key === this.lastLayoutKey) return;
    this.lastLayoutKey = key;

    this.clear();

    const placed: PlacedInfo[] = (Object.keys(slots) as PedalId[]).map((id) => {
      const slot = slots[id];
      const h = handles[id];
      const pos = getSlotLocalPosition(slot, PEDAL_COL_SPAN[id]);
      return {
        id,
        row: slot.row,
        col: slot.col,
        x: pos.x,
        z: pos.z,
        width: h.width,
        jackY: RAIL_TOP_Y + 0.22,
        jackZ: pos.z + h.jackOffsetZ,
      };
    });

    for (const row of [0, 1] as const) {
      const rowPedals = placed
        .filter((p) => p.row === row)
        .sort((a, b) => a.col - b.col);
      if (rowPedals.length === 0) continue;

      const railDipY = RAIL_TOP_Y + 0.05;
      const rearLoopZ = row === 0 ? -2.35 : 0.06;

      // Incoming lead from left edge of board (Guitar IN for Row 0, Amp SEND for Row 1)
      const first = rowPedals[0];
      const firstLeftOut = this.addRightAnglePlug(
        first.x - first.width / 2,
        first.jackY,
        first.jackZ,
        -1
      );
      this.addCableCurve(
        [
          new THREE.Vector3(-BOARD_W / 2 - 0.55, RAIL_TOP_Y - 0.08, first.jackZ - 0.28),
          new THREE.Vector3(-BOARD_W / 2 + 0.15, railDipY, first.jackZ - 0.34),
          new THREE.Vector3(firstLeftOut.x - 0.22, railDipY + 0.05, firstLeftOut.z - 0.14),
          firstLeftOut,
        ],
        0.04
      );

      // Inter-pedal patch cables left-to-right across the row
      for (let i = 0; i < rowPedals.length - 1; i++) {
        const a = rowPedals[i];
        const b = rowPedals[i + 1];
        const pA = this.addRightAnglePlug(a.x + a.width / 2, a.jackY, a.jackZ, 1);
        const pB = this.addRightAnglePlug(b.x - b.width / 2, b.jackY, b.jackZ, -1);

        const gap = Math.abs(pB.x - pA.x);
        const midX = (pA.x + pB.x) / 2;
        if (gap < 0.55) {
          // Tight U-loop arching smoothly over the narrow gap
          const archZ = Math.min(pA.z, pB.z) - 0.22;
          this.addCableCurve([
            pA,
            new THREE.Vector3(pA.x + 0.03, railDipY + 0.08, archZ),
            new THREE.Vector3(midX, railDipY + 0.04, archZ - 0.05),
            new THREE.Vector3(pB.x - 0.03, railDipY + 0.08, archZ),
            pB,
          ]);
        } else {
          // Longer patch run routed neatly along the rear channel
          this.addCableCurve([
            pA,
            new THREE.Vector3(pA.x + 0.12, railDipY + 0.04, pA.z - 0.22),
            new THREE.Vector3(pA.x + 0.28, railDipY, rearLoopZ),
            new THREE.Vector3(pB.x - 0.28, railDipY, rearLoopZ),
            new THREE.Vector3(pB.x - 0.12, railDipY + 0.04, pB.z - 0.22),
            pB,
          ]);
        }
      }

      // Outgoing lead to right edge of board (Amp INPUT for Row 0, Cab RETURN for Row 1)
      const last = rowPedals[rowPedals.length - 1];
      const lastRightIn = this.addRightAnglePlug(
        last.x + last.width / 2,
        last.jackY,
        last.jackZ,
        1
      );
      this.addCableCurve(
        [
          lastRightIn,
          new THREE.Vector3(lastRightIn.x + 0.22, railDipY + 0.05, lastRightIn.z - 0.14),
          new THREE.Vector3(BOARD_W / 2 - 0.15, railDipY, last.jackZ - 0.34),
          new THREE.Vector3(BOARD_W / 2 + 0.55, RAIL_TOP_Y - 0.08, last.jackZ - 0.28),
        ],
        0.04
      );
    }
  }

  dispose(): void {
    this.clear();
  }
}
