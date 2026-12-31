import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Vector3 } from 'three';
import { createServer } from 'vite';
import { geometryBytes } from './review-vrm.mjs';
import { sticksIntersect } from './review-stick-mesh.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

async function loadBody(id, api) {
  assert(typeof id === 'string' && /^[a-z0-9-]+$/.test(id), 'Expected a catalog ID');
  const entry = JSON.parse(readFileSync(resolve(root, 'public/characters', id + '-provenance.json')));
  assert.equal(entry.file, id + '.vrm');
  const bytes = readFileSync(resolve(root, 'public/characters', entry.file));
  assert.equal(bytes.length, entry.bytes);
  const hash = createHash('sha256').update(bytes).digest('hex');
  assert.equal(hash, entry.sha256);
  const file = new File([geometryBytes(bytes)], entry.file);
  const { vrm: model } = await api.importer.loadLocalVRM(file);
  const rig = new api.shared.SharedHumanoidRigAdapter(new api.vrm.VRMHumanoidRigAdapter(model, 'review-' + id));
  const hands = ['leftHand', 'rightHand'].map(name => model.humanoid.getRawBoneNode(name));
  return { id, hash, rig, hands };
}

// Mirror the unedited Studio kit. Build the real response bindings so a
// following stroke includes any residual cymbal tilt from the last impact.
function cymbalTracks(plan, appearance, api) {
  assert(appearance?.preset === 'studio', 'Select the Studio kit for shared review');
  const visuals = new Map(appearance.pieces.map(p => [p.id, p.settings]));
  const { models, bodies, contacts, response, cymbal, types } = api;
  const mounts = [];
  for (const piece of plan.kit) {
    if (models.canonicalPieceId(piece.id) !== piece.id) continue;
    const settings = visuals.get(piece.id);
    assert(settings?.source === 'procedural', 'Expected a procedural Studio piece ' + piece.id);
    const item = bodies.createMeasuredInstrumentBody(piece, settings, 'studio', plan.kit);
    try {
      const binding = response.bindHitResponse(item.root, piece.position, false, piece);
      if (!binding.mounted) continue;
      const events = contacts.contactFeedbackEvents(plan, piece.id);
      const track = response.createContactResponseTrack(events, types.pieceInstrument(piece), piece, plan.hihatMotion, plan.hits);
      mounts.push({ contacts: events, response: binding, responseTrack: track });
    } finally {
      models.disposeModel(item.root);
    }
  }
  return cymbal.cymbalContacts(plan, mounts);
}

function motion(at, { source, start, end, limb }) {
  const first = Math.floor(start * 30), last = Math.ceil(end * 30);
  const intervals = Math.ceil((end - start) * 960);
  const peak = (n, time) => {
    let old = at(time(0))[limb], maximum = 0;
    for (let i = 1; i <= n; i++) {
      const wrist = at(time(i))[limb];
      maximum = Math.max(maximum, wrist.distanceTo(old));
      old = wrist;
    }
    return maximum;
  };
  const dt = (end - start) / intervals;
  return {
    source, limb, start, end,
    peakMps: peak(intervals, i => i === intervals ? end : start + i * dt) / dt,
    maxFrameStepMm: peak(last - first, i => (first + i) / 30) * 1000,
  };
}

// Apply the archived planner poses through the same current adapter for
// both engines. No fitted mode, user corrections or alternative kit meshes.
function measure(api, bodies, player, plan, setup, events, times) {
  const { hitResponse, calibration, profile, motionMode } = setup;
  assert(motionMode === 'shared' && calibration && hitResponse, 'Shared review needs a shared Studio save');
  const strength = hitResponse.enabled ? hitResponse.strength : 0;
  const tracks = cymbalTracks(plan, setup.appearance, api);
  return bodies.map(({ id, hash, rig, hands }) => {
    // Compare the same serialized profile that crosses the WASM boundary.
    const measured = rig.setCalibration(calibration, plan.kit);
    assert.deepEqual(JSON.parse(JSON.stringify(measured)), profile, 'Reference profile changed');
    function at(t) {
      const follow = p => api.cymbal.followCymbal(p, tracks, t, strength);
      rig.applyAt(player.evaluate_rig_at(t), plan, t, follow, api.gestures.performerGesture(plan, t));
      return hands.map(node => {
        const wrist = node.getWorldPosition(new Vector3());
        assert(wrist.toArray().every(Number.isFinite), 'Nonfinite mapped wrist');
        return wrist;
      });
    }
    const probes = times.map(t => {
      assert(Number.isFinite(t) && t >= -plan.preRoll && t <= plan.duration + plan.tail, 'Probe outside song clock');
      const wrists = at(t).map(p => p.toArray());
      return { time: t, wrists, crossing: sticksIntersect(rig.root) };
    });
    return { id, hash, probes, transfers: events.map(e => motion(at, e)) };
  });
}

export async function openSharedReview(ids) {
  assert(Array.isArray(ids) && ids.length && ids.length === new Set(ids).size, 'Expected unique model IDs');
  const vite = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom',
    cacheDir: resolve(tmpdir(), 'drum-vrm-transfer-' + process.pid),
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const bodies = [];
  const close = async () => {
    for (const body of bodies) body.rig.dispose();
    await vite.close();
  };
  try {
    const sources = { importer: 'vrm-import', vrm: 'rig-vrm', shared: 'rig-shared', models: 'model-procedural',
      bodies: 'instrument-body', contacts: 'contact-events', cymbal: 'cymbal-contact',
      response: 'hit-response', types: 'types', gestures: 'performer-gesture' };
    const api = {};
    for (const [key, name] of Object.entries(sources)) api[key] = await vite.ssrLoadModule('/src/' + name + '.ts');
    for (const id of ids) bodies.push(await loadBody(id, api));
    return { measure: (...args) => measure(api, bodies, ...args), close };
  } catch (error) {
    await close();
    throw error;
  }
}
