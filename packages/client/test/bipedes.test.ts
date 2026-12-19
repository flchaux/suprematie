// Bipèdes plus vivants (render/bipedPose.ts, render/bipedRig.ts) : torse à contre-temps des hanches, bras en opposition
// des jambes, pied à plat en appui qui se décolle par le talon, recul du buste qui revient à zéro, tête bornée ; modèles :
// chevilles, bras et tête des bipèdes.
import { describe, it, expect } from "vitest";
import * as THREE from "three/webgpu";
import { buildModel, parseCond } from "../src/models/generator.ts";
import { legAngles, type LegAngles } from "../src/render/gait.ts";
import { legMatrix } from "../src/render/legChain.ts";
import { anklePeel, ARM_AIMED, armSwing, bipedPose, headStep, HEAD_MAX, KICK_RISE, KICK_TIME, newBipedPose, pelvisTwist, torsoKick, torsoTwist } from "../src/render/bipedPose.ts";
import { BIPED_POSE, bipedFrame, bipedRig, ROLE_ARM_D, ROLE_ARM_G, ROLE_HEAD, ROLE_UPPER, UPPER, upperMatrix } from "../src/render/bipedRig.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";

const base = (name: string): string => parseCond(name)?.base ?? name;
const phases = Array.from({ length: 48 }, (_, i) => (i / 48) * 2 * Math.PI + 0.01);
/** Bipèdes des Industriels (dont ceux de assets/models/anciens.ts) : chevilles et tête ; bras pivotants quand ils sont séparables. */
const BIPEDS = ["commander", "line_robot", "shock_robot", "commando", "minigun_robot", "colossus", "disruptor"];
const ARMED = ["commander", "line_robot", "shock_robot", "minigun_robot", "colossus"];

describe("torse, bras et pied au rythme du pas", () => {
  it("le torse tourne à contre-temps des hanches", () => {
    let n = 0;
    for (const p of phases) {
      const hip = legAngles(p, 1, 1, { hip: 0, knee: 0 }).hip;
      if (Math.abs(hip) < 1e-3) continue;
      // bassin du côté du pied en arrière, torse en sens inverse
      expect(Math.sign(pelvisTwist(p, 1))).toBe(Math.sign(hip));
      expect(Math.sign(torsoTwist(p, 1))).toBe(-Math.sign(hip));
      n++;
    }
    expect(n).toBeGreaterThan(40);
    // au repos, rien
    expect(torsoTwist(1.2, 0)).toBeCloseTo(0);
  });

  it("chaque bras se balance en opposition de la jambe du même côté", () => {
    for (const p of phases) {
      for (const side of [1, 2]) {
        const hip = legAngles(p, side, 1, { hip: 0, knee: 0 }).hip;
        if (Math.abs(hip) < 1e-3) continue;
        expect(Math.sign(armSwing(p, side, 1))).toBe(-Math.sign(hip));
      }
      // les deux bras en sens contraire
      expect(armSwing(p, 1, 1)).toBeCloseTo(-armSwing(p, 2, 1));
    }
  });

  it("le pied reste à plat pendant l'appui, se décolle par le talon puis lève la pointe avant la pose", () => {
    let heel = 0, toe = 0;
    for (const p of phases) {
      const a = anklePeel(p, 1, 1);
      if (Math.cos(p) >= 0) expect(a).toBe(0);
      else if (Math.sin(p) > 0.05) {
        // début du retour (hanche encore en arrière) : talon levé (angle positif)
        expect(a).toBeGreaterThan(0);
        heel = Math.max(heel, a);
      } else if (Math.sin(p) < -0.05) {
        expect(a).toBeLessThan(0);
        toe = Math.min(toe, a);
      }
    }
    expect(heel).toBeGreaterThan(0.3);
    expect(toe).toBeLessThan(-0.1);
    // continu au lever et à la pose du pied
    expect(Math.abs(anklePeel(Math.PI / 2 + 1e-3, 1, 1))).toBeLessThan(1e-4);
    expect(Math.abs(anklePeel(-Math.PI / 2 - 1e-3, 1, 1))).toBeLessThan(1e-4);
    // la jambe « _g » a un demi-pas de décalage
    expect(anklePeel(2, 2, 1)).toBeCloseTo(anklePeel(2 + Math.PI, 1, 1));
  });

  it("le recul du buste part au tir et revient à zéro", () => {
    expect(torsoKick(-0.1)).toBe(0);
    expect(torsoKick(0)).toBe(0);
    expect(torsoKick(KICK_RISE)).toBeCloseTo(1);
    for (let t = 0; t < KICK_TIME; t += 0.01) expect(Math.abs(torsoKick(t))).toBeLessThanOrEqual(1);
    expect(Math.abs(torsoKick(KICK_TIME - 1e-4))).toBeLessThan(1e-6);
    expect(torsoKick(KICK_TIME)).toBe(0);
    expect(torsoKick(5)).toBe(0);
    // dépassement amorti, petit
    let low = 0;
    for (let t = KICK_RISE; t < KICK_TIME; t += 0.005) low = Math.min(low, torsoKick(t));
    expect(low).toBeLessThan(0);
    expect(low).toBeGreaterThan(-0.25);
    // et la matrice du haut du corps revient exactement à l'identité (pas, respiration et ajustement nuls)
    const rig = bipedRig(buildModel(UNIT_MODELS.line_robot))!;
    const pose = bipedPose(newBipedPose(), 0, 0, KICK_RISE, 1);
    pose.yaw = pose.roll = pose.lift = 0;
    const kicked = upperMatrix(new THREE.Matrix4(), rig, pose, 0.7, 1);
    expect(kicked.equals(new THREE.Matrix4())).toBe(false);
    const after = bipedPose(newBipedPose(), 0, 0, KICK_TIME + 0.1, 1);
    after.yaw = after.roll = after.lift = 0;
    const m = upperMatrix(new THREE.Matrix4(), rig, after, 0.7, 1);
    m.elements.forEach((v, i) => expect(v).toBeCloseTo(new THREE.Matrix4().elements[i], 9));
  });

  it("un robot tient ses bras en marche et ne bouge pas à l'arrêt", () => {
    // en marche : au plus un dixième de l'ancien balancement (0,5 rad), aucun quand il vise
    let swing = 0;
    for (let p = 0; p < 2 * Math.PI; p += 0.1) swing = Math.max(swing, Math.abs(armSwing(p, 1, 1)));
    expect(swing).toBeGreaterThan(0);
    expect(swing).toBeLessThanOrEqual(0.05 + 1e-9);
    expect(bipedPose(newBipedPose(), 1.2, 1, -1, ARM_AIMED).armD).toBeCloseTo(0, 12);
    // à l'arrêt, sans tir ni visée : haut du corps, bras et tête immobiles, quel que soit le moment
    const rig = bipedRig(buildModel(UNIT_MODELS.line_robot))!;
    const anim = {};
    for (let i = 0; i < 200; i++) {
      bipedFrame(rig, anim, 0, 0, 99, 0, 0, 0.05, 1);
      expect(BIPED_POSE.armD).toBeCloseTo(0, 12);
      expect(BIPED_POSE.armG).toBeCloseTo(0, 12);
      expect(BIPED_POSE.head).toBeCloseTo(0, 12);
      UPPER.elements.forEach((v, k) => expect(v).toBeCloseTo(new THREE.Matrix4().elements[k], 12));
    }
  });

  it("la tête rattrape la visée à vitesse bornée, sans dépasser son écart au plus", () => {
    let h = 0;
    h = headStep(h, 3, 0.016);
    expect(h).toBeGreaterThan(0);
    expect(h).toBeLessThan(0.2);
    for (let i = 0; i < 200; i++) h = headStep(h, 3, 0.016);
    expect(h).toBeCloseTo(HEAD_MAX);
    // en pause (dt nul), elle ne bouge pas
    expect(headStep(0.3, -1, 0)).toBe(0.3);
  });
});

describe("modèles des bipèdes", () => {
  it("chaque bipède a ses chevilles, sa tête et, s'ils sont séparables, ses bras", () => {
    for (const key of BIPEDS) {
      const built = buildModel(UNIT_MODELS[key]);
      const names = built.pivots.map((p) => base(p.name));
      for (const n of ["cheville_d", "cheville_g", "tete"]) expect(names, `${key} ${n}`).toContain(n);
      const rig = bipedRig(built);
      expect(rig, key).toBeTruthy();
      const role = (n: string) => rig!.roles[names.indexOf(n)];
      expect(role("tete"), key).toBe(ROLE_HEAD);
      expect(role(names.includes("torse") ? "torse" : "tourelle"), key).toBe(ROLE_UPPER);
      if (ARMED.includes(key)) {
        expect(role("bras_d"), key).toBe(ROLE_ARM_D);
        expect(role("bras_g"), key).toBe(ROLE_ARM_G);
      }
      // les jambes ne bougent pas avec le haut du corps
      for (const n of ["jambe_d", "genou_d", "cheville_d"]) expect(role(n), `${key} ${n}`).toBe(0);
    }
    // ni les quadrupèdes ni les pattes écartées ne sont des bipèdes
    for (const key of ["mastiff", "assault_walker", "spider", "mastodon"]) expect(bipedRig(buildModel(UNIT_MODELS[key])), key).toBeNull();
  });

  it("le pied du bipède reste à plat pendant l'appui, son talon se lève au début du retour", () => {
    const up = new THREE.Vector3();
    const fwd = new THREE.Vector3();
    for (const key of BIPEDS) {
      const built = buildModel(UNIT_MODELS[key]);
      const at = (n: string) => built.pivots.find((p) => base(p.name) === n)!.origin;
      const m = new THREE.Matrix4();
      let lifted = 0;
      for (const p of phases) {
        const a: LegAngles = legAngles(p, 1, 1, { hip: 0, knee: 0 });
        a.ankle = anklePeel(p, 1, 1);
        legMatrix(m, at("cheville_d"), at("jambe_d"), at("genou_d"), a, 1);
        up.set(0, 1, 0).transformDirection(m);
        fwd.set(0, 0, 1).transformDirection(m);
        if (Math.cos(p) >= 0) expect(up.y, `${key} ${p}`).toBeCloseTo(1, 9);
        // talon levé : la pointe du pied (avant) descend par rapport au talon
        else if (Math.sin(p) > 0.3 && Math.cos(p) < -0.3) {
          expect(fwd.y, `${key} ${p}`).toBeLessThan(-0.05);
          lifted++;
        }
      }
      expect(lifted, key).toBeGreaterThan(3);
    }
  });
});
