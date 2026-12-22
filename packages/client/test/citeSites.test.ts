// Chantier d'un bâtiment de dalle de la Cité des Anciens (render/entities/citeSites.ts) : appelé au milieu du dessin de
// la Cité, il ne doit rien changer à ce qui sert ensuite à la dessiner.
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { drawCiteSite } from "../src/render/entities/citeSites.ts";
import { tmpQ, UP } from "../src/render/entities/common.ts";

describe("chantier sur une dalle de la Cité", () => {
  it("ne fait pas tourner la Cité posée dans un autre sens que celui du départ", () => {
    const bars: THREE.Matrix4[] = [];
    const sites: THREE.Quaternion[] = [];
    const e = {
      modViews: new Map([[7, { mods: [], job: 0, sites: [{ slot: 0, kind: 4, done: 0.4 }] }]]),
      sites: { drawModel: (...a: unknown[]) => sites.push((a[7] as THREE.Quaternion).clone()) },
      siteBars: { setMatrixAt: (_: number, m: THREE.Matrix4) => bars.push(m.clone()), setColorAt: () => {} },
      pxWorld: 0.02,
    };
    const ctx = { siteBars: 0 };
    // la Cité s'est reposée tournée : son orientation est prête dans la variable partagée du dessin
    const facing = 2.5;
    const want = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2 - facing);
    tmpQ.copy(want);
    drawCiteSite(e as never, ctx as never, 7, 50, 60, facing, 0, { scale: 2 } as never, new THREE.Color(1, 0, 0));
    expect(sites.length, "le bâtiment se monte").toBe(1);
    expect(ctx.siteBars, "avec sa barre").toBe(2);
    expect(tmpQ.angleTo(want), "la Cité garde son orientation").toBeCloseTo(0, 5);
    // la barre, elle, reste droite
    const q = new THREE.Quaternion();
    for (const m of bars) {
      m.decompose(new THREE.Vector3(), q, new THREE.Vector3());
      expect(q.angleTo(new THREE.Quaternion())).toBeCloseTo(0, 5);
    }
  });
});
