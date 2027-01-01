import { singleMidi } from './midi-file';
import { mountLanguageControl } from './language-control';
import { analyseRecording } from './recording-analysis';
import { tempoTime, validTempo, tempoFrames, tempoDuration } from './tempo-sync';
import { mountStrokeReview } from './stroke-review';
import { losesAccents } from './correction-panel';
import { applyDrumEdits, serializeDrumPart } from './drum-part';
import { mountArrival } from './bookmark-arrival';
import { mcpEnabled, mountStudioLink } from './studio-link';
import { takeBookmark, convertBookmark } from './score-bookmark';
import { takeVideoChoice } from './song-start';
import { matchingVideo } from './song-matches';
import { mountCamera } from './camera-editor';
import { rememberPortrait } from './character-thumbnail';
import { createHelp } from './ui-help';
import { materialAppearanceLabel } from './material-appearance';
import { characterFiles, chooseCharacterFile, prepareCharacterFile } from './character-files';
import { orderHubPresets, hubFileMatches, loadBundledFile, loadHubFile, prepareHubFile, readHubPresets, removeHubFile, saveHubFile, type HubPreset } from './character-library';
import { mountCharacterLibrary } from './ui-character-library';
import { copyVRMDefault, InvalidCharacterDefault, readCharacterDefault, startupCharacter, writeCharacterDefault, type CharacterDefault } from './character-default';
import { rememberFBXSetup } from './fbx-preferences';
import { setupFBX } from './fbx-setup';
import { FBXHumanoidRigAdapter } from './fbx-rig';
import { loadLocalFBX, type LoadedFBX } from './fbx-import';
import { FBX_MATERIAL_MODES, imageKey, type FBXConfig } from './fbx-config';
import type { HumanoidRigAdapter } from './rig-humanoid';
import { SharedHumanoidRigAdapter } from './rig-shared';
import { NATIVE_REFERENCE_SEAT } from './kit-default';
import type { LocalCharacterPreset } from './local-character-presets';
import { reviewCheckpoints } from './review-checkpoints';
import {msg, raw, bindText, boundText, bindAttribute, bindStaticTranslations, joinMessages, translate} from './i18n';
import {diagnosticTitle, engineMessage} from './engine-messages';
import './style.css';
import './camera.css';
import './viewing-player.css';
import { mountViewingPlayer } from './viewing-player';
import { NotificationStore } from './notification-store';
import { NotificationFeedback } from './notification-feedback';
import { mountNotifications } from './notifications';
import { studioTemplate, mountStudioChrome } from './studio-template';
import { prepareAutomaticFit, fittedCalibration, layoutViolationMessage, losesAllHandHits } from './automatic-fit';
import { DrumTimeline, createTimelineNotes } from './timeline';
import { arrangementOf, nearestNoteGroup, noteSources, withArrangementEdit, type Arrangement } from './arrangement';
import { DrumScene, type CameraView } from './scene';
import { setButtonIcon } from './icons';
import { NativeHumanoidRigAdapter, type HumanoidCalibration } from './rig-humanoid';
import { moveKitTarget } from './kit-calibration';
import { compareHardware, type HardwareReview } from './hardware-review';
import { renderHardwareReport } from './hardware-report';
import { HardwareHistory, layoutDeltas, prepareHardwareChange, type HardwareSnapshot, type LayoutDelta } from './hardware-change';
import { kitHardwarePreset, mountFit, type MountFit, type KitHardwarePresetId } from './kit-layout-presets';
import { VRMHumanoidRigAdapter } from './rig-vrm';
import { loadLocalVRM, type VRMInspection } from './vrm-import';
import { CHARACTER_PRESETS, LANDING_CHARACTER, characterAssetUrl, type CharacterPreset } from './character-presets';
import { VRMUtils } from '@pixiv/three-vrm';
import type { KitPresetId } from './model-procedural';
import { EngineClient } from './engine';
import type { OpeningPlayback } from './opening-playback';
import { preparePerformanceInSetup } from './preparation';
import { scoreUrl, videoId } from './landing-links';
import { prepareAnalysisPreview } from './recording-analysis';
import { loadCatalog, loadCatalogMidi, loadCatalogMotion, matchSong, type LinkedSong } from './song-catalog';
import { lookupTiming, validatedTiming } from './sync-library';
import { getLocalSong, matchesSandman, sandman, songTiming } from './local-song';
import { mountYouTube } from './studio-youtube';
import { createPlaybackContext, StudioTransport } from './studio-transport';
import { bindTrack, StudioStage } from './studio-stage';
import { clockText, outputAtSong, songAtOutput, SAMPLE_RATE } from './studio-time';
import { importGuidance } from './import-guidance';
import { automaticImportSelection, mappingLabel } from './automatic-mapping';
import { fileReference, missingProjectAssets, parseProject, projectDownload, projectEngineHash, projectMotionMode, MAX_PROJECT_BYTES, type DrumProject, type ProjectAsset, type MotionMode } from './project';
import { createReviewSnapshot, reviewDiagnostics, reviewOrder, reviewTimes, summarizePoseReview, summarizeProxyReview, type PoseReview } from './performance-review';
import { wavEnding, validEnding, restoreEnding } from './ending';
import { suggestWavOffset } from './wav-tempo';
import { loadLocalWav, alignWavToPlan, type LocalWav, type WavAlignmentInfo } from './wav';
import { SynthesisClient } from './synthesis';
import type { SpacePreset } from './studio-environment';
import { probeExport, exportVideo } from './export';
import { DEMO_CATALOG, loadDemo, type DemoId } from './demo-catalog';
import { MAX_FILE_BYTES, PRE_ROLL, outputDuration, type PerformancePlan, type MidiInfo, type PieceId, type KitPiece, type KitFitProposal, type PoseInspection, type RigProfile, type Vec3 } from './types';

const incomingPart = takeBookmark(new URL(location.href),url=>history.replaceState(history.state,'',url));
const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = studioTemplate;
bindStaticTranslations(app);
mountStudioChrome(app);
const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
if (description) bindAttribute(description, 'content', msg('Turn drum MIDI into 3D performances and videos. Files stay in your browser.', '드럼 MIDI를 3D 연주와 영상으로. 파일은 브라우저에서만 처리됩니다.'));
function uiOption(text: string, value: string) { const option = new Option('', value); bindText(option, text); return option; }

function uiError(error: unknown) { return engineMessage(error instanceof Error ? error.message : String(error)); }
const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
setButtonIcon(get('reset'), 'reset');
setButtonIcon(get('play'), 'play');
setButtonIcon(get('close-panel'), 'close');
for (const id of ['upload', 'start-upload']) setButtonIcon(get(id), 'upload', msg('Import MIDI…', 'MIDI 불러오기…'));
setButtonIcon(get('export'), 'download', msg("Export video", "영상 추출"));
const notifications = new NotificationStore();
function showSongTitle(name: string) {
  bindText(get('stage-file'), raw(name));
  bindText(get('song-file'), raw(name));
  const title = raw(name.replace(/\.midi?$/i, '') || name);
  bindText(get('song-title'), title);
  bindText(get('track-name'), title);
}

const disposeNotifications = mountNotifications(notifications, get('stage-view'), get('notifications-toggle'));
function panelAction(panel: Panel, field?: string) {
  return { label: panel === 'source' ? (field === 'mapping-profile' ? msg('MIDI settings', 'MIDI 설정') : msg('Files / Audio', '파일 · 오디오')) : panel === 'export' ? msg('View export', '내보내기 보기') : msg('View details', '자세히 보기'), run: () => {
    openPanel(panel);
    if (field === 'mapping-profile') get<HTMLDetailsElement>('midi-settings').open = true;
    const destination = get(field ?? `panel-${panel}`); destination.tabIndex = -1; destination.focus();
  }};
}
const feedback = new NotificationFeedback(notifications, text => ({ label: msg('View details', '자세히 보기'), run: () => {
  bindText(get('operation-detail'), text); get<HTMLDetailsElement>('operation-details').open = true;
  openPanel('analysis'); get('operation-detail').focus();
}}));
function reportError(error: unknown, field?: string) {
  if (error instanceof DOMException && error.name === 'AbortError') return;
  const text = uiError(error);
  if (field) bindText(get(field), msg('Needs attention · see notifications', '확인 필요 · 알림에서 확인'));
  feedback.fail(text);
}
const stage = get<HTMLCanvasElement>('stage');
let engine = new EngineClient();
// A replacement may fail or be canceled while the previous worker is
// still refining the active song. Only the candidate belongs to the import.
let stagedEngine: EngineClient | undefined;
let opening: OpeningPlayback | undefined;
let openingReady = false;
const synthesis = new SynthesisClient();
let scene: DrumScene;
try { scene = new DrumScene(stage); } catch { notifications.post('startup', 'error', {title:msg('Unable to start the 3D view', '3D 화면을 시작할 수 없습니다'), detail:msg('Use a browser with WebGL support.', 'WebGL을 지원하는 브라우저를 사용하세요.')}); throw new Error('WebGL unavailable'); }
// Resolve the active engine at evaluation time. A project can replace it atomically.
const camera = mountCamera(scene, time => {
  audio?.pause(); seekScore(time);
}, invalidateVideo, () => { if (audio?.playing) audio.pause(); }, time => {
  get<HTMLInputElement>('timeline-zoom').valueAsNumber = timeline.focusShot(time);
});
const studio = new StudioStage([
  bindTrack(t => opening?.evaluate(t) ?? engine.evaluate(t), (pose, t) => scene.applyPose(pose, t)),
  camera.apply,
], reuseDepth => scene.render(busy && !plan, reuseDepth));
const defaultKit = scene.getKitLayout();
let plan: PerformancePlan | null = null;
let bytes: Uint8Array | null = null;
let audio: StudioTransport | null = null;
const youtube = mountYouTube(() => audio, () => plan, () => sourceReferences.find(ref=>ref.kind==='midi')?.sha256,
  () => { controls(); refreshLoop(); }, () => openPanel(null),
  (title,action) => notifications.post('audio', 'warning', {title, action:action ?? panelAction('source','youtube-url')}),
  title => notifications.post('audio', 'success', {title}),
  (title,action) => {
    notifications.invalidate('youtube-playback');
    notifications.post('youtube-playback', 'info', {title,action});
  }, () => notifications.invalidate('youtube-playback'));
const arrival = mountArrival(app,()=>bytes,()=>audio,notifications,youtube,()=>{
  openingSong?.abort();
  if (busy) cancelPreparation();
});
let buffer: AudioBuffer | null = null;
let wav: LocalWav | null = null;
let wavOffset = 0;
let keepWavEnding = false;
let wavTempo:DrumProject['audio']['tempo'];
let tempoJob:AbortController|undefined;
// Timeline, cuts and all pose evaluation use score seconds. The seek bar,
// loops, audio buffer and encoded timestamps stay in elapsed output time.
function performanceTime(time:number){
  return tempoTime(songAtOutput(time),audio?.externalClock?undefined:wavTempo,'video');
}
function seekScore(time:number){
  const output=outputAtSong(tempoTime(songAtOutput(time),audio?.externalClock?undefined:wavTempo,'midi'));
  audio?.seek(output);
  updateFrame(audio?.currentTime??output);
}
let wavAlignmentInfo: WavAlignmentInfo | undefined;
let fitProposal: KitFitProposal | null = null;
// Explicit manual/restored layout; automatic fits never feed their output back here.
let fitBaseline = structuredClone(defaultKit);
const hardwareHistory = new HardwareHistory();
let pendingHardware: PendingHardware | null = null;
let preFitSetup: { seat: HumanoidCalibration; kit: KitPiece[] } | null = null;
let fitState = msg("Reference layout", "기준 배치");
let poseReview: PoseReview | null = null;
let reviewRunning = false;
let reviewGeneration = 0;
let projectBusy = false;
const projectFiles = new Map<string,File>();
let sourceReferences: ProjectAsset[] = [];
let currentFBX: FBXConfig | undefined;
const characterAssetKinds = new Set<ProjectAsset['kind']>(['vrm','fbx','fbxTexture']);
let pendingProject: DrumProject | null = null;
let preparedSelection: DrumProject['selection'] | null = null;
let arrangement:Arrangement={omittedSourceEventIds:[],handOverrides:{}};
let busy = false;
let exporting = false;
let loadGeneration = 0;
let demoController: AbortController | null = null;
let exportController: AbortController | null = null;
let downloadUrl: string | null = null;
let fileName = 'drum-performance';
function commitProjectFile(reference:ProjectAsset,file:File) {
  const {kind,pieceId}=reference;projectFiles.set(reference.sha256,file);
  sourceReferences=sourceReferences.filter(old=>old.kind!==kind||(kind==='drumPart'&&old.pieceId!==pieceId)||(kind==='fbxTexture'&&imageKey(old.name)!==imageKey(reference.name)));sourceReferences.push(reference);return reference;
}
type Panel = 'character' | 'drums' | 'source' | 'analysis' | 'export';
let activePanel: Panel | null = null;
let modelBusy = false;
let characterDownload: AbortController | null = null;
let committedCharacter = 'native';
let motionMode: MotionMode = 'shared';
let localPresets: LocalCharacterPreset[] = [];
let hubPresets: HubPreset[] = [];
let savedCharacter: CharacterDefault | undefined;
let unreadableDefault = false;
let fitRunning = false;
let setupRunning = false;
let idlePoseGeneration = 0;
let committedPreset = 'studio';
let theme: 'light' | 'dark' = 'light';
try { theme = localStorage.getItem('drum-theme') === 'dark' ? 'dark' : 'light'; } catch { /* Storage is optional. */ }
const timeline = new DrumTimeline(get('timeline'), { onViewport:camera.viewport, overview:get<HTMLCanvasElement>('timeline-overview'), onSeek: time => {
  if (!plan || busy || exporting || modelBusy) return;
  seekScore(time);
},onSourceInspect:id=>{
  if(!id){get<HTMLSelectElement>('arrangement-event').replaceChildren(uiOption(msg("None selected", "선택 없음"),''));bindText(get('arrangement-detail'), '');get<HTMLInputElement>('arrangement-omit').checked=false;get<HTMLSelectElement>('arrangement-hand').value='auto';}
  else if(plan&&!busy&&!exporting&&!modelBusy){selectArrangementEvent(id);openPanel('analysis');get<HTMLDetailsElement>('arrangement-editor').open=true;}
}});
const strokes=mountStrokeReview({
  wav:()=>wav?.buffer,
  tempo:()=>wavTempo,
  align:points=>{
    if(!plan||!wav||wavTempo||busy||exporting||modelBusy)return;
    applyWavClock(wav.buffer,plan,points,audio?.pause()??0);
    controls();
  },
  setTempo:points=>{
    if(!wavTempo||!wav||!plan||busy||exporting||modelBusy)return false;
    // Only interior knots change. Playback length, audio and ending stay fixed.
    wavTempo=points;
    invalidateVideo();invalidateReview();
    return true;
  },
  camera:(active,lens)=>{
    if(active)audio?.pause();
    scene.setStrokeReview(active,lens);
    app.classList.toggle('reviewing',active);
    if(!active&&plan)updateFrame(audio?.currentTime??0);
  },
  volume:()=>get<HTMLInputElement>('volume').valueAsNumber,
  apply:(edits,correction,preview)=>{
    applyDrumEdits(scene, plan, edits, correction, strokes.endingMoves());
    if(!preview)invalidateVideo();
    if(plan){if(!preview)invalidateReview();updateFrame(strokes.time()??audio?.currentTime??0);}
  },
  reveal:()=>openPanel(null),
  warn:title=>notifications.post('audio','warning',{title}),
  done:title=>notifications.post('audio','success',{title}),
});
for(const id of ['reset','seek','scrub','timeline','loop','view-mode','edit-mode','roll-toggle','expand-view','wide'])
  for(const event of ['click','pointerdown','input'])get(id).addEventListener(event,strokes.close,true);
get('volume').addEventListener('input',strokes.volume);
const panelTitles: Record<Panel, string> = {character:msg("Character settings", "캐릭터 설정"),drums:msg("Drum settings", "드럼 설정"),source:msg("Files / Audio", "파일 · 오디오"),analysis:msg("Analysis", "분석"),export:msg("Export", "내보내기")};
function openPanel(next: Panel | null) {
  if (exporting || modelBusy) return;
  if (next) strokes.close();
  if (activePanel !== next) get('inspector').scrollTop = 0;
  activePanel = next;
  get('inspector').hidden = !next;
  if (next === 'analysis' && !get('hardware-review').hidden && matchMedia('(max-width: 790px)').matches) {
    for (const notice of notifications.visible) if (notice.scope === 'hardware') notifications.dismiss(notice.id);
  }
  bindText(get('panel-title'), next ? panelTitles[next] : '');
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-panel]')) button.setAttribute('aria-expanded',String(button.dataset.panel===next));
  for (const key of Object.keys(panelTitles)) get(`panel-${key}`).hidden = key !== next;
  if (next === 'drums') camera.returnToTrack();
  scene.setEditorMode(next === 'drums');
  if(next==='drums'){scene.selectPiece(selectedPiece());refreshPiece();}
  controls();
}
function setTheme(next: 'light' | 'dark') {
  theme = next; document.documentElement.dataset.theme = next;
  scene.setTheme(next); timeline.setTheme(next);
  get<HTMLInputElement>('background').value = next==='light'?'#ffffff':'#000000';
  setButtonIcon(get('theme'),next==='light'?'dark':'light');
  bindAttribute(get('theme'), 'aria-label', next==='light'?msg("Switch to dark mode", "다크 모드로 전환"):msg("Switch to light mode", "라이트 모드로 전환"));
  try { localStorage.setItem('drum-theme',next); } catch { /* Storage is optional. */ }
}
function selectedPiece() { return get<HTMLSelectElement>('piece').value as PieceId; }
function refreshPiece() {
  get<HTMLSelectElement>('kit-hardware').value = kitHardwarePreset(scene.getKitLayout());
  const visual = scene.getPieceVisual(selectedPiece());
  get<HTMLSelectElement>('piece-model').value = visual.source==='library'||visual.source==='imported'?'asset':visual.model;
  get<HTMLInputElement>('piece-finish').value = visual.finish;
  get<HTMLInputElement>('piece-scale').value = String(visual.scale);
  bindText(get('piece-scale-value'), `${Math.round(visual.scale*100)}%`);
  get<HTMLInputElement>('piece-rotation').value=String(visual.rotation);bindText(get('piece-rotation-value'), `${visual.rotation}°`);
}
function refreshCalibration() {
  const seat = scene.getCalibration();
  get<HTMLInputElement>('seat-height').value = String(Math.round(seat.seatHeight*1000)/10);
  get<HTMLInputElement>('seat-forward').value = String(Math.round(seat.seatForward*1000)/10);
  get<HTMLSelectElement>('palm-orientation').value = seat.palmOrientation ?? 'natural';
}
function refreshTarget() {
  const piece = scene.getKitLayout().find(p=>p.id===get<HTMLSelectElement>('target-piece').value)!;
  const pedal=piece.id==='kick'||piece.id==='pedalHat', height=get<HTMLInputElement>('target-y');
  height.min=pedal?'4':'2';height.max=pedal?'20':'250';
  for (const [i,axis] of ['x','y','z'].entries()) get<HTMLInputElement>(`target-${axis}`).value=String(Math.round(piece.position[i]*1000)/10);
}
async function refreshIdlePose() {
  const generation=++idlePoseGeneration;if(plan)return;
  try{
    const pose=await engine.readyPose(scene.getRigProfile(),scene.getKitLayout());
    if(generation===idlePoseGeneration&&!plan)scene.applyReadyPose(pose);
  }catch(error){
    if(generation===idlePoseGeneration&&!plan)bindText(get('calibration-message'), msg("Ready pose needs attention · {0}", "기본 자세 확인 필요 · {0}", uiError(error)));
  }
}
function invalidateVideo() {
  notifications.invalidate('export');
  if(downloadUrl)URL.revokeObjectURL(downloadUrl); downloadUrl=null; get('download').hidden=true;
  bindText(get('export-note'), '');
}
// Review evidence belongs to the committed plan, rig and layout. Replacing any
// of them clears both stored results and displayed evidence without remeasuring.
function invalidateReview() {
  clearHardwareReport();
  notifications.invalidate('review');
  ++reviewGeneration;poseReview=null;reviewRunning=false;
  scene.setStickTrace(null);
  for(const id of ['review-measurement','review-posture','review-impact'])bindText(get(id),'');
  bindText(get('review-status'),msg('No song-wide review has been run for the current setup.','현재 설정의 전체 곡 검수를 실행하지 않았습니다.'));
  get<HTMLSelectElement>('review-checkpoint').value='';
  get<HTMLInputElement>('review-time').value=(performanceTime(audio?.currentTime??PRE_ROLL)).toFixed(3);
  refreshReviewCheckpoints();
}
async function applyCalibration(seat: HumanoidCalibration, kit: KitPiece[], feedbackId: string, automatic=false) {
  if (automatic) return applyCalibrationWork(seat, kit, feedbackId, true);
  if (busy || exporting || modelBusy) return false;
  return feedback.run('layout', msg('Applying layout…', '배치 적용 중…'), msg('Layout applied', '배치를 적용했습니다'), panelAction('analysis'), () => applyCalibrationWork(seat, kit, feedbackId));
}
type StagedSetup = Awaited<ReturnType<EngineClient['prepareSetup']>>;

async function installSetup(staged: StagedSetup, seat: HumanoidCalibration, kit: KitPiece[], time: number, requireSupport = false) {
  staged.assertReady();
  const oldSeat = scene.getCalibration(), oldKit = scene.getKitLayout();
  let next: PerformancePlan | null;
  try {
    scene.setKitLayout(kit); scene.setCalibration(seat);
    const geometry = await scene.whenEquipmentReady();
    if (requireSupport && geometry.unresolvedPieceIds.length) {
      throw new Error(msg('Hardware layout was not applied. The previous setup is restored.', '하드웨어 배치를 적용하지 못했습니다. 이전 설정으로 복원합니다.'));
    }
    next = staged.commit();
  } catch (error) {
    scene.setKitLayout(oldKit); scene.setCalibration(oldSeat);
    await scene.whenEquipmentReady();
    if (plan) updateFrame(time); else await refreshIdlePose();
    throw error;
  }
  if (next && plan) {
    plan = next; scene.setPlan(plan); camera.reframe();
    timeline.setPlan(plan, buffer ? timelineDuration(buffer.duration) : undefined);
    renderDiagnostics(); updateFrame(time);
  }
}
async function applyCalibrationWork(seat: HumanoidCalibration, kit: KitPiece[], feedbackId: string, automatic=false) {
  if(busy||exporting||(modelBusy&&!automatic))return false;
  let applied=false;
  let staged:StagedSetup|null=null;
  const time=audio?.pause()??0;
  if(!automatic){modelBusy=true;controls();}
  try {
    kit=scene.measureKitLayout(kit);
    const profile=scene.measureCalibration(seat,kit);
    staged=await prepareSetupInBackground(profile,kit);
    await installSetup(staged, seat, kit, time);
    hardwareHistory.adjusted();
    if(!automatic){fitBaseline=structuredClone(kit);preFitSetup=null;}
    fitProposal=null;invalidateReview();fitState=msg("Manual calibration · current layout", "수동 보정 · 현재 배치");refreshFitState();invalidateVideo();
    const unavailable=plan?.hits.filter(h=>h.limb===null).length??0;
    bindText(get(feedbackId), ''); if(unavailable)feedback.warn(msg('{0} hits need motion review', '타격 {0}개의 동작 확인이 필요합니다', unavailable), panelAction('analysis'));
    applied=true;
  } catch(error) {
    reportError(error, feedbackId);
  }finally{
    staged?.dispose();if(!automatic){modelBusy=false;controls();status(plan?msg("Paused", "일시정지"):msg("Idle", "대기"));}
  }
  refreshCalibration();refreshTarget();refreshPiece();if(applied&&!automatic)void refreshIdlePose();return applied;
}
refreshCalibration();refreshTarget();
get('seat-apply').onclick=()=>{
  const height=get<HTMLInputElement>('seat-height'), forward=get<HTMLInputElement>('seat-forward');
  if(!height.reportValidity()||!forward.reportValidity())return;
  applyCalibration({...scene.getCalibration(),seatHeight:height.valueAsNumber/100,seatForward:forward.valueAsNumber/100},scene.getKitLayout(),'calibration-message');
};
get<HTMLSelectElement>('palm-orientation').onchange=()=>void applyCalibration({...scene.getCalibration(),palmOrientation:get<HTMLSelectElement>('palm-orientation').value as HumanoidCalibration['palmOrientation']},scene.getKitLayout(),'calibration-message');
function refreshFitState() {
  bindText(get('fit-state'), fitState);
  bindText(get('kit-fit'), motionMode==='shared'?msg('Fit skeleton', '뼈대에 맞춤'):msg('Automatic fit', '자동 맞춤'));
  const scope=scene.rig instanceof SharedHumanoidRigAdapter
    ? msg('Clearance and motion diagnostics use the shared skeleton. Contact markers follow the selected model.', '간격과 동작 진단은 공통 스켈레톤 기준입니다. 접촉점은 선택한 모델에서 측정합니다.')
    : '';
  bindText(get('setup-summary'), joinMessages([fitState,scope].filter(Boolean)));
  const capability=fitProposal?.capabilities;
  get('fit-capabilities').hidden=!capability;
  const list=get('fit-capability-list');list.replaceChildren();
  if(capability){
    bindText(get('fit-capability-summary'), msg("{0} · {1} · {2} single-hand checks · {4} of {3} two-hand pairs found. This does not test skin or clothing collisions.", "{0} · {1} · 한 손 {2}회 · 양손 {3}조합 중 {4}조합 확인. 피부·의상 충돌 검사는 아닙니다.", fitProposal?.complete?msg("Applied layout", "적용 배치"):msg("Unapplied fit candidate", "미적용 맞춤 후보"), capability.geometrySource==='mesh-estimate'?msg("Mesh-based approximation", "메시 기반 근사"):msg("Skeleton-based estimate", "뼈대 기반 추정"), capability.handTargetChecks, capability.pairChecks, capability.availablePairs));
    for(const pair of capability.pairs){const row=document.createElement('li');bindText(row, msg("L {0} / R {1} · {2}", "L {0} / R {1} · {2}", pair.leftPieceId, pair.rightPieceId, {available:msg("Feasible pose found", "가능한 자세 확인"),'not-found':msg("Not found within search bounds", "탐색 범위에서 찾지 못함"),unmeasured:msg("Insufficient measurements", "측정 정보 부족")}[pair.status]));list.append(row);}
  }else if(!fitProposal) bindText(get('fit-details'), '');

  controls();
}
function notify(text: string) { feedback.success(text); }
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-open-analysis]'))button.onclick=()=>openPanel('analysis');
get('analysis-source').onclick=()=>{openPanel('source');get<HTMLDetailsElement>('midi-settings').open=true;get<HTMLSelectElement>('mapping-profile').focus();};
function showFitResult(result: Awaited<ReturnType<typeof prepareAutomaticFit>>) {
  fitProposal=result.proposal;fitState=result.applied?msg("Automatic body fit applied", "체형 자동 맞춤 적용"):msg("Automatic fit needs attention", "자동 맞춤 확인 필요");
  bindText(get('calibration-message'), result.applied?'':msg('Automatic fit needs attention', '자동 맞춤 확인 필요'));
  bindText(get('fit-details'), joinMessages([result.message,...(result.proposal.advisoryLayoutViolations?.length?[msg('Layout advisories: {0}', '배치 참고: {0}',joinMessages(result.proposal.advisoryLayoutViolations.map(layoutViolationMessage)))]:[])]));
  refreshFitState();
  if(!result.applied)feedback.warn(msg('Automatic fit needs attention', '자동 맞춤 확인 필요'), panelAction('analysis'), true);
}
async function fitInBackground(profile: RigProfile, kit: readonly KitPiece[], mounting?: MountFit) {
  fitRunning=true;controls();status(msg("Fitting to character…", "체형에 맞추는 중…"),'working');
  try { return await engine.fitKit(profile,kit,mounting); }
  finally { fitRunning=false;controls(); }
}
async function prepareSetupInBackground(profile: RigProfile, kit: readonly KitPiece[], hardware?: 'change' | 'restore') {
  setupRunning=true;controls();status(msg("Preparing performance poses…", "연주 자세를 준비하는 중…"),'working');
  try{return await engine.prepareSetup(profile,kit,hardware);}
  finally{setupRunning=false;controls();}
}
get('cancel-fit').onclick=()=>{feedback.cancel();if(fitRunning)engine.cancelFit();if(setupRunning)engine.cancel();};
async function autoFitCurrent(silent = false) {
  if (busy || exporting || modelBusy) return;
  if (silent) return autoFitCurrentWork();
  return feedback.run('layout', msg('Fitting to character…', '체형에 맞추는 중…'), msg('Layout fitted to character', '체형에 맞게 배치했습니다'), panelAction('analysis'), autoFitCurrentWork);
}
async function autoFitCurrentWork() {
  if(busy||exporting||modelBusy)return;
  audio?.pause();modelBusy=true;controls();bindText(get('calibration-message'), '');
  const previous={seat:scene.getCalibration(),kit:scene.getKitLayout()};
  try {
    const seat={...scene.getAutomaticCalibration(fitBaseline),palmOrientation:previous.seat.palmOrientation};
    const result=await prepareAutomaticFit(scene.measureCalibration(seat,fitBaseline),fitBaseline,previous.kit,fitInBackground);
    if(result.applied){
      if(!await applyCalibration(fittedCalibration(seat,result),result.kit,'calibration-message',true))return;
      preFitSetup=previous;
    }
    showFitResult(result);await refreshIdlePose();
  }catch(error){reportError(error, 'calibration-message');}
  finally{modelBusy=false;controls();status(plan?msg("Paused", "일시정지"):msg("Idle", "대기"));}
}
get('kit-fit').onclick=()=>void autoFitCurrent();
get('kit-fit-restore').onclick=async()=>{
  if(!preFitSetup||busy||exporting||modelBusy)return;
  const previous=preFitSetup;
  if(await applyCalibration(previous.seat,previous.kit,'calibration-message')){preFitSetup=null;fitState=msg("Restored layout before fitting", "맞춤 전 배치 복원");refreshFitState();notify(msg("Restored the layout from before automatic fitting.", "자동 맞춤 전 배치로 되돌렸습니다."));}
};
get('kit-layout-reset').onclick=()=>void applyCalibration(scene.getCalibration(),defaultKit,'calibration-message');
get('seat-auto').onclick=()=>void applyCalibration(scene.getAutomaticCalibration(),scene.getKitLayout(),'calibration-message');
get<HTMLSelectElement>('target-piece').onchange=refreshTarget;
get('target-apply').onclick=()=>{
  const fields=['x','y','z'].map(axis=>get<HTMLInputElement>(`target-${axis}`));
  if(fields.some(field=>!field.reportValidity()))return;
  try{applyCalibration(scene.getCalibration(),moveKitTarget(scene.getKitLayout(),get<HTMLSelectElement>('target-piece').value as PieceId,fields.map(field=>field.valueAsNumber/100) as Vec3),'target-message');}
  catch(error){reportError(error, 'target-message');refreshTarget();}
};
get('target-reset').onclick=()=>{
  const id=get<HTMLSelectElement>('target-piece').value as PieceId;
  applyCalibration(scene.getCalibration(),moveKitTarget(scene.getKitLayout(),id,defaultKit.find(p=>p.id===id)!.position),'target-message');
};
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-panel]')) button.onclick=()=>openPanel(activePanel===button.dataset.panel?null:button.dataset.panel as Panel);
get('close-panel').onclick=()=>{const previous=activePanel;openPanel(null);document.querySelector<HTMLButtonElement>(`[data-panel="${previous}"]`)?.focus();};
mountLanguageControl(app);
get('theme').onclick=()=>setTheme(theme==='light'?'dark':'light');
get('start-upload').onclick=()=>{openPanel('source');get<HTMLInputElement>('file').click();};
get('start-demo').onclick=()=>{openPanel('source');void loadSelectedDemo(get<HTMLSelectElement>('demo-select').value as DemoId);};
function refreshCharacterDisplay() {
  const visible=get<HTMLInputElement>('character-visible').checked, model=get<HTMLInputElement>('model-visible').checked, skeleton=get<HTMLInputElement>('skeleton-visible').checked;
  get<HTMLSelectElement>('character-display').value=!visible||(!model&&!skeleton)?'hidden':model?(skeleton?'both':'model'):'skeleton';
}
function setCharacterDisplay(value:string) {
  const visible=value!=='hidden',skeleton=value==='skeleton'||value==='both',model=value==='model'||value==='both';
  get<HTMLInputElement>('character-visible').checked=visible;get<HTMLInputElement>('skeleton-visible').checked=skeleton;get<HTMLInputElement>('model-visible').checked=model;
  scene.setCharacterVisible(visible);scene.setSkeletonVisible(skeleton);scene.setModelVisible(model);refreshCharacterDisplay();
}
get<HTMLSelectElement>('character-display').onchange=e=>setCharacterDisplay((e.target as HTMLSelectElement).value);
function showModelInfo(info: VRMInspection | null, preset?: CharacterPreset) {
  const host = get('character-info'); host.replaceChildren(); if (!info) return;
  const name=document.createElement('strong');bindText(name, raw(info.name.trim() || preset?.title || ''));
  const appearance=document.createElement('p');bindText(appearance,msg('Material: {0}','재질: {0}',materialAppearanceLabel()));
  if(preset){const credit=document.createElement('p');credit.className='hint';bindText(credit,preset.creditRequired?raw(preset.credit):msg('By {0}', '제작: {0}',raw(preset.creator)));host.append(credit);}
  const metadata=document.createElement('details'),label=document.createElement('summary');bindText(label, msg("Model details / terms", "모델 정보 · 이용 조건"));metadata.append(label,name,appearance);host.append(metadata);
  const authors = info.authors.map(author => author.trim()).filter(Boolean).join(', ') || preset?.creator;
  const version = info.modelVersion.trim();
  const rigDetails = version
    ? msg("VRM {0} · model {1} · required bones {2}/15", "VRM {0} · 모델 {1} · 필수 본 {2}/15", raw(info.version), raw(version), info.required)
    : msg("VRM {0} · required bones {1}/15", "VRM {0} · 필수 본 {1}/15", raw(info.version), info.required);
  for (const text of [
    rigDetails,
    msg("Finger bones L {0}/15 · R {1}/15", "손가락 본 L {0}/15 · R {1}/15", info.fingers.left, info.fingers.right),
    msg("Author: {0}", "제작자: {0}", authors ? raw(authors) : msg("Not specified", "미기재")),
  ]) {
    const p = document.createElement('p'); p.className='hint'; bindText(p, text); metadata.append(p);
  }
  if(info.fingers.left<15 || info.fingers.right<15) { const p=document.createElement('p'); p.className='hint'; bindText(p, msg("Some finger bones are missing, which limits the grip pose. Stick attachment and performance remain available.", "일부 손가락 본이 없어 그립 표현이 제한됩니다. 스틱 부착과 연주는 유지됩니다.")); metadata.append(p); }
  if (info.legacyShadeTextures) { const p=document.createElement('p'); bindText(p,msg('VRM 0.0 shade compatibility applied to {0} materials.','VRM 0.0 음영 호환 처리: 재질 {0}개',info.legacyShadeTextures)); metadata.append(p); }
  for (const warning of info.metadataWarnings) { const p=document.createElement('p'); p.className='hint'; bindText(p, msg('VRM metadata · {0}', 'VRM 메타데이터 · {0}', warning)); metadata.append(p); }
  const details = document.createElement('details'), summary = document.createElement('summary'); bindText(summary, msg("Model terms", "모델 이용 조건")); details.append(summary);
  for (const [label, value] of info.terms) { const p=document.createElement('p'); p.className='hint'; bindText(p, msg('{0}: {1}', '{0}: {1}', label, raw(value))); details.append(p); }
  for(const reference of info.references.filter(value => value.trim())) { const p=document.createElement('p'); p.className='hint'; bindText(p, msg("Reference: {0}", "참고: {0}", raw(reference))); details.append(p); }
  metadata.append(details);
  if(preset){
    const sources=document.createElement('p');sources.className='hint';
    const links=[[msg('Source', '출처'),preset.source],[msg('License', '라이선스'),preset.licenseUrl],[msg('Distribution record', '배포 기록'),characterAssetUrl(preset.provenanceFile)]];
    if(preset.licenseFile.endsWith('.zip'))links.push([msg('License files (ZIP)','라이선스 파일 (ZIP)'),characterAssetUrl(preset.licenseFile)]);
    for(const [label,url] of links){
      if(sources.childNodes.length)sources.append(' · ');
      const link=document.createElement('a');bindText(link,label);link.href=url;link.target='_blank';link.rel='noreferrer';sources.append(link);
    }
    metadata.append(sources);
  }
}
function motionAdapter(model: HumanoidRigAdapter, mode: MotionMode) {
  return mode==='shared' && !(model instanceof NativeHumanoidRigAdapter)
    ? new SharedHumanoidRigAdapter(model) : model;
}

// The shared path never touches the planner, layout, timeline or audio buffer
// when only the visible character changes. Validate the live pose before swap.
async function adoptRig(model: HumanoidRigAdapter, mode: MotionMode = motionMode) {
  const adapter=motionAdapter(model,mode), previous=scene.rig;
  const oldKit=scene.getKitLayout(), oldSeat=scene.getCalibration();
  const time=audio?.currentTime??0;
  const usesNative=adapter instanceof SharedHumanoidRigAdapter || adapter instanceof NativeHumanoidRigAdapter;
  const reuse=usesNative && (previous instanceof NativeHumanoidRigAdapter || previous instanceof SharedHumanoidRigAdapter);
  const idlePose=reuse?scene.getIdlePose():undefined;
  let staged:Awaited<ReturnType<EngineClient['prepareSetup']>>|undefined;
  let result:Awaited<ReturnType<typeof prepareAutomaticFit>>|undefined;
  let seat=oldSeat, kit=oldKit, layoutChanged=false;
  try {
    if(!reuse) {
      const palmOrientation=oldSeat.palmOrientation;
      if(usesNative) {
        kit=fitBaseline;
        seat={...NATIVE_REFERENCE_SEAT,palmOrientation};
      } else {
        const initial={...adapter.getAutomaticCalibration(fitBaseline),palmOrientation};
        result=await prepareAutomaticFit(adapter.measureCalibration(initial,fitBaseline),fitBaseline,oldKit,fitInBackground);
        seat=result.applied?fittedCalibration(initial,result):{...adapter.getAutomaticCalibration(oldKit),palmOrientation};
        kit=result.kit;
      }
      staged=await prepareSetupInBackground(adapter.measureCalibration(seat,kit),kit);
      // A retained kit can still be unplayable at the newly measured seat.
      // Reject this switch before replacing the rig, evaluator or undo state.
      if(mode==='fitted' && previous instanceof SharedHumanoidRigAdapter && previous.model===model
          && plan && staged.plan) {
        const noHands=losesAllHandHits(plan.hits,staged.plan.hits);
        if(noHands || losesAccents(staged.plan,strokes.correction().accents)) {
          staged.dispose();
          updateFrame(time);
          feedback.warn(noHands
            ? msg('No hand hits could be assigned. Kept the shared skeleton.',
              '손 타격을 하나도 배정할 수 없어 공통 스켈레톤을 유지했습니다.')
            : msg('Kept the shared skeleton to preserve your accent edits.',
              '강약 보정을 보존하기 위해 공통 스켈레톤을 유지했습니다.'),
            { label: msg('Edit drum layout', '드럼 배치 조정'), run: () => openPanel('drums') }, true);
          return;
        }
      }
      layoutChanged=true;
      scene.setKitLayout(kit);
      await scene.whenEquipmentReady();
    }
    const profile=adapter.setCalibration(seat,kit);
    if(reuse && JSON.stringify(profile)!==JSON.stringify(previous.getProfile())) {
      throw new Error(msg('The shared skeleton has changed. Reopen the performance.', '공통 스켈레톤이 변경되었습니다. 연주를 다시 열어 주세요.'));
    }
    const pose=plan?(staged?staged.evaluate(performanceTime(time)):engine.evaluate(performanceTime(time))):idlePose;
    if(plan&&!pose)throw new Error(msg('The current pose is unavailable.', '현재 자세를 불러올 수 없습니다.'));
    scene.setRig(adapter,pose,performanceTime(time));
  } catch(error) {
    staged?.dispose();
    if(adapter instanceof SharedHumanoidRigAdapter)adapter.detachModel();
    if(layoutChanged)scene.setKitLayout(oldKit);
    if(previous.root===model.root)previous.setCalibration(oldSeat,oldKit);
    if(plan)updateFrame(time);else await refreshIdlePose();
    throw error;
  }
  const next=staged?.commit();
  clearHardwareHistory();
  motionMode=mode;
  if(plan && !next)camera.reframe();
  if(next&&plan){plan=next;scene.setPlan(plan);camera.reframe();timeline.setPlan(plan,buffer?timelineDuration(buffer.duration):undefined);renderDiagnostics();updateFrame(time);}
  if(!reuse) {
    preFitSetup=result?.applied?{seat:{...adapter.getAutomaticCalibration(oldKit),palmOrientation:oldSeat.palmOrientation},kit:oldKit}:null;
    if(result)showFitResult(result);
    else {
      fitProposal=null;
      fitState=msg('Shared skeleton layout', '공통 스켈레톤 배치');
      bindText(get('calibration-message'),'');
    }
    refreshCalibration();refreshTarget();
  }
  invalidateReview();invalidateVideo();refreshFitState();
  if(!idlePose)await refreshIdlePose();
}
const refreshLibrary=mountCharacterLibrary(importCharacter, saveLibraryFiles, removeLibraryFile);
function refreshCharacterPreset() {
  const select=get<HTMLSelectElement>('character-preset');
  select.replaceChildren(uiOption(msg('Default skeleton', '기본 스켈레톤'),'native'),...CHARACTER_PRESETS.map(preset=>uiOption(preset.label,preset.id)));
  const privateOnly=localPresets.filter(p=>!CHARACTER_PRESETS.some(entry=>entry.sha256===p.sha256));
  if(privateOnly.length) {
    const group=document.createElement('optgroup');
    bindAttribute(group,'label',msg('On this computer','이 컴퓨터'));
    for(const preset of privateOnly)group.append(uiOption(msg('{0} · {1}','{0} · {1}',raw(preset.label),preset.format.toUpperCase()),preset.id));
    select.append(group);
  }
  const vrm=sourceReferences.find(ref=>ref.kind==='vrm');
  refreshLibrary(hubPresets, localPresets, vrm?.sha256);
  const linked=hubPresets.filter(p=>!localPresets.some(entry=>entry.sha256===p.sha256)&&!CHARACTER_PRESETS.some(entry=>entry.sha256===p.sha256));
  if(linked.length){
    const group=document.createElement('optgroup');
    bindAttribute(group,'label',msg('VRoid Hub · this browser','VRoid Hub · 이 브라우저'));
    for(const entry of linked)group.append(uiOption(entry.hub.title.replace(/ \([^()]+\)$/,''),entry.id));
    select.append(group);
  }
  const savedFile=savedCharacter?.kind==='vrm'?savedCharacter:undefined;
  const selectedSaved=!!savedFile && savedFile.sha256===vrm?.sha256;
  if(savedFile&&!presetForHash(savedFile.sha256)) {
    select.append(uiOption(msg('Saved VRM','저장된 VRM'),'saved'));
  }
  if(committedCharacter==='local'&&!selectedSaved)select.append(uiOption(msg('Local character', '로컬 캐릭터'),'local'));
  select.value=committedCharacter==='local'&&selectedSaved?'saved':committedCharacter;
  get<HTMLSelectElement>('motion-mode').value=motionMode;
  const save=get('character-default'), forget=get('character-forget');
  const isPreset=committedCharacter!=='native'&&committedCharacter!=='local';
  const canSave=isPreset?(!currentFBX||localPresets.some(p=>p.id===committedCharacter&&p.config))
    :!!vrm||committedCharacter==='native'&&localPresets.some(p=>p.preferred);
  save.hidden=!canSave||selectedSaved||(savedCharacter?.kind==='preset'&&savedCharacter.id===committedCharacter)
    ||(savedCharacter?.kind==='native'&&committedCharacter==='native');
  bindText(save,committedCharacter==='local'?msg('Save VRM in browser as default','VRM을 브라우저에 기본값으로 저장')
    :msg('Set as browser default','브라우저 기본값으로 설정'));
  forget.hidden=!savedCharacter&&!unreadableDefault;
  get('character-defaults').hidden=save.hidden&&forget.hidden;
}
refreshCharacterPreset();
async function setCharacterDefault(clear: boolean) {
  if(busy||exporting||modelBusy)return;
  modelBusy=true;controls();
  try {
    let next:CharacterDefault|undefined;
    if(!clear) {
      if(committedCharacter==='native')next={kind:'native'};
      else if(committedCharacter!=='local')next={kind:'preset',id:committedCharacter};
      else {
        const ref=sourceReferences.find(ref=>ref.kind==='vrm');
        if(!ref)return;
        next=await copyVRMDefault(projectFiles.get(ref.sha256)!,ref.sha256);
      }
    }
    await writeCharacterDefault(next);
    savedCharacter=next;unreadableDefault=false;
    notifications.post('character','success',{title:clear?msg('Browser default cleared','브라우저 기본값을 삭제했습니다')
      :msg('Browser default saved','브라우저 기본값을 저장했습니다')});
  } catch {
    notifications.post('character','error',{title:msg('Check browser storage and try again','브라우저 저장 공간을 확인한 후 다시 시도하세요')});
  } finally {modelBusy=false;refreshCharacterPreset();controls();}
}
get('character-default').onclick=()=>setCharacterDefault(false);
get('character-forget').onclick=()=>setCharacterDefault(true);
get<HTMLSelectElement>('motion-mode').onchange=async event=>{
  const mode=(event.target as HTMLSelectElement).value as MotionMode;
  if(busy||exporting||modelBusy||mode===motionMode){refreshCharacterPreset();return;}
  if(scene.rig instanceof NativeHumanoidRigAdapter){motionMode=mode;refreshFitState();return;}
  await feedback.run('character',msg('Preparing motion…','동작 준비 중…'),msg('Motion mode changed','동작 적용 방식을 변경했습니다'),panelAction('character'),async()=>{
    audio?.pause();modelBusy=true;controls();
    try {
      await adoptRig(scene.rig instanceof SharedHumanoidRigAdapter?scene.rig.model:scene.rig,mode);
      bindText(get('character-message'),'');
    } catch(error){reportError(error,'character-message');}
    finally {finishCharacterChange();}
  });
};
function finishCharacterChange() {
  characterDownload=null;modelBusy=false;refreshCharacterPreset();controls();
  status(plan?msg('Paused','일시정지'):msg('Idle','대기'));
}
type CharacterSource = File | CharacterPreset | LocalCharacterPreset | HubPreset;
async function loadCharacterSource(source:CharacterSource, images:File[]=[], signal=characterDownload?.signal) {
  let file:File, config:FBXConfig|undefined;
  let originalSize=0;
  if(source instanceof File) {
    const prepared=await prepareCharacterFile(source,signal);
    if (!prepared) {feedback.cancel();return;}
    file=prepared.file;
    originalSize=prepared.size;
  }
  else if('hub' in source)file=await loadHubFile(source);
  else if('format' in source) {
    if(!import.meta.env.DEV)throw new Error('Local presets unavailable');
    const library=await import('./local-character-presets');
    ({file,images,config}=await library.loadLocalCharacterPreset(source,signal));
  } else file=await loadBundledFile(source,hubPresets,signal);
  signal?.throwIfAborted();characterDownload=null;controls();
  if(/\.fbx$/i.test(file.name))await loadFBXCharacter(file,images,config);
  else {
    await loadVRMCharacter(file);
    if (originalSize>file.size) feedback.success(msg('VRM optimized · {0} → {1} MiB','VRM 최적화 완료 · {0} → {1} MiB',
      (originalSize/1024**2).toFixed(1),(file.size/1024**2).toFixed(1)));
  }
}
async function importCharacter(source:CharacterSource, images:File[]=[]) {
  if (busy || exporting || modelBusy) {refreshCharacterPreset();return;}
  return feedback.run('character', msg('Preparing character…', '캐릭터 준비 중…'), msg('Character ready', '캐릭터를 준비했습니다'), panelAction('character'), async()=>{
    audio?.pause();modelBusy=true;bindText(get('character-message'),'');
    characterDownload=new AbortController();
    controls();
    try {
      await loadCharacterSource(source,images);
    } catch(error) {
      if(characterDownload?.signal.aborted)feedback.cancel();else reportError(error,'character-message');
    } finally {finishCharacterChange();}
  });
}
function presetForHash(hash:string) {
  return CHARACTER_PRESETS.find(entry=>entry.sha256===hash)??localPresets.find(entry=>entry.sha256===hash)??hubPresets.find(entry=>entry.sha256===hash);
}
async function saveLibraryFiles(files:File[]) {
  if(busy||exporting||modelBusy)return;
  const success = files.length === 1
    ? msg('Saved 1 VRM in this browser', '브라우저에 VRM 1개를 저장했습니다')
    : msg('Saved {0} VRMs in this browser', '브라우저에 VRM {0}개를 저장했습니다', files.length);
  await feedback.run('character',msg('Checking VRMs…','VRM 확인 중…'),success,panelAction('character'),async()=>{
    audio?.pause();modelBusy=true;controls();
    let saved=0;
    try {
      const matches=hubFileMatches(files);
      for(const {model,file} of matches){
        feedback.progress(msg('Saving {0} · {1}/{2}','{0} 저장 중 · {1}/{2}',raw(model.title),saved+1,files.length));
        const entry=await prepareHubFile(model,file);
        await saveHubFile(entry);
        hubPresets=orderHubPresets([...hubPresets,entry.preset]);
        saved++;
        if(files.length===1)await loadCharacterSource(entry.file);
      }
    } catch(error) {
      const reason=error instanceof DOMException?msg('Check browser storage and file access.','브라우저 저장 공간과 파일 접근 권한을 확인하세요.'):uiError(error);
      feedback.fail(msg('{0} of {1} saved. {2}','{1}개 중 {0}개 저장됨. {2}',saved,files.length,reason));
    } finally {
      const vrm=sourceReferences.find(ref=>ref.kind==='vrm');
      if(vrm)committedCharacter=presetForHash(vrm.sha256)?.id??'local';
      finishCharacterChange();
    }
  });
}
async function removeLibraryFile(entry:HubPreset) {
  if(busy||exporting||modelBusy)return;
  modelBusy=true;controls();
  try {
    await removeHubFile(entry);
    hubPresets=hubPresets.filter(p=>p.id!==entry.id);
    if(savedCharacter?.kind==='preset'&&savedCharacter.id===entry.id)savedCharacter=undefined;
    if(committedCharacter===entry.id)committedCharacter='local';
    notifications.post('character','success',{title:msg('Removed {0} from this browser','브라우저에서 {0} 삭제됨',raw(entry.hub.title))});
  } catch {
    notifications.post('character','error',{title:msg('Check browser storage and try again','브라우저 저장 공간을 확인한 후 다시 시도하세요')});
  } finally {modelBusy=false;refreshCharacterPreset();controls();}
}
async function loadVRMCharacter(file: File) {
  const candidate=await loadLocalVRM(file);
  let reference:ProjectAsset;
  let adapter:VRMHumanoidRigAdapter|undefined;
  try {
    reference=await fileReference('vrm',file);
    adapter=new VRMHumanoidRigAdapter(candidate.vrm,`vrm1:${reference.sha256}`);
    await adoptRig(adapter);
  } catch(error) {
    if(!adapter)VRMUtils.deepDispose(candidate.vrm.scene);
    else if(adapter.root!==scene.rig.root)adapter.dispose();
    throw error;
  }
  const matched=presetForHash(reference.sha256);
  committedCharacter=matched?.id??'local';
  currentFBX=undefined;sourceReferences=sourceReferences.filter(ref=>!characterAssetKinds.has(ref.kind));
  commitProjectFile(reference,file);showModelInfo(candidate.info,matched&&'creator' in matched?matched:undefined);
  bindText(get('character-message'),matched ? '' : raw(file.name));setCharacterDisplay('model');
  const linked = hubPresets.find(entry => entry.sha256 === reference.sha256);
  if (linked) await rememberPortrait(linked, () => scene.portrait(candidate.vrm.humanoid.getRawBoneNode('head')!));
}
function showFBXInfo(name:string, setMaterialMode:LoadedFBX['setMaterialMode']) {
  const host=get('character-info');host.replaceChildren();
  const title=document.createElement('strong');bindText(title,raw(name));host.append(title);
  const field=document.createElement('label'), caption=document.createElement('span'), select=document.createElement('select');
  field.className='field';bindText(caption,msg('Material','재질'));select.id='fbx-material';
  for(const mode of FBX_MATERIAL_MODES)select.append(uiOption(materialAppearanceLabel(mode),mode));
  select.value=currentFBX?.materialMode??'original';
  select.addEventListener('change',()=>{
    const mode=FBX_MATERIAL_MODES.find(value=>value===select.value);
    if(!currentFBX||!mode||busy||exporting||modelBusy)return;
    setMaterialMode(mode);currentFBX.materialMode=mode;invalidateVideo();
  });
  field.append(caption,select);host.append(field);
  host.append(createHelp(msg('Model details / terms', '모델 정보 · 이용 조건'), [msg('FBX humanoid. Original model terms apply; toon shaders, physics and embedded animations are not reproduced.', 'FBX 휴머노이드입니다. 모델의 원본 이용 조건이 적용되며, 툰 셰이더·물리·내장 애니메이션은 재현하지 않습니다.')]));
}
async function loadFBXCharacter(file:File,images:File[],config?:FBXConfig) {
  const candidate=config?{loaded:await loadLocalFBX(file,images),config}:await setupFBX(file,images);
  if(!candidate){feedback.cancel();return;}
  let adapter:FBXHumanoidRigAdapter|undefined;
  try {
    const reference=await fileReference('fbx',file);
    const textureReferences=await Promise.all(candidate.loaded.images.map(image=>fileReference('fbxTexture',image)));
    await candidate.loaded.applyTextures(candidate.config);
    adapter=new FBXHumanoidRigAdapter(candidate.loaded.scene,candidate.config,`fbx:${reference.sha256}`,candidate.loaded.release);
    await adoptRig(adapter);
    if(!config)rememberFBXSetup(reference.sha256,candidate.config);
    currentFBX=structuredClone(candidate.config);
    sourceReferences=sourceReferences.filter(ref=>!characterAssetKinds.has(ref.kind));
    commitProjectFile(reference,file);
    textureReferences.forEach((ref,index)=>commitProjectFile(ref,candidate.loaded.images[index]));
    committedCharacter=presetForHash(reference.sha256)?.id??'local';
    showFBXInfo(file.name,candidate.loaded.setMaterialMode);setCharacterDisplay('model');
  } catch(error) {
    if(!adapter)candidate.loaded.dispose();
    else if(adapter.root!==scene.rig.root)adapter.dispose();
    throw error;
  }
}
get('character-import').onclick=()=>get<HTMLInputElement>('character-file').click();
get('character-import-folder').onclick=()=>get<HTMLInputElement>('character-folder').click();
const selectCharacterFiles = async (event: Event) => {
  const input=event.target as HTMLInputElement,files=[...input.files??[]];input.value='';
  if(!files.length||busy||exporting||modelBusy)return;
  const {models,images}=characterFiles(files);
  if(!models.length){bindText(get('character-message'),msg('No VRM or FBX found. Select an extracted character folder.', 'VRM 또는 FBX가 없습니다. 압축을 푼 캐릭터 폴더를 선택하세요.'));return;}
  const file=await chooseCharacterFile(models);if(!file)return;
  void importCharacter(file,images);
};
get<HTMLInputElement>('character-file').onchange=selectCharacterFiles;
get<HTMLInputElement>('character-folder').onchange=selectCharacterFiles;
get('character-cancel').onclick=()=>{feedback.cancel();characterDownload?.abort();};
async function resetCharacter() {
  if (busy || exporting || modelBusy) return;

  return feedback.run('character', msg('Restoring character…', '캐릭터 복원 중…'), msg('Default skeleton restored', '기본 스켈레톤을 복원했습니다'), panelAction('character'), () => resetCharacterWork());
}
async function resetCharacterWork(){
  if(busy||exporting||modelBusy)return;audio?.pause();modelBusy=true;controls();
  const adapter=new NativeHumanoidRigAdapter();let adopted=false;
  try{await adoptRig(adapter);adopted=true;committedCharacter='native';currentFBX=undefined;sourceReferences=sourceReferences.filter(ref=>!characterAssetKinds.has(ref.kind));showModelInfo(null);bindText(get('character-message'), msg("Default skeleton", "기본 스켈레톤"));setCharacterDisplay('skeleton');}
  catch(error){if(!adopted)adapter.dispose();reportError(error, 'character-message');}
  finally{modelBusy=false;refreshCharacterPreset();controls();status(plan?msg("Paused", "일시정지"):msg("Idle", "대기"));}
}
get<HTMLSelectElement>('character-preset').onchange=e=>{
  const id=(e.target as HTMLSelectElement).value;
  if(id===committedCharacter)return;
  if(id==='native')void resetCharacter();
  else if(id==='saved'&&savedCharacter?.kind==='vrm')void importCharacter(savedCharacter.file);
  else {const preset=CHARACTER_PRESETS.find(entry=>entry.id===id)??localPresets.find(entry=>entry.id===id)??hubPresets.find(entry=>entry.id===id);if(preset)void importCharacter(preset);else refreshCharacterPreset();}
};
async function synchronizeEquipmentAppearance() {
  await scene.whenEquipmentReady();
  const measured=scene.getKitLayout();
  const baseline=scene.measureKitLayout(fitBaseline);
  const seat={...scene.rig.getAutomaticCalibration(baseline),palmOrientation:scene.getCalibration().palmOrientation};
  const result=await prepareAutomaticFit(scene.measureCalibration(seat,baseline),baseline,measured,fitInBackground);
  const chosenSeat=result.applied?fittedCalibration(seat,result):scene.getCalibration();
  if(!await applyCalibration(chosenSeat,result.kit,'model-message',true))throw new Error(msg("Could not prepare the performance with the new instrument dimensions.", "새 악기 치수로 연주를 다시 준비하지 못했습니다."));
  await scene.whenEquipmentReady();
  fitBaseline=structuredClone(baseline);preFitSetup=null;
  showFitResult(result);await refreshIdlePose();
  const unresolved=scene.getEquipmentDiagnostics();
  if(unresolved.length)feedback.warn(msg('Drum layout needs attention', '드럼 배치 확인이 필요합니다'), panelAction('analysis'), true);
}
async function changeEquipment(change:()=>void|Promise<unknown>, commit:()=>void=()=>{}) {
  if (busy || exporting || modelBusy) return;

  return feedback.run('equipment', msg('Preparing drums…', '드럼 준비 중…'), msg('Drums updated', '드럼을 변경했습니다'), panelAction('drums'), () => changeEquipmentWork(change, commit));
}
async function changeEquipmentWork(change:()=>void|Promise<unknown>, commit:()=>void=()=>{}) {
  if(busy||exporting||modelBusy)return false;
  bindText(get('model-message'), '');
  audio?.pause();modelBusy=true;controls();
  const previous={kit:scene.getKitLayout(),seat:scene.getCalibration(),baseline:fitBaseline,undo:preFitSetup,proposal:fitProposal,state:fitState};
  let rollback:Awaited<ReturnType<DrumScene['prepareProjectAppearance']>>|null=null,changed=false;
  try {
    const parts=new Map<PieceId,File>();for(const ref of sourceReferences)if(ref.kind==='drumPart'){const file=projectFiles.get(ref.sha256);if(file)parts.set(ref.pieceId!,file);}
    rollback=await scene.prepareProjectAppearance(committedPreset as KitPresetId,previous.kit.filter(piece=>!['openHat','pedalHat'].includes(piece.id)).map(piece=>({id:piece.id,settings:scene.getPieceVisual(piece.id)})),parts);
    changed=true;await change();await synchronizeEquipmentAppearance();commit();clearHardwareHistory();refreshPiece();return true;
  }
  catch(error){
    if(changed&&rollback){rollback.apply(previous.kit);scene.setCalibration(previous.seat);await scene.whenEquipmentReady();fitBaseline=previous.baseline;preFitSetup=previous.undo;fitProposal=previous.proposal;fitState=previous.state;refreshFitState();refreshCalibration();refreshTarget();refreshPiece();if(plan)updateFrame(audio?.currentTime??0);else await refreshIdlePose();}
    reportError(error, 'model-message');return false;
  }
  finally{rollback?.dispose();modelBusy=false;controls();status(plan?msg("Paused", "일시정지"):msg("Idle", "대기"));}
}
get<HTMLSelectElement>('kit-preset').onchange=async e=>{
  const input=e.target as HTMLSelectElement,preset=input.value as KitPresetId;
  bindText(get('model-message'), '');
  if(await changeEquipment(()=>scene.setKitPreset(preset),()=>{committedPreset=preset;sourceReferences=sourceReferences.filter(ref=>ref.kind!=='drumPart');}))bindText(get('model-message'), ({library:'Innerscene · CC0',batoski:'Batoski · CC BY 3.0',smoj:'smoj · CC BY 3.0'} as Record<string,string>)[preset] ?? msg("Built-in geometry", "기본 도형"));
  input.value=committedPreset;
};
get<HTMLSelectElement>('piece').onchange=()=>{scene.selectPiece(selectedPiece());get<HTMLSelectElement>('target-piece').value=selectedPiece();refreshPiece();refreshTarget();};
function clearHardwareHistory() {
  hardwareHistory.clear();
  engine.releaseHardwareUndo();
}

const hardwareSnapshot = (): HardwareSnapshot => ({
  seat: scene.getCalibration(), kit: scene.getKitLayout(), baseline: fitBaseline,
  undoFit: preFitSetup, proposal: fitProposal, state: fitState,
  details: boundText(get('fit-details')), calibrationMessage: boundText(get('calibration-message')),
});

type HardwareTarget = Awaited<ReturnType<typeof prepareHardwareChange>>;
interface PendingHardware {
  target: HardwareTarget; previous: HardwareSnapshot; staged: StagedSetup; review: HardwareReview | null;
}
function clearHardwareReport() {
  if (!get('hardware-review').hidden) notifications.invalidate('hardware');
  pendingHardware?.staged.dispose();
  pendingHardware = null;
  get('hardware-review').hidden = true;
  get('hardware-actions').hidden = true;
  get('hardware-summary').replaceChildren();
  get('hardware-results').replaceChildren();
}
function showHardwareReport(review: HardwareReview | null, applied: boolean, origin: HumanoidCalibration, target: HumanoidCalibration, changes: LayoutDelta[]) {
  const panel = get<HTMLDetailsElement>('hardware-review');
  renderHardwareReport(get('hardware-summary'), get('hardware-results'), review, applied,
    [origin.seatHeight, target.seatHeight], changes, preciseClockText, time => {
    if (!plan || busy || modelBusy || exporting) return;
    audio?.pause(); seekScore(outputAtSong(time));
  });
  panel.hidden = false; panel.open = !applied;
  get('hardware-actions').hidden = !pendingHardware;
}

async function reviewHardware(staged: StagedSetup) {
  if (!plan && !staged.plan) return null;
  if (!plan || !staged.plan) throw new Error(msg("Some measurements are missing. Try fitting again.", "일부 측정값이 없습니다. 다시 맞춰 보세요."));
  setupRunning = true; controls();
  const checking = msg("Checking the new layout…", "새 배치 검사 중…");
  status(checking,'working'); feedback.progress(checking);
  try {
    return await compareHardware(
      { plan, failures: engine.pathFailures, inspect: times => engine.inspectLayout(times) },
      { plan: staged.plan, failures: staged.failures, inspect: staged.inspect },
      () => new Promise(resolve => setTimeout(resolve, 0)),
    );
  } finally { setupRunning = false; controls(); }
}

async function changeHardware(preset?: KitHardwarePresetId, approved?: PendingHardware) {
  refreshPiece();
  if (busy || exporting || modelBusy || opening || projectBusy) return;
  const restored = approved ? null : hardwareHistory.restore(preset);
  if (!approved && !restored && (!preset || kitHardwarePreset(scene.getKitLayout()) === preset)) return;
  const previous = approved?.previous ?? hardwareSnapshot();
  if (approved) pendingHardware = null;
  clearHardwareReport();
  const time = audio?.pause() ?? 0;
  let reveal = false;
  modelBusy = true; controls();
  try {
    await feedback.run('hardware', msg('Preparing drums…', '드럼 준비 중…'),
      restored ? msg('Previous drum setup restored', '이전 드럼 배치를 복원했습니다') : msg('Drums updated', '드럼을 변경했습니다'),
      panelAction('analysis'), async () => {
        let staged: StagedSetup | undefined = approved?.staged;
        try {
          const target = approved?.target ?? restored ?? await prepareHardwareChange(previous, preset!,
            kit => scene.measureKitLayout(kit), (seat, kit) => scene.measureCalibration(seat, kit),
            (profile, kit) => fitInBackground(profile, kit, mountFit(previous.kit, plan)));
          const { seat, kit } = target;
          staged ??= await prepareSetupInBackground(scene.measureCalibration(seat, kit), kit, restored ? 'restore' : 'change');
          const review = approved ? approved.review : restored ? null : await reviewHardware(staged);
          const changes = layoutDeltas(previous, target);
          const decision = review?.decision ?? 'apply';
          if ('result' in target && !approved && (decision !== 'apply' || changes.length)) {
            if (decision === 'review' || decision === 'apply') {
              pendingHardware = { target, previous, staged, review };
              staged = undefined; // Ownership moves to the explicit decision in Analysis.
            }
            showHardwareReport(review, false, previous.seat, seat, changes);
            feedback.warn(pendingHardware ? msg("Review the layout before applying", "적용 전 배치를 검토해 주세요") : msg("Previous layout kept", "기존 배치를 유지했습니다"),
              panelAction('analysis','hardware-review'), true);
            reveal = true;
            return;
          }
          await installSetup(staged, seat, kit, time, !restored);
          fitBaseline = target.baseline;
          invalidateReview(); invalidateVideo();
          if ('result' in target) {
            hardwareHistory.remember(previous);
            preFitSetup = null;
            showFitResult(target.result);
            showHardwareReport(review, true, previous.seat, seat, changes);
          } else {
            clearHardwareHistory();
            preFitSetup = target.undoFit; fitProposal = target.proposal; fitState = target.state;
            bindText(get('fit-details'), target.details);
            bindText(get('calibration-message'), target.calibrationMessage);
            refreshFitState();
          }
          await refreshIdlePose();
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') feedback.cancel();
          else reportError(error);
        } finally { staged?.dispose(); }
      });
  } finally {
    modelBusy = false;
    refreshCalibration(); refreshTarget(); refreshPiece(); controls();
    status(plan ? msg('Paused', '일시정지') : msg('Idle', '대기'));
    // The notice action opens the report on narrow screens, where a sticky
    // warning would otherwise obscure the proposed change and its controls.
    if (reveal && !matchMedia('(max-width: 790px)').matches) panelAction('analysis','hardware-review').run();
    else if (restored && activePanel === 'drums') get('kit-hardware').focus();
    else if (approved && activePanel === 'analysis') get('hardware-review').querySelector('summary')?.focus();
  }
}
get('hardware-accept').onclick = () => { if (pendingHardware) void changeHardware(undefined, pendingHardware); };
get('hardware-discard').onclick = () => {
  if (!pendingHardware || busy || modelBusy || exporting) return;
  clearHardwareReport();
  openPanel('drums'); get('kit-hardware').focus();
};
get<HTMLSelectElement>('kit-hardware').onchange = e => void changeHardware((e.target as HTMLSelectElement).value as KitHardwarePresetId);
get('kit-hardware-restore').onclick = () => void changeHardware();
scene.onPieceSelect=id=>{if(!id)return;get<HTMLSelectElement>('piece').value=id==='openHat'||id==='pedalHat'?'hihat':id;get<HTMLSelectElement>('target-piece').value=id==='openHat'?'hihat':id;refreshPiece();refreshTarget();};
get<HTMLSelectElement>('piece-model').onchange=e=>{const id=selectedPiece(),model=(e.target as HTMLSelectElement).value as 'standard'|'deep'|'compact';void changeEquipment(()=>scene.setPieceVisual(id,{model}),()=>{sourceReferences=sourceReferences.filter(ref=>ref.kind!=='drumPart'||ref.pieceId!==id);});};
get<HTMLInputElement>('piece-finish').oninput=e=>scene.setPieceVisual(selectedPiece(),{finish:(e.target as HTMLInputElement).value});
get<HTMLInputElement>('piece-scale').oninput=e=>{bindText(get('piece-scale-value'), `${Math.round(Number((e.target as HTMLInputElement).value)*100)}%`);};
get<HTMLInputElement>('piece-scale').onchange=e=>void changeEquipment(()=>scene.setPieceVisual(selectedPiece(),{scale:Number((e.target as HTMLInputElement).value)}));
get('piece-reset').onclick=()=>{const id=selectedPiece();void changeEquipment(()=>scene.resetPieceVisual(id),()=>{sourceReferences=sourceReferences.filter(ref=>ref.kind!=='drumPart'||ref.pieceId!==id);});};
get<HTMLInputElement>('piece-rotation').oninput=e=>{bindText(get('piece-rotation-value'), `${(e.target as HTMLInputElement).value}°`);};
get<HTMLInputElement>('piece-rotation').onchange=e=>void changeEquipment(()=>scene.setPieceVisual(selectedPiece(),{rotation:Number((e.target as HTMLInputElement).value)}));
get('piece-import').onclick=()=>get<HTMLInputElement>('model-file').click();
get<HTMLInputElement>('model-file').onchange=async e=>{
  const input=e.target as HTMLInputElement;const file=input.files?.[0];input.value='';if(!file)return;
  bindText(get('model-message'), '');const id=selectedPiece();let reference:ProjectAsset;
  if(await changeEquipment(async()=>{reference=await fileReference('drumPart',file,id);await scene.loadPieceModel(id,file);},()=>{commitProjectFile(reference,file);}))bindText(get('model-message'), raw(file.name));
};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const stickButton = get<HTMLButtonElement>('adjust-sticks');
function refreshStickButton() {
  stickButton.hidden = !(scene.rig instanceof SharedHumanoidRigAdapter &&
    scene.rig.model.getProfile().id.startsWith('vrm1:'));
  stickButton.disabled = !plan || !!opening || busy || exporting || modelBusy;
  bindText(stickButton, scene.stickFit ? msg('Undo stick path adjustment', '스틱 경로 보정 해제')
    : msg('Adjust stick paths', '스틱 경로 보정'));
}
async function adjustSticks(current: PerformancePlan, expected?: DrumProject['stickFit']) {
  const result = await engine.withRigEvaluator(current, evaluate => scene.adjustStickPaths(evaluate, expected));
  if (result.unresolved) feedback.warn(
    msg('Adjusted {0} paths. Review {1} remaining groups.', '경로 {0}건 보정, {1}개 구간 확인 필요', result.turns, result.unresolved),
    panelAction('analysis'));
  else if (!expected) feedback.success(msg('Adjusted {0} stick paths', '스틱 경로 {0}건을 보정했습니다', result.turns));
}
stickButton.onclick = async () => {
  if (!plan || stickButton.disabled || stickButton.hidden) return;
  const current = plan, time = audio?.pause() ?? 0;
  busy = true;
  controls();
  try {
    await feedback.run('layout', msg('Checking stick paths…', '스틱 경로 확인 중…'),
      msg('Stick path adjustment removed', '스틱 경로 보정을 해제했습니다'), panelAction('character', 'adjust-sticks'), async () => {
        if (scene.stickFit) scene.clearStickFit();
        else {
          await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
          await adjustSticks(current);
        }
        invalidateVideo();
        invalidateReview();
      });
  } finally {
    busy = false;
    controls();
    updateFrame(time);
    status(msg('Paused', '일시정지'));
  }
};
const gestures = get<HTMLInputElement>('performer-gesture');
const spacePreset = get<HTMLSelectElement>('space-preset');
const lighting = get<HTMLInputElement>('lighting');
const motionBlur = get<HTMLInputElement>('motion-blur');
function updateLighting() {
  const level = lighting.valueAsNumber;
  scene.setLighting(level);
  const label = Math.round(level * 100) + '%';
  get<HTMLOutputElement>('lighting-value').value = label;
  lighting.setAttribute('aria-valuetext', label);
}
gestures.onchange = () => scene.setGestures(gestures.checked);
spacePreset.onchange = () => scene.setSpace(spacePreset.value as SpacePreset);
lighting.oninput = updateLighting;
for (const input of [gestures, spacePreset, lighting, motionBlur, get('background'), get('mute-export')]) {
  input.addEventListener('input', invalidateVideo);
}
updateLighting();
let responseChosen = false;
get<HTMLInputElement>('hit-response').checked = !reducedMotion.matches;
function updateHitResponse() {
  const enabled = get<HTMLInputElement>('hit-response').checked;
  scene.setHitResponse({enabled, strength:Number(get<HTMLInputElement>('hit-strength').value)});
  if (plan) { invalidateVideo(); invalidateReview(); }
  controls();
}
get<HTMLInputElement>('hit-response').onchange = () => { responseChosen = true; updateHitResponse(); };
get<HTMLInputElement>('hit-strength').oninput = updateHitResponse;
reducedMotion.addEventListener('change', () => { controls(); if (!responseChosen) { get<HTMLInputElement>('hit-response').checked = !reducedMotion.matches; updateHitResponse(); } });
updateHitResponse();
get<HTMLInputElement>('timeline-zoom').oninput=e=>timeline.setZoom(Number((e.target as HTMLInputElement).value));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&activePanel&&!document.querySelector('dialog[open]'))get<HTMLButtonElement>('close-panel').click();});
setTheme(theme);

function preciseClockText(seconds: number) {
  const ms = Math.round(Math.abs(seconds) * 1000);
  return `${seconds < 0 ? '−' : ''}${clockText(ms / 1000)}.${String(ms % 1000).padStart(3, '0')}`;
}
function status(text: string, kind = '') { get('status').className = `status ${kind}`; bindText(get('status'), text); }
function message(text: string, error = false) { if (error) feedback.fail(text); else feedback.progress(text); }
function controls() {
  const locked = busy || !!opening;
  const loadingSong = busy || exporting || modelBusy || !!openingSong;
  strokes.sync(plan,locked||exporting||modelBusy||activePanel==='drums');
  camera.disable(locked || exporting || modelBusy || activePanel==='drums', !!opening && !busy && !exporting && !modelBusy);
  for (const id of ['play','reset','seek','export','loop','loop-start','loop-end','loop-clear']) (get(id) as HTMLButtonElement).disabled = !plan || busy || exporting || modelBusy;
  for (const id of ['replan','channel','mapping-profile','wav-import','wav-remove','wav-offset','wav-suggest','wav-ending','wav-apply','mute-export','motion-blur','space-preset','lighting','background']) (get(id) as HTMLInputElement).disabled = locked || exporting || modelBusy;
  for (const el of document.querySelectorAll<HTMLInputElement>('#tracks input')) el.disabled = locked || exporting || modelBusy;
  for (const el of document.querySelectorAll<HTMLButtonElement>('[data-camera]')) el.disabled = exporting || activePanel==='drums';
  for (const el of document.querySelectorAll<HTMLButtonElement>('[data-panel], #close-panel, #theme, #character-visible')) el.disabled=exporting || modelBusy;
  for (const el of document.querySelectorAll<HTMLInputElement>('#panel-drums input, #panel-drums select, #panel-drums button')) el.disabled=locked || exporting || modelBusy;
  for (const id of ['upload','demo-select','demo-load']) (get(id) as HTMLInputElement).disabled = loadingSong;
  for (const button of app.querySelectorAll<HTMLButtonElement>('.open-link')) button.disabled=loadingSong;
  for (const id of ['start-upload','start-demo']) get<HTMLButtonElement>(id).disabled=loadingSong;
  for (const el of document.querySelectorAll<HTMLInputElement>('#panel-character input, #panel-character select, #panel-character button')) el.disabled=locked || exporting || modelBusy;
  get<HTMLButtonElement>('character-cancel').disabled=!characterDownload;get('character-cancel').hidden=!characterDownload;
  refreshStickButton();
  gestures.disabled = exporting || modelBusy || reducedMotion.matches;
  get<HTMLInputElement>('hit-strength').disabled = exporting || modelBusy || !get<HTMLInputElement>('hit-response').checked;
  get<HTMLButtonElement>('export').disabled = !plan || locked || exporting || modelBusy;
  get<HTMLInputElement>('count-in-75').disabled = locked || exporting || modelBusy;
  get<HTMLButtonElement>('wav-remove').disabled = locked || exporting || modelBusy || !wav;
  const tail=get<HTMLButtonElement>('wav-tail');
  tail.hidden=!wavTempo||!strokes.endingCount;
  tail.disabled=locked||exporting||modelBusy;
  bindText(tail,msg('Review ending · {0}','엔딩 검토 · {0}',strokes.endingCount));
  const tempoButton=get<HTMLButtonElement>('wav-tempo');
  tempoButton.hidden=!wav||!plan;
  tempoButton.disabled=locked||exporting||modelBusy;
  tempoButton.setAttribute('aria-pressed',String(!!wavTempo));
  bindText(tempoButton,wavTempo?msg('Undo tempo sync','템포 싱크 해제'):msg('Auto-sync tempo to WAV','WAV 구간별 자동 싱크'));
  for(const id of ['wav-offset','wav-ending','wav-apply']){
    const input=get<HTMLInputElement>(id);
    input.disabled=locked||exporting||modelBusy||!wav||!!wavTempo;
    (input.closest('label')??input).hidden=!!wavTempo;
  }
  get<HTMLInputElement>('hihat-policy').disabled=locked||exporting||modelBusy;
  get<HTMLInputElement>('hihat-openness').disabled=locked||exporting||modelBusy||!get<HTMLInputElement>('hihat-policy').checked;
  get('hihat-openness-field').hidden = !get<HTMLInputElement>('hihat-policy').checked;
  for (const el of document.querySelectorAll<HTMLButtonElement>('#hardware-review button')) el.disabled = locked || exporting || modelBusy;
  const restoreHardware = get<HTMLButtonElement>('kit-hardware-restore');
  restoreHardware.hidden = !hardwareHistory.available;
  restoreHardware.disabled = locked || exporting || modelBusy || !hardwareHistory.available;
  bindText(restoreHardware, hardwareHistory.includesEdits
    ? msg('Undo hardware and later setup edits', '장착 변경과 이후 배치 조정 되돌리기')
    : msg('Undo hardware change', '장착 변경 되돌리기'));
  get<HTMLButtonElement>('kit-fit-restore').disabled=locked||exporting||modelBusy||!preFitSetup;
  for(const el of document.querySelectorAll<HTMLInputElement>('#performance-review input, #performance-review select, #performance-review button'))el.disabled=!plan||locked||exporting||modelBusy;
  for(const el of document.querySelectorAll<HTMLInputElement>('#arrangement-editor input, #arrangement-editor select, #arrangement-editor button'))el.disabled=!plan||locked||exporting||modelBusy;
  updateArrangementControls();
  for(const id of ['project-open','project-relink'])get<HTMLButtonElement>(id).disabled=locked||exporting||modelBusy;
  for(const id of ['project-save','part-save'])get<HTMLButtonElement>(id).disabled=!plan||!preparedSelection||locked||exporting||modelBusy;
  get('cancel-analysis').hidden = !busy||projectBusy||!!openingSong;
  get('cancel-fit').hidden = !fitRunning&&!setupRunning;
  bindText(get('cancel-fit'), setupRunning?msg("Cancel preparation", "준비 취소"):msg("Cancel fitting", "맞춤 취소"));
  get('export-progress').hidden = !exporting;
  youtube.update(locked || exporting || modelBusy, !!opening && !busy && !exporting && !modelBusy);
  arrival.update(busy || exporting || modelBusy);
}
let displayRequest = 0;
function updateFrame(time: number) {
  if (!plan) return;
  const request = ++displayRequest;
  const current = plan;
  if (engine.workerBacked && !opening && !audio?.playing && !strokes.playing && !exporting && !busy) {
    // Snap a paused or manually sought pose to the exact continuous time
    // after drawing the immediate display sample. Superseded replies lose.
    const t = strokes.open ? songAtOutput(time) : performanceTime(time);
    void engine.exact([t]).then(([{pose}]) => {
      if (request !== displayRequest || disposed || current !== plan || audio?.playing ||
          strokes.playing || exporting || modelBusy || busy) return;
      scene.applyPose(pose,t);
      if (activePanel === 'analysis') refreshContactInfo();
    }).catch(error => {
      if (!disposed && current === plan && request === displayRequest && error?.name !== 'AbortError') reportError(error);
    });
  }
  if(strokes.open){
    const t=songAtOutput(time),pose=engine.evaluate(t);
    if(pose)scene.applyPose(pose,t);
    return;
  }
  const score=performanceTime(time);
  camera.setTime(outputAtSong(score));
  studio.applyAt(score);
  if (activePanel==='analysis' && !opening) refreshContactInfo();
}
function refreshContactInfo() {
    const samples=scene.getRigContactSamples();
    bindText(get('contact-info'), joinMessages(samples.map(s=>msg("{0} {1} mm{2}", "{0} {1} mm{2}", [msg("L stick", "L 스틱"),msg("R stick", "R 스틱"),msg("L foot", "L 발"),msg("R foot", "R 발")][s.limb], (s.errorMeters*1000).toFixed(2), s.wristSwingDegrees===undefined?'':msg(" · wrist {0}°", " · 손목 {0}°", s.wristSwingDegrees.toFixed(1))))));
}
function fillSelection(info: MidiInfo) {
  clearAutomaticMapping();
  bindText(get('mapping-pending'), '');
  const list = get('tracks'); list.replaceChildren();
  for (const track of info.tracks.filter(t=>t.noteCount>0)) {
    const label = document.createElement('label'); label.className = 'track-option';
    const input = document.createElement('input'); input.type = 'checkbox'; input.value = String(track.index); input.checked = info.suggestedTracks.includes(track.index);
    const name = document.createElement('span'); bindText(name, track.name ? raw(track.name) : msg("Track {0}", "트랙 {0}", track.index+1));
    const count = document.createElement('small'); bindText(count, msg("{0} notes", "음표 {0}개", track.noteCount));
    label.append(input,name,count); list.append(label);
  }
  const select = get<HTMLSelectElement>('channel'); select.replaceChildren(uiOption(msg("All channels", "전체 채널"),'all'));
  const channels = [...new Set(info.tracks.flatMap(t=>t.channels))].sort((a,b)=>a-b);
  channels.forEach(c=>select.add(uiOption(msg("{0}{1}", "{0}{1}", c+1, c===9?msg(" · GM drums", " · GM 드럼"):''),String(c))));
  select.value = info.suggestedChannel === null ? 'all' : String(info.suggestedChannel);
  get('selection').hidden = false;
}
function clearAutomaticMapping() {
  get('automatic-mapping').hidden = true;
  get('mapping-provisional').hidden = true;
  get('mapping-table').hidden = true;
  bindText(get('automatic-mapping'), '');
}
async function prepare(generation: number,restoreTime=0) {
  const tracks = [...document.querySelectorAll<HTMLInputElement>('#tracks input:checked')].map(el=>Number(el.value));
  if (!tracks.length) throw new Error(msg("Select at least one track to perform.", "연주할 트랙을 하나 이상 선택해 주세요."));
  const selected = get<HTMLSelectElement>('channel').value;
  if(!get<HTMLInputElement>('hihat-openness').reportValidity())throw new Error(msg("Hi-hat openness must be between 5 and 100%.", "하이햇 열림은 5–100% 범위여야 합니다."));
  const selection:DrumProject['selection']={tracks,channel:selected==='all'?null:Number(selected),mappingProfile:get<HTMLSelectElement>('mapping-profile').value as NonNullable<DrumProject['selection']['mappingProfile']>,countInNote75:get<HTMLInputElement>('count-in-75').checked,hihatPolicy:get<HTMLInputElement>('hihat-policy').checked?'shortOpenClose':'literal',hihatOpenness:get<HTMLInputElement>('hihat-openness').valueAsNumber/100,...structuredClone(arrangement)};
  return prepareSelection(bytes!,selection,generation,restoreTime);
}
async function prepareSelection(data: Uint8Array, selection: DrumProject['selection'], generation: number, restoreTime=0, autoplay=false,
  incoming?: {client:EngineClient; commit:()=>void}) {
  const client = incoming?.client ?? engine;
  if (!openingSong) message(msg("Preparing strikes and limb motion…", "타격과 손발 동작을 준비하고 있습니다…"));
  let preview: ReturnType<SynthesisClient['prefetch']> | undefined;
  let primed: AudioContext | undefined;
  // Open the device during synthesis. A reused plan skips the draft
  // callback, so prime it in the audio step in that case.
  function warmOutput() {
    if (!autoplay || primed) return;
    try { primed = createPlaybackContext(SAMPLE_RATE); }
    catch { /* Optional warm-up. Play can still retry. */ }
  }
  let fast: OpeningPlayback | undefined;
  try {
    if (autoplay && !wav && (!plan || incoming)) fast = await client.opening(data,selection);
    const prepared=await preparePerformanceInSetup({setup:{profile:scene.getRigProfile(),kit:scene.getKitLayout()},
      candidate:()=>fast ? Promise.resolve(fast.plan) : client.plan(data,selection,false,draft=>{
        if(!wav && generation===loadGeneration){
          preview=synthesis.prefetch(draft);
          warmOutput();
          return preview.started;
        }
      }),
      audio:async candidate=>{
        if (!preview && !wav) warmOutput();
        if (!openingSong) message(wav?msg("Aligning WAV to the performance…", "WAV를 연주 시간에 맞추고 있습니다…"):msg("Preparing synthesized drum audio…", "합성 드럼 오디오를 준비하고 있습니다…"));
        const aligned=wav?alignWavToPlan(wav.buffer,candidate,wavOffset,keepWavEnding):null;
        return {buffer:aligned?.buffer??await (preview?.forPlan(candidate)??synthesis.run(candidate)),alignment:aligned?.info};},
      commit:(candidate,profile,kit)=>fast ? Promise.resolve(candidate) : client.restorePlan(candidate,profile,kit),current:()=>generation===loadGeneration,
      discard:candidate=>client.discardPreflight(candidate)}).finally(()=>preview?.dispose());
    if(!prepared || generation!==loadGeneration || disposed)return false;
    const transport = new StudioTransport(prepared.audio.buffer,wav ? undefined : prepared.plan, primed);
    primed = undefined;
    if (incoming) {
      releaseOpening();
      if (client !== engine) {
        const previous = engine;
        engine = client;
        stagedEngine = undefined;
        previous.dispose();
      }
    }
    // A successful demo switch replaces the MIDI without calling clearPerformance.
    if (plan && bytes !== data) youtube.restore();
    bindText(get('mapping-pending'), '');
    strokes.setEnding();wavTempo=undefined;
    clearHardwareHistory();
    plan = prepared.plan;preparedSelection=selection;arrangement=arrangementOf(plan);
    if(prepared.audio.alignment)showWavInfo(prepared.audio.alignment);
    buffer = prepared.audio.buffer;
    audio?.dispose(); audio = transport;
    incoming?.commit();
    opening = fast;
  } finally {
    if (opening !== fast) fast?.dispose();
    if (primed) void primed.close();
  }
  audio.setVolume(Number(get<HTMLInputElement>('volume').value));
  if (incoming || data !== bytes || !camera.replan(plan)) camera.load(plan);
  scene.setPlan(plan);audio.seek(restoreTime);youtube.attach(audio);updateFrame(audio.currentTime);invalidateVideo();
  syncTransport(buffer.duration);
  camera.focusMobile();
  get<HTMLInputElement>('seek').value = String(audio.currentTime);
  bindText(get('metric-duration'), clockText(plan.duration)); bindText(get('metric-hits'), plan.hits.length.toLocaleString()); bindText(get('metric-tempos'), String(plan.tempoCount));
  bindText(get('plan-label'), 'READY'); get('stage-empty').hidden = true;
  invalidateReview();
  if (fast) {
    bindText(get('plan-label'), 'LIVE');
    status(msg("Ready", "준비 완료"),'ready');
    bindText(get('analysis-summary'), msg('Checking motion in the background…', '백그라운드에서 연주 동작을 검토하고 있습니다…'));
    void refineOpening(fast,data,selection);
    return true;
  }
  renderDiagnostics();
  if(get('mapping-provisional').hidden && !get('analysis-badge').hidden) feedback.warn(msg('Performance ready · review the analysis', '연주 준비 완료 · 분석을 확인해 주세요'), panelAction('analysis'));
  return true;
}
function releaseOpening() {
  opening?.dispose();
  opening = undefined;
  openingReady = false;
}

async function refineOpening(player: OpeningPlayback, data: Uint8Array, selection: DrumProject['selection']) {
  // File selection alone must not supersede an unfinished active performance.
  const current = () => !disposed && opening === player;
  try {
    const {plan:canonical,sameAudio} = await engine.refine(data, selection, player);
    if (!current() || !audio || !buffer) return;
    // Even the rare replacement buffer is prepared before advertising
    // readiness. Never replace a running source to install motion.
    const replacement = sameAudio ? undefined : await synthesis.run(canonical);
    if (!current() || !audio || !buffer) return;
    if (audio.playing) {
      if (sameAudio) player.finish(songAtOutput(audio.currentTime));
      openingReady = true;
      bindText(get('plan-label'), 'LIVE · ✓');
      bindText(get('analysis-summary'), msg('Pause to edit or export.', '편집하거나 내보내려면 일시정지하세요.'));
      await player.waitForStop();
    }
    if (!current() || !audio || !buffer) return;
    releaseOpening();
    plan = canonical;
    if (replacement) replaceAudio(replacement);
    preparedSelection = selection;
    arrangement = arrangementOf(canonical);
    scene.setPlan(canonical);
    if (!camera.replan(canonical)) camera.load(canonical);
    syncTransport(buffer.duration);
    updateFrame(audio.currentTime);
    bindText(get('plan-label'), 'READY');
    invalidateReview();
    renderDiagnostics();
    if (audio.currentTime >= buffer.duration-.02) status(msg('Performance complete','연주 완료'),'ready');
    if (!get('analysis-badge').hidden) feedback.warn(msg('Performance ready · review the analysis', '연주 준비 완료 · 분석을 확인해 주세요'), panelAction('analysis'));
  } catch (error) {
    if (!current()) return;
    // Do not expose an unvalidated opening as a saved or exportable project.
    openingReady = false;
    status(msg("Needs attention", "확인 필요"),'error');
    bindText(get('plan-label'), 'LIVE');
    bindText(get('analysis-summary'), uiError(error));
    feedback.fail(uiError(error));
  } finally {
    if (!disposed) controls();
  }
}
function renderDiagnostics() {
  if(!plan)return;
  const guidance=importGuidance(plan);
  bindText(get('mapping-evidence'), joinMessages(guidance.evidence, ' '));
  get('count-in-choice').hidden=!guidance.countInCandidates;
  bindText(get('count-in-label'), msg("Interpret as count-in · {0} candidates", "카운트인으로 해석 · 후보 {0}개", guidance.countInCandidates));
  get('hihat-choice').hidden=!guidance.hasHihatChoice;
  bindText(get('hihat-candidates'), msg("Prepared tracks: {0} open hits · {1} foot strikes · {2} linked closures", "준비한 트랙: 열기 {0}개 · 발 타격 {1}개 · 연결된 닫힘 {2}개", guidance.open, guidance.foot, guidance.paired));
  get('interpretation-empty').hidden=!!guidance.countInCandidates||guidance.hasHihatChoice;
  get<HTMLInputElement>('review-time').max=String(plan.duration);
  refreshReviewCheckpoints();
  refreshFitState();
  const diagnosticList = get('diagnostic-list'); diagnosticList.replaceChildren();
  const unresolved = plan.hits.filter(h=>h.limb === null).length;
  const interpretations = plan.interpretations ?? [];
  const countIn = interpretations.filter(event=>event.kind==='countIn').length;
  const unmapped = interpretations.filter(event=>event.kind==='unmapped').length;
  const omitted=interpretations.filter(event=>event.kind==='omitted').length;
  const {pathWarnings,details}=reviewDiagnostics(plan.diagnostics);
  const warnings=unmapped+unresolved+pathWarnings;bindText(get('analysis-badge'), warnings?` ${warnings}`:'');get('analysis-badge').hidden=!warnings;
  bindText(get('analysis-summary'), warnings?msg("{0} unmapped · {1} unassigned motions · {2} motion diagnostics", "미매핑 {0}개 · 동작 미배정 {1}개 · 동작 진단 {2}개", unmapped, unresolved, pathWarnings):msg("All strikes have assigned motion. Run a separate path review.", "모든 타격에 동작이 배정되었습니다. 경로 검수는 별도로 실행하세요."));
  bindText(get('source-summary'), warnings?msg("{0} items need attention · see Analysis.", "확인할 항목 {0}개 · 분석에서 확인하세요.", warnings):'');get('source-analysis').hidden=!warnings;
  bindText(get('interpretation-summary'), msg("{0} · {1} count-in · {2} controls · {3} unmapped · {4} omitted · {5} hand overrides · {6} unassigned motions", "{0} · 카운트인 {1}개 · 제어 {2}개 · 미매핑 {3}개 · 제외 {4}개 · 손 지정 {5}개 · 동작 미배정 {6}개", mappingLabel(plan.mappingProfile), countIn, interpretations.filter(event=>event.kind==='control').length, unmapped, omitted, Object.keys(plan.handOverrides??{}).length, unresolved));
  get('diagnostics').hidden = !plan.diagnostics.length;
  bindText(get('diagnostic-summary'), msg("{0} diagnostics{1}", "분석 알림 {0}개{1}", plan.diagnostics.length, unresolved?msg(" · {0} unassigned hits", " · 표현하지 못한 타격 {0}개", unresolved):''));
  for (const item of details) {
    const li=document.createElement('li'), detail=document.createElement('details'), summary=document.createElement('summary');
    const hit=item.hitId!==undefined?plan.hits[item.hitId]:undefined;
    bindText(summary,joinMessages([raw(item.time!==undefined?preciseClockText(item.time):'—'), diagnosticTitle(item.code), ...(hit?[raw(`${hit.pieceId??hit.instrument} (${hit.note})`)]:[])]));
    detail.append(summary);
    const explanation=document.createElement('p');bindText(explanation,engineMessage(item.message));detail.append(explanation);
    if(hit){const related=plan.hits.filter(other=>other.timeUs===hit.timeUs&&other.time===hit.time);const source=document.createElement('p');bindText(source,msg('MIDI tick {0} · simultaneous hits: {1}', 'MIDI tick {0} · 동시 타격: {1}',hit.tick,raw(related.map(other=>`${other.pieceId??other.instrument} (${other.note})`).join(', '))));detail.append(source);}
    if(item.time!==undefined){const jump=document.createElement('button');bindText(jump,msg('Go to time','해당 시각으로 이동'));jump.onclick=()=>{if(!plan||busy||exporting||modelBusy)return;const time=outputAtSong(item.time!);seekScore(time);};detail.append(jump);}
    li.append(detail);diagnosticList.append(li);
  }
  if(plan.diagnostics.length>details.length){const li=document.createElement('li');bindText(li, msg("{0} more diagnostics", "외 {0}개 알림", plan.diagnostics.length-details.length));diagnosticList.append(li);}
  status(msg("Ready", "준비 완료"),'ready'); timeline.resize();
}
function clearPerformance(replacement?:Uint8Array) {
  releaseOpening();
  notifications.invalidate('bookmark-play');
  if (plan) youtube.restore();
  strokes.setEnding();wavTempo=undefined;
  clearHardwareHistory();
  preparedSelection=null;audio?.dispose(); audio=null; buffer=null; plan=null;invalidateReview();
  camera.load();
  if (replacement) engine.beginMidiImport(replacement);
  else engine.clearPerformance();
  scene.clearPlan();void refreshIdlePose(); wavAlignmentInfo=undefined;showWavInfo();
  for (const id of ['metric-duration','metric-hits','metric-tempos','plan-label']) bindText(get(id), '—');
  for (const id of ['duration','current-time']) bindText(get(id), '00:00');
  get('stage-empty').hidden=!!openingSong; showSongTitle(''); refreshLoop(); get('diagnostics').hidden=true; bindText(get('interpretation-summary'), '');
  bindText(get('analysis-summary'), msg("Load MIDI to see analysis results.", "MIDI를 불러오면 분석 결과를 확인할 수 있습니다."));get('analysis-badge').hidden=true;bindText(get('source-summary'), '');get('source-analysis').hidden=true;
  get<HTMLInputElement>('seek').value='0'; timeline.setPlan(null);
  setButtonIcon(get('play'), 'play'); bindAttribute(get('play'), 'aria-label', msg("Play", "재생"));
  invalidateVideo();
  timeline.resize();
}
async function loadFile(data: Uint8Array, name: string, fromDock = false) {
  if (busy || exporting || modelBusy) return;
  notifications.invalidate('midi-start');
  const pendingVideo = !fromDock && !plan ? videoId(get<HTMLInputElement>('youtube-url').value) : undefined;
  notifications.invalidate('audio'); notifications.invalidate('review'); notifications.invalidate('project'); notifications.invalidate('project-save');
  if (fromDock) return loadFileWork(data,name,true);
  await feedback.run('performance', msg('Importing MIDI…', 'MIDI를 불러오는 중…'), msg('MIDI ready', 'MIDI를 불러왔습니다'), panelAction('source', 'mapping-profile'), () => loadFileWork(data,name,false));
  if (bytes!==data || !plan || disposed) return;
  arrival.localMidi(data,name);
  if (pendingVideo && pendingVideo===videoId(get<HTMLInputElement>('youtube-url').value)) youtube.connectVideo(pendingVideo);
}

function commitMidiSource(data:Uint8Array, file:File, reference:ProjectAsset, info:MidiInfo, selection:DrumProject['selection']) {
  pendingProject=null;
  get('project-relink').hidden=true;
  bindText(get('project-message'),'');
  notifications.invalidate('bookmark-play');
  fileName=file.name;
  bytes=data;
  commitProjectFile(reference,file);
  bindText(get('file-name'), raw(fileName));
  bindText(get('file-detail'), msg("{0} KiB · analyzed in your browser", "{0} KiB · 브라우저에서 분석", (data.byteLength/1024).toFixed(1)));
  clearAutomaticMapping();
  fillSelection(info);
  get<HTMLSelectElement>('mapping-profile').value=selection.mappingProfile!;
  get<HTMLInputElement>('count-in-75').checked=false;
  get<HTMLInputElement>('hihat-policy').checked=false;
  get<HTMLInputElement>('hihat-openness').value='20';
  const analysis=info.mappingAnalysis;
  bindText(get('automatic-mapping'), analysis.ambiguous ? msg('Provisional choice · interpretations differ. Review MIDI settings.', '임시 선택 · 해석이 다릅니다. MIDI 설정을 확인하세요.') : msg('Compared supported notes; this does not identify the exporter.', '지원 음표 수를 비교한 결과이며 제작 프로그램 식별 결과는 아닙니다.'));
  const rows=get('mapping-comparison');rows.replaceChildren();
  for(const candidate of analysis.candidates){const row=document.createElement('tr'),name=document.createElement('th'),count=document.createElement('td');name.scope='row';name.textContent=mappingLabel(candidate.profile);count.textContent=`${candidate.mapped} / ${analysis.totalNotes}`;row.append(name,count);rows.append(row);}
  get('mapping-table').hidden=false;
  get('mapping-provisional').hidden=!info.mappingAnalysis.ambiguous;
  if(info.mappingAnalysis.ambiguous)feedback.warn(msg('Choose the drum mapping', '드럼 매핑을 확인해 주세요'), panelAction('source', 'mapping-profile'), true);
  else if (!openingSong) feedback.success(msg('MIDI ready · {0}', 'MIDI 준비 완료 · {0}', mappingLabel(selection.mappingProfile!)));
  get('automatic-mapping').hidden=false;
  if(info.mappingAnalysis.ambiguous){openPanel('source');get<HTMLDetailsElement>('midi-settings').open=true;}
}

function midiStartError(detail: string) {
  // The landing form owns its visible validation until Studio takes over.
  if (document.getElementById('landing')) return;
  notifications.post('midi-start','error',{
    title:msg('Could not prepare the performance','연주를 준비하지 못했습니다'),
    detail,action:panelAction('source','upload'),
  });
}
async function loadFileWork(data: Uint8Array, name: string, fromDock: boolean) {
  if (busy || exporting || modelBusy) return;
  const generation = ++loadGeneration;
  const current = () => !disposed && generation===loadGeneration;
  // Keep the verified same-file fast path. A different input owns an
  // isolated client until parsing, planning and audio setup all succeed.
  const same = bytes?.length===data.length && bytes.every((n,i)=>data[i]===n);
  const client = opening || (plan && !same) ? new EngineClient() : engine;
  if (client!==engine) stagedEngine=client;
  audio?.pause();
  busy=true;controls();status(msg("Analyzing", "분석 중"),'working');
  try {
    if(data.byteLength>MAX_FILE_BYTES)throw new Error(msg("The file exceeds 10 MiB. Export a shorter section.", "파일이 10 MiB를 초과합니다. 더 짧은 구간으로 내보내 주세요."));
    if(client!==engine) await client.setSetup(scene.getRigProfile(),scene.getKitLayout());
    if(!current()) return;
    const file=new File([Uint8Array.from(data)],name,{type:'audio/midi'});
    if (!openingSong) message(msg("Reading MIDI tracks and tempo…", "MIDI의 트랙과 템포를 읽고 있습니다…"));
    const [info,reference]=await Promise.all([client.inspect(data),fileReference('midi',file)]);
    if(!current())return;
    const selection=automaticImportSelection(info);
    await prepareSelection(data,selection,generation,0,fromDock,{
      client,commit:()=>commitMidiSource(data,file,reference,info,selection),
    });
  } catch(error) {
    if(!current())return;
    const detail=msg("{0}{1}", "{0}{1}", uiError(error), plan?msg(" The previous performance and settings are preserved.", " 기존 연주와 설정은 유지됩니다."):'');
    if (fromDock) midiStartError(detail);
    else message(detail,true);
    status(plan?msg("Paused","일시정지"):msg("Needs attention", "확인 필요"),plan?'':'error');
  } finally {
    if(client!==engine && stagedEngine===client) { stagedEngine=undefined; client.dispose(); }
    if(current()){busy=false;controls();}
  }
}

async function loadSelectedDemo(id: DemoId) {
  if (busy || exporting || modelBusy) return;

  return feedback.run('performance', msg('Preparing demo…', '데모 준비 중…'), msg('Demo ready', '데모를 준비했습니다'), panelAction('analysis'), () => loadSelectedDemoWork(id));
}
async function loadSelectedDemoWork(id: DemoId) {
  if(busy||exporting||modelBusy)return;
  const generation=++loadGeneration,controller=new AbortController();
  demoController=controller;audio?.pause();busy=true;controls();status(msg("Preparing demo", "데모 준비 중"),'working');
  message(msg("Reading demo file…", "데모 파일을 읽고 있습니다…"));
  try {
    const demo=await loadDemo(id,undefined,(input,init)=>fetch(input,{...init,signal:controller.signal}));
    if(generation!==loadGeneration)return;
    if(demo.bytes.byteLength>MAX_FILE_BYTES)throw new Error(msg("The demo file exceeds 10 MiB.", "데모 파일이 10 MiB를 초과합니다."));
    const file=new File([Uint8Array.from(demo.bytes)],demo.filename,{type:'audio/midi'});
    const reference=await fileReference('midi',file);
    if(generation!==loadGeneration)return;
    const info=await engine.inspect(demo.bytes);
    if(generation!==loadGeneration)return;
    if(!info.suggestedTracks.length)throw new Error(msg("No playable track was found in the demo.", "데모에서 연주할 트랙을 찾지 못했습니다."));
    const selection:DrumProject['selection']={
      channel:null,mappingProfile:'gm',countInNote75:false,hihatPolicy:'literal',hihatOpenness:.2,
      omittedSourceEventIds:[],handOverrides:{},...demo.selection,tracks:info.suggestedTracks,
    };
    if(!await prepareSelection(demo.bytes,selection,generation))return;
    // Source bytes, directives and file references change only after plan/audio preflight.
    notifications.invalidate('review');notifications.invalidate('project');notifications.invalidate('project-save');notifications.invalidate('audio');
    pendingProject=null;get('project-relink').hidden=true;bindText(get('project-message'),'');
    bytes=demo.bytes;fileName=demo.filename;commitProjectFile(reference,file);
    showSongTitle(fileName);
    bindText(get('file-name'), raw(demo.filename));
    bindText(get('file-detail'), msg("{0} KiB · demo", "{0} KiB · 데모", (demo.bytes.byteLength/1024).toFixed(1)));
    fillSelection(info);
    get<HTMLSelectElement>('channel').value=selection.channel===null?'all':String(selection.channel);
    get<HTMLSelectElement>('mapping-profile').value=selection.mappingProfile!;
    get<HTMLInputElement>('count-in-75').checked=selection.countInNote75!;
    get<HTMLInputElement>('hihat-policy').checked=selection.hihatPolicy==='shortOpenClose';
    get<HTMLInputElement>('hihat-openness').value=String(selection.hihatOpenness!*100);
    get<HTMLSelectElement>('demo-select').value=id;
  } catch(error) {
    if(generation!==loadGeneration)return;
    message(msg("{0}{1}", "{0}{1}", uiError(error), plan?msg(" The previous performance and settings are preserved.", " 기존 연주와 설정은 유지됩니다."):''),true);
    status(msg("Demo needs attention", "데모 확인 필요"),'error');
  } finally {
    if(demoController===controller)demoController=null;
    if(generation===loadGeneration){busy=false;controls();}
  }
}

function showWavInfo(info?: WavAlignmentInfo) {
  if(info)wavAlignmentInfo=info;
  if(!plan)wavAlignmentInfo=undefined;
  info=info??wavAlignmentInfo;
  const suggested=wav&&plan?suggestWavOffset(wav.tempos,plan):null;
  const suggestion=get<HTMLButtonElement>('wav-suggest');
  suggestion.hidden=!!wavTempo || suggested===null || suggested===wavOffset;
  if(suggested!==null)bindText(suggestion,msg('Use tempo markers · {0} s','템포 표시로 입력 · {0}초',suggested.toFixed(3)));
  if(!wav){wavAlignmentInfo=undefined;bindText(get('audio-details'), '');bindText(get('wav-info'), msg("Synthesized drums", "합성 드럼"));return;}
  const parts=[raw(wav.name), msg("{0} s", "{0}초", wav.buffer.duration.toFixed(2)), msg("Start {0} s", "시작 {0}초", (wavTempo?0:wavOffset).toFixed(3))];
  if(info){
    if(info.copiedSeconds===0)parts.push(msg("Warning: no overlap with the current song; the result is silent", "주의: 현재 곡 범위와 겹치지 않아 전체 무음"));
    if(info.trimmedStartSeconds>0)parts.push(msg("{0} s trimmed from start", "앞 {0}초 잘림", info.trimmedStartSeconds.toFixed(2)));
    if(info.trimmedEndSeconds>0)parts.push(msg("{0} s trimmed from end", "뒤 {0}초 잘림", info.trimmedEndSeconds.toFixed(2)));
    if(info.trailingSilenceSeconds>.001)parts.push(msg("{0} s trailing silence", "끝 무음 {0}초", info.trailingSilenceSeconds.toFixed(2)));
  }else parts.push(msg("Applied once MIDI is prepared", "MIDI를 준비하면 적용됩니다"));
  bindText(get('audio-details'), joinMessages(parts));
  bindText(get('wav-info'), joinMessages(parts.slice(0, 3)));
  if(info?.copiedSeconds===0){bindText(get('wav-info'),msg('WAV does not overlap the song', 'WAV가 곡 범위와 겹치지 않습니다'));feedback.warn(msg('WAV alignment needs attention', 'WAV 시작 위치를 확인해 주세요'),panelAction('source','wav-offset'),true);}
}
function refreshLoop() {
  const enabled = audio?.looping ?? false;
  get('loop').setAttribute('aria-pressed', String(enabled));
  get('loop-range').hidden = !enabled;
  if (!audio) return;
  const { start, end } = audio.loopRange;
  const overview = get('timeline-overview');
  overview.style.setProperty('--loop-start', `${start / audio.buffer.duration * 100}%`);
  overview.style.setProperty('--loop-end', `${end / audio.buffer.duration * 100}%`);
  get('loop-start-time').textContent = preciseClockText(start);
  get('loop-end-time').textContent = preciseClockText(end);
}
async function editLoop(action: 'toggle' | 'start' | 'end' | 'clear') {
  if (!audio || !plan || busy || exporting || modelBusy) return;
  const current = audio;
  const range = { ...current.loopRange };
  if (action === 'start' || action === 'end') range[action] = current.currentTime;
  if (action === 'clear') { range.start = 0; range.end = current.buffer.duration; }
  try {
    await current.setLoop(action === 'toggle' ? !current.looping : true, range);
  } catch (error) {
    if (audio === current) notifications.post('loop', 'warning', { title: uiError(error) });
  }
  if (audio === current) refreshLoop();
}
get('loop').onclick = () => editLoop('toggle');
get('loop-start').onclick = () => editLoop('start');
get('loop-end').onclick = () => editLoop('end');
get('loop-clear').onclick = () => editLoop('clear');

function timelineDuration(duration:number){
  return wavTempo&&plan?Math.max(outputDuration(plan),outputAtSong(tempoTime(songAtOutput(duration),wavTempo,'video'))):duration;
}
function syncTransport(duration:number) {
  showSongTitle(fileName);
  refreshLoop();
  get<HTMLInputElement>('seek').max=String(duration);
  strokes.alignMarkers(timelineDuration(duration));
  bindText(get('duration'),clockText(duration));
  timeline.setPlan(plan,timelineDuration(duration));
}
function replaceAudio(next:AudioBuffer,time=audio?.pause()??0) {
  audio?.dispose();buffer=next;audio=new StudioTransport(next,wav ? undefined : plan ?? undefined);audio.setVolume(Number(get<HTMLInputElement>('volume').value));audio.seek(time);youtube.attach(audio);syncTransport(next.duration);invalidateVideo();updateFrame(audio.currentTime);status(msg("Paused", "일시정지"));
}
get('wav-import').onclick=()=>get<HTMLInputElement>('wav-file').click();
get<HTMLInputElement>('wav-file').onchange=async event=>{
  const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';
  if(!file||busy||exporting||modelBusy)return;
  const generation=++loadGeneration,time=audio?.pause()??0;busy=true;controls();status(plan?msg("Paused", "일시정지"):msg("Idle", "대기"));bindText(get('wav-info'), msg("Reading WAV…", "WAV를 읽고 있습니다…"));
  try{
    const candidate=await loadLocalWav(file);if(generation!==loadGeneration)return;
    const aligned=plan?alignWavToPlan(candidate.buffer,plan,wavOffset,keepWavEnding):null;
    const reference=await fileReference('wav',file);if(generation!==loadGeneration)return;
    strokes.setEnding();wavTempo=undefined;wav=candidate;commitProjectFile(reference,file);if(aligned)replaceAudio(aligned.buffer,time);showWavInfo(aligned?.info);
  }catch(error){if(generation===loadGeneration){showWavInfo();message(uiError(error),true);}}
  finally{if(generation===loadGeneration){busy=false;controls();}}
};
get('wav-tail').onclick=strokes.openEnding;
function applyWavClock(source:AudioBuffer,score:PerformancePlan,points:typeof wavTempo,time:number){
  const aligned=alignWavToPlan(source,score,wavOffset,keepWavEnding,points);
  const picks=points?wavEnding(source,points,score.hits.at(-1)?.time??NaN,score.kit):[];
  youtube.disconnect();
  wavTempo=points;
  strokes.setEnding(points?source:undefined,picks);
  replaceAudio(aligned.buffer,time);
  showWavInfo(aligned.info);
}
get('wav-tempo').onclick=async()=>{
  if(!wav||!plan||busy||exporting||modelBusy)return;
  const source=wav.buffer,score=plan,undo=!!wavTempo;
  strokes.close();
  const time=audio?.pause()??0;
  const controller=tempoJob=new AbortController(),{signal}=controller;
  busy=true;controls();status(msg('Paused','일시정지'));
  await feedback.run('audio',msg('Matching drum timing…','드럼 타이밍 분석 중…'),
    undo?msg('Manual timing restored','수동 싱크로 복원했습니다'):msg('Tempo synced to WAV','WAV에 템포를 맞췄습니다'),
    panelAction('source','wav-tempo'),async()=>{
      if(source.duration<12&&!undo){
        feedback.warn(msg('Choose a recording from 12 seconds to 7 minutes.', '12초~7분 길이의 음원을 선택하세요.'),panelAction('source','wav-import'));
        return;
      }
      const points=undo?undefined:await analyseRecording({recording:{buffer:source,videoId:'',delay:0}},score,signal,true);
      if(signal.aborted||plan!==score||wav?.buffer!==source)return;
      if(!undo&&!points){
        feedback.warn(msg('No reliable match. Check the drum recording.','싱크를 찾지 못했습니다. 드럼 음원을 확인하세요.'),panelAction('source','wav-import'));
        return;
      }
      applyWavClock(source,score,points??undefined,time);
    });
  if(tempoJob===controller)tempoJob=undefined;
  if(!signal.aborted){busy=false;controls();}
};
get('wav-suggest').onclick=()=>{
  if(!wav||!plan||busy||exporting||modelBusy)return;
  const suggestion=suggestWavOffset(wav.tempos,plan);
  if(suggestion===null)return;
  const field=get<HTMLInputElement>('wav-offset');
  field.value=suggestion.toFixed(3);
  field.focus();
};
get('wav-apply').onclick=()=>{
  if(!wav||busy||exporting||modelBusy)return;
  const field=get<HTMLInputElement>('wav-offset');if(!field.reportValidity())return;
  try{const next=field.valueAsNumber,ending=get<HTMLInputElement>('wav-ending').checked;
    const aligned=plan?alignWavToPlan(wav.buffer,plan,next,ending):null;
    if(!Number.isFinite(next)||Math.abs(next)>300)throw new Error(msg("WAV start offset must be between −300 and 300 seconds.", "WAV 시작 위치는 −300–300초 범위여야 합니다."));
    strokes.setEnding();wavTempo=undefined;wavOffset=next;keepWavEnding=ending;if(aligned)replaceAudio(aligned.buffer);showWavInfo(aligned?.info);
  }catch(error){message(uiError(error),true);}
};
get('wav-remove').onclick=async()=>{
  if(!wav||busy||exporting||modelBusy)return;
  const generation=++loadGeneration,time=audio?.pause()??0;busy=true;controls();status(plan?msg("Paused", "일시정지"):msg("Idle", "대기"));
  try{const next=plan?await synthesis.run(plan):null;if(generation!==loadGeneration)return;
    strokes.setEnding();wavTempo=undefined;wav=null;sourceReferences=sourceReferences.filter(ref=>ref.kind!=='wav');wavOffset=0;keepWavEnding=false;get<HTMLInputElement>('wav-ending').checked=false;get<HTMLInputElement>('wav-offset').value='0';if(next)replaceAudio(next,time);showWavInfo();
  }catch(error){if(generation===loadGeneration)message(uiError(error),true);}
  finally{if(generation===loadGeneration){busy=false;controls();}}
};

function updateArrangementControls() {
  const id=get<HTMLSelectElement>('arrangement-event').value;
  const meaning=plan?.interpretations?.find(event=>event.sourceEventId===id);
  const locked=!plan||!!opening||busy||exporting||modelBusy;
  get<HTMLButtonElement>('arrangement-apply').disabled=locked||!meaning;
  get<HTMLInputElement>('arrangement-omit').disabled=locked||!meaning;
  get<HTMLSelectElement>('arrangement-hand').disabled=locked||get<HTMLInputElement>('arrangement-omit').checked||meaning?.kind!=='strike'||!meaning.instrument||['kick','pedalHat'].includes(meaning.instrument);
  get<HTMLButtonElement>('arrangement-reset').disabled=locked||(!arrangement.omittedSourceEventIds.length&&!Object.keys(arrangement.handOverrides).length);
}
function selectArrangementEvent(id:string) {
  if(!plan)return;
  const selected=noteSources(plan).find(event=>event.id===id);if(!selected)return;
  const names=new Map(createTimelineNotes(plan).map(note=>[note.id,note]));
  const group=nearestNoteGroup(plan,selected.timeUs/1e6),select=get<HTMLSelectElement>('arrangement-event');
  select.replaceChildren(...group.map(event=>uiOption(msg('{0} · {1} · track {2}', '{0} · {1} · 트랙 {2}', names.get(event.id)?.name??msg('Note', '음표'), event.message.kind==='noteOn'?event.message.key:'', event.track+1),event.id)));
  select.value=id;
  const meaning=plan.interpretations?.find(event=>event.sourceEventId===id),hit=plan.hits.find(event=>event.sourceEventId===id);
  bindText(get('arrangement-detail'), msg("{0} s · tick {1} · source {2} · velocity {3} · {4}", "{0}초 · tick {1} · 원본 {2} · Velocity {3} · {4}", (selected.timeUs/1e6).toFixed(6), selected.tick, id, selected.message.kind==='noteOn'?selected.message.velocity:'', meaning?.kind==='omitted'?msg("Omitted from performance", "연주에서 제외"):hit?.limb==null?msg("No assigned motion", "동작 없음"):[msg("Left hand", "왼손"),msg("Right hand", "오른손"),msg("Left foot", "왼발"),msg("Right foot", "오른발")][hit.limb]));
  get<HTMLInputElement>('arrangement-omit').checked=meaning?.kind==='omitted';
  get<HTMLSelectElement>('arrangement-hand').value=plan.handOverrides?.[id]===undefined?'auto':String(plan.handOverrides[id]);
  updateArrangementControls();
}
get<HTMLSelectElement>('arrangement-event').onchange=event=>selectArrangementEvent((event.target as HTMLSelectElement).value);
get<HTMLInputElement>('arrangement-omit').onchange=updateArrangementControls;
get('arrangement-nearest').onclick=()=>{
  if(!plan)return;const group=nearestNoteGroup(plan,performanceTime(audio?.currentTime??PRE_ROLL));
  if(group.length){selectArrangementEvent(group[0].id);jumpToSongTime(group[0].timeUs/1e6);}
};
for(const [id,direction] of [['arrangement-previous',-1],['arrangement-next',1]] as const)get(id).onclick=()=>{
  if(!plan)return;
  const notes=noteSources(plan),selected=notes.find(event=>event.id===get<HTMLSelectElement>('arrangement-event').value);
  const time=selected?.timeUs??(performanceTime(audio?.currentTime??PRE_ROLL))*1e6;
  const event=(direction<0?notes.reverse():notes).find(event=>direction*(event.timeUs-time)>0);
  if(event){selectArrangementEvent(event.id);jumpToSongTime(event.timeUs/1e6);}
};
async function applyArrangement(next:Arrangement) {
  if (busy || exporting || modelBusy) return;

  return feedback.run('performance', msg('Preparing note edits…', '음표 편집 준비 중…'), msg('Note edits applied', '음표 편집을 적용했습니다'), panelAction('analysis'), () => applyArrangementWork(next));
}
async function applyArrangementWork(next:Arrangement) {
  if(!plan||!preparedSelection||!bytes||busy||exporting||modelBusy)return;
  const oldPlan=plan,oldSelection=preparedSelection,time=audio?.pause()??0,selectedId=get<HTMLSelectElement>('arrangement-event').value;
  busy=true;projectBusy=true;controls();status(msg("Preparing note edits", "음표 편집 준비 중"),'working');
  let candidate:PerformancePlan|undefined;
  try {
    const selection={...structuredClone(oldSelection),...next};
    candidate=await engine.plan(bytes,selection,false);
    const aligned=wav?alignWavToPlan(wav.buffer,candidate,wavOffset,keepWavEnding,wavTempo):null;
    const nextBuffer=aligned?.buffer??await synthesis.run(candidate);
    const restored=await engine.restorePlan(candidate,scene.getRigProfile(),scene.getKitLayout());
    if(oldPlan.hits.at(-1)?.time!==restored.hits.at(-1)?.time)strokes.setEnding();
    clearHardwareHistory();
    plan=restored;preparedSelection=selection;arrangement=arrangementOf(restored);invalidateReview();
    scene.setPlan(plan);camera.replan(plan);replaceAudio(nextBuffer,time);showWavInfo(aligned?.info);invalidateVideo();
    bindText(get('metric-hits'), plan.hits.length.toLocaleString());renderDiagnostics();
    selectArrangementEvent(selectedId);
    bindText(get('arrangement-status'), '');
  } catch(error){
    plan=oldPlan;preparedSelection=oldSelection;
    reportError(error, 'arrangement-status');
    status(msg("Edits need attention", "편집 확인 필요"),'error');
  } finally {if(candidate)engine.discardPreflight(candidate);busy=false;projectBusy=false;controls();updateFrame(time);}
}
get('arrangement-apply').onclick=()=>{
  if(!plan)return;
  try{void applyArrangement(withArrangementEdit(plan,get<HTMLSelectElement>('arrangement-event').value,get<HTMLInputElement>('arrangement-omit').checked,get<HTMLSelectElement>('arrangement-hand').value as 'auto'|'0'|'1'));}
  catch(error){reportError(error, 'arrangement-status');}
};
get('arrangement-reset').onclick=()=>void applyArrangement({omittedSourceEventIds:[],handOverrides:{}});

function jumpToSongTime(time: number) {
  if(!plan||busy||exporting||modelBusy||!Number.isFinite(time))return;
  const songTime=Math.max(-PRE_ROLL,Math.min(plan.duration,time));
  audio?.pause();seekScore(outputAtSong(songTime));
  get<HTMLInputElement>('review-time').value=songTime.toFixed(3);status(msg("Paused", "일시정지"));
}
function refreshReviewCheckpoints() {
  const select=get<HTMLSelectElement>('review-checkpoint'),selected=select.value;
  select.replaceChildren(uiOption(msg('Review checkpoint…','검수 시점…'),''));
  if(plan)for(const point of reviewCheckpoints(plan))select.add(uiOption(point.label,String(point.time)));
  select.value=[...select.options].some(option=>option.value===selected)?selected:'';
}
get<HTMLSelectElement>('review-checkpoint').onchange=()=>{
  const value=get<HTMLSelectElement>('review-checkpoint').value;if(value!==''&&plan){jumpToSongTime(Number(value));currentReviewMeasurement();}
};
get('review-jump').onclick=()=>{
  const field=get<HTMLInputElement>('review-time');if(field.reportValidity())jumpToSongTime(field.valueAsNumber);
};
for(const [id,direction] of [['review-previous',-1],['review-next',1]] as const)get(id).onclick=()=>{
  if(!plan)return;
  const songTime=performanceTime(audio?.currentTime??PRE_ROLL);
  const hits=direction<0?[...plan.hits].reverse():plan.hits;
  const hit=hits.find(candidate=>direction*(candidate.time-songTime)>.000001);
  if(hit)jumpToSongTime(hit.time);
};
async function currentReviewMeasurement() {
  if (!plan || opening) return;
  const current = plan, outputTime=audio?.pause()??0, songTime=performanceTime(outputTime);
  updateFrame(outputTime);
  const request = displayRequest;
  const result = await engine.exact([songTime],true).catch(error => {
    if (current===plan && error?.name!=='AbortError') reportError(error,'review-measurement');
  });
  if (!result || plan!==current || request!==displayRequest || audio?.playing || exporting || modelBusy) return;
  const [{pose,inspection:proxy}] = result;
  scene.applyPose(pose,songTime);
  const contacts=scene.getRigContactSamples();
  bindText(get('review-measurement'), msg("Song {0} s · {1}{2}", "곡 {0}초 · {1}{2}", songTime.toFixed(3), joinMessages(contacts.map(sample=>msg("{0} {1} mm", "{0} {1} mm", [msg("L stick", "L 스틱"),msg("R stick", "R 스틱"),msg("L foot", "L 발"),msg("R foot", "R 발")][sample.limb], (sample.errorMeters*1000).toFixed(2)))), proxy?msg(" · proxy clearance: torso {0} cm / arms {1} cm / sticks {2} cm{3}{4}{5} (negative values indicate possible intersections)", " · 근사 간격: 몸통 {0} cm / 양팔 {1} cm / 스틱 {2} cm{3}{4}{5} (음수는 침범 후보)", (proxy.torsoClearanceMeters*100).toFixed(1), (proxy.armClearanceMeters*100).toFixed(1), (proxy.stickClearanceMeters*100).toFixed(1), proxy.equipmentClearanceMeters!==undefined?msg(" / equipment {0} cm", " / 장비 {0} cm", (proxy.equipmentClearanceMeters*100).toFixed(1)):'', proxy.crossClearanceMeters!==undefined?msg(' / arm–stick {0} cm',' / 팔–스틱 {0} cm',(proxy.crossClearanceMeters*100).toFixed(1)):'', proxy.intentionalStickContact?msg(" · count-in shaft contact", " · 카운트인 몸통 접촉"):'') : ''));
  bindText(get('review-posture'), joinMessages(contacts.filter(sample=>sample.limb<2).map(sample=>msg('{0}: upper arm {1}° · elbow {2}° · wrist {3}°', '{0}: 상완 {1}° · 팔꿈치 {2}° · 손목 {3}°', sample.limb===0?msg('Left','왼쪽'):msg('Right','오른쪽'), sample.upperArmElevationDegrees?.toFixed(0)??'—', sample.elbowInteriorDegrees?.toFixed(0)??'—', sample.wristSwingDegrees?.toFixed(0)??'—'))));
  if(proxy?.toolEquipmentClearanceMeters!==undefined&&proxy.toolPairClearanceMeters!==undefined)bindText(get('review-measurement'),joinMessages([
    boundText(get('review-measurement')),
    msg('Whole sticks: equipment {0} mm / other stick {1} mm. Body overlaps are advisory.', '스틱 전체: 악기 {0} mm / 반대 스틱 {1} mm. 신체 겹침은 참고 경고입니다.',(proxy.toolEquipmentClearanceMeters*1000).toFixed(1),(proxy.toolPairClearanceMeters*1000).toFixed(1))
  ]));
  const impacts=scene.getImpactMeasurements();
  const parts = { stickTip: msg('stick tip','스틱 끝'), stickBead: msg('bead surface','팁 옆면'), stickShoulder: msg('stick shoulder','스틱 숄더'),
    stickShaft: msg('stick shaft','스틱 몸통'), sole: msg('pedal / sole','페달 · 발바닥'), beater: msg('beater','비터') };
  bindText(get('review-impact'), impacts.length ? msg('Impact marker → planned surface: {0}', '타격 기준점 → 계획 표면: {0}',
    joinMessages(impacts.map(impact => {
      const measured = msg('{0} / {1} {2} mm', '{0} / {1} {2} mm', raw(impact.pieceId ?? 'count-in'), parts[impact.toolPart], (impact.errorMeters*1000).toFixed(2));
      return impact.shaftElevationDegrees === null ? measured : msg('{0} · shaft elevation {1}°', '{0} · 스틱 고도각 {1}°', measured, impact.shaftElevationDegrees.toFixed(1));
    }))) : msg('Use Previous / Next hit to measure a planned impact.', '계획 타격을 계측하려면 이전 / 다음 타격으로 이동하세요.'));
  return { songTime, outputTime, contacts, impacts, proxy, pose:pose?Array.from(pose):null, sampledReview:poseReview };
}
get('review-current').onclick=()=>{if(plan&&!busy&&!exporting&&!modelBusy){currentReviewMeasurement();status(msg("Paused", "일시정지"));}};
get('review-trace-hide').onclick=()=>scene.setStickTrace(null);
get('review-trace').onclick=async()=>{
  if(!plan||opening||busy||exporting||modelBusy)return;
  const current=plan,outputTime=audio?.pause()??0,center=performanceTime(outputTime);
  const start=Math.max(-PRE_ROLL,center-.3),end=Math.min(plan.duration,center+.3),paths:[Vec3[],Vec3[]]=[[],[]];
  try {
    const times=Array.from({length:37},(_,i)=>start+(end-start)*i/36);
    const frames=await engine.exact(times);
    if (plan!==current || audio?.currentTime!==outputTime || audio.playing || exporting || modelBusy) return;
    for(let index=0;index<=36;index++){
      const time=times[index],pose=frames[index].pose;
      scene.applyPose(pose,time);
      for(const sample of scene.getRigContactSamples())if(sample.limb<2)paths[sample.limb].push([...sample.actual]);
    }
    scene.setStickTrace(paths);
    bindText(get('review-measurement'), msg("Song {0}–{1} s · 37 actual stick-tip samples · left orange / right blue. Fixed traces around the current time; not a collision test.", "곡 {0}–{1}초 · 실제 스틱 끝 37개 표본 · 왼손 주황 / 오른손 파랑. 현재 시각 주변의 고정 궤적이며 충돌 판정은 아닙니다.", start.toFixed(3), end.toFixed(3)));
  } catch(error){reportError(error, 'review-measurement');}
  finally{if(plan===current && audio?.currentTime===outputTime && !audio.playing && !exporting && !modelBusy){updateFrame(outputTime);status(msg("Paused", "일시정지"));}}
};
get('review-scan').onclick=async()=>{
  if(!plan||busy||exporting||modelBusy)return;
  const current=plan,restoreTime=audio?.pause()??0,generation=++reviewGeneration;
  const times=reviewTimes(current),ordered:Float32Array[]=[],shuffled:Float32Array[]=[],inspections:PoseInspection[]=[];
  busy=true;reviewRunning=true;controls();status(msg("Reviewing song", "곡 검수 중"),'working');
  let sinceYield=performance.now();
  const check=async(index:number)=>{
    if(generation!==reviewGeneration)throw new DOMException(msg("Review cancelled.", "검수를 취소했습니다."),'AbortError');
    if(performance.now()-sinceYield>12){bindText(get('review-status'), msg("Comparing poses {0} / {1} · 30 fps and samples around strikes", "자세 비교 {0} / {1} · 30fps 및 타격 전후 표본", index.toLocaleString(), (times.length*2).toLocaleString()));await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));sinceYield=performance.now();}
  };
  try{
    // Bound message size and cancellation latency. Query shuffled times
    // independently so the second pass still detects order-dependent poses.
    for (let i=0; i<times.length; i+=64) {
      await check(i);
      const frames = await engine.exact(times.slice(i,i+64),true);
      frames.forEach(({pose, inspection},j) => {
        ordered[i+j]=pose;
        if (inspection) inspections.push(inspection);
      });
    }
    const order=reviewOrder(times.length);
    for (let i=0; i<order.length; i+=64) {
      await check(times.length+i);
      const indices=order.slice(i,i+64);
      const frames=await engine.exact(indices.map(index=>times[index]));
      frames.forEach(({pose},j)=>{shuffled[indices[j]]=pose;});
    }
    if(generation!==reviewGeneration)return;
    poseReview=summarizePoseReview(times,ordered,shuffled);
    if(inspections.length)poseReview.proxy=summarizeProxyReview(times,inspections);
    bindText(get('review-status'), msg("{0} times reviewed · seek-order difference {1} · {2} invalid values{3}. Checks pose reproducibility and proxy geometry, not skin or clothing collisions.", "{0}개 시각 검수 · 탐색 순서 차이 {1} · 유효하지 않은 값 {2}개{3}. 자세 재현성·근사 영역 검사이며 피부·옷 충돌 검사는 아닙니다.", poseReview.samples.toLocaleString(), poseReview.maxOrderDifference.toExponential(2), poseReview.nonfiniteValues, poseReview.proxy?msg(" · {0} samples with possible proxy intersections{1}", " · 근사 영역 침범 후보 {0}개 표본{1}", poseReview.proxy.intersectingSamples, poseReview.proxy.firstIntersectionSeconds===null?'':msg(" (first at {0} s)", " (처음 {0}초)", poseReview.proxy.firstIntersectionSeconds.toFixed(3))):''));
    if(poseReview.proxy?.toolSamples!==undefined)bindText(get('review-status'),joinMessages([
      boundText(get('review-status')),
      msg('Whole-stick overlaps: {0} / {1} samples{2}', '스틱 전체 겹침: {0} / {1}개 표본{2}',poseReview.proxy.toolIntersectingSamples,poseReview.proxy.toolSamples,poseReview.proxy.firstToolIntersectionSeconds==null?'':msg(' (first at {0} s)',' (처음 {0}초)',poseReview.proxy.firstToolIntersectionSeconds.toFixed(3)))
    ]));
  }catch(error){if(generation===reviewGeneration)reportError(error, 'review-status');}
  finally{if(generation===reviewGeneration){reviewRunning=false;busy=false;status(msg("Paused", "일시정지"));controls();updateFrame(restoreTime);}}
};
get('review-download').onclick=async()=>{
  if(!plan||opening||!preparedSelection||busy||exporting||modelBusy)return;
  const measurement=await currentReviewMeasurement();
  if (!measurement) return;
  const report=createReviewSnapshot(plan,scene.getRigProfile(),preparedSelection,{
    calibration:scene.getCalibration(),fitState,hasUnappliedFitProposal:false,motionMode,
    displayedRig:(scene.rig instanceof SharedHumanoidRigAdapter?scene.rig.model:scene.rig).describeRig().id,
    audio:{source:wav?'localWav':'synthesized',wavInfo:wav?.info,alignment:wavAlignmentInfo,offsetSeconds:wavTempo?0:wavOffset},
  },measurement);
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='drum-vrm-review.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);status(msg("Paused", "일시정지"));
};

function downloadJson(blob:Blob,name:string) {
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
get('project-save').onclick=()=>savePerformance(false);
get('part-save').onclick=()=>savePerformance(true);
async function savePerformance(part: boolean) {
  if(!plan||opening||!preparedSelection||busy||exporting||modelBusy)return;
  const current=plan,selection=structuredClone(preparedSelection),outputTime=audio?.pause()??0;
  busy=true;projectBusy=true;controls();
  try {
    const project:DrumProject={format:'drum-vrm-project',schemaVersion:1,engineModuleSha256:await projectEngineHash(),plan:current,profile:scene.getRigProfile(),selection,motionMode,
      ...(scene.stickFit ? { stickFit: scene.stickFit } : {}),
      calibration:scene.getCalibration(),kit:scene.getKitLayout(),rig:currentFBX?'fbx':sourceReferences.some(ref=>ref.kind==='vrm')?'vrm':'native',...(currentFBX?{fbx:structuredClone(currentFBX)}:{}),assets:structuredClone(sourceReferences),
      appearance:{preset:committedPreset as KitPresetId,pieces:current.kit.filter(piece=>!['openHat','pedalHat'].includes(piece.id)).map(piece=>({id:piece.id,settings:scene.getPieceVisual(piece.id)}))},
      ...(strokes.correction().moves.length||strokes.correction().accents.length?{correction:strokes.correction()}:{}),
      ...(strokes.edits().length?{strokeEdits:strokes.edits()}:{}),youtube:youtube.settings,camera:camera.projectView(),cameraTrack:camera.snapshot(),hitResponse:scene.getHitResponse(),audio:{source:wav?'wav':'synthesized',offsetSeconds:wavOffset,...(wavTempo?{tempo:wavTempo}:{}),...(wavTempo&&strokes.endingMoves().length?{ending:strokes.endingMoves()}:{}),...(wav&&keepWavEnding?{keepEnding:true}:{}),volume:Number(get<HTMLInputElement>('volume').value)},
      view:{theme,space:spacePreset.value as SpacePreset,lighting:lighting.valueAsNumber,gestures:gestures.checked,motionBlur:motionBlur.checked,
        background:get<HTMLInputElement>('background').value,skeleton:get<HTMLInputElement>('skeleton-visible').checked,model:get<HTMLInputElement>('model-visible').checked,character:get<HTMLInputElement>('character-visible').checked,timelineZoom:Number(get<HTMLInputElement>('timeline-zoom').value)},outputTime};
    const base=fileName.replace(/\.(mid|midi)$/i,'');
    if (part) {
      const json=serializeDrumPart(project,await engine.motionHashFor(current));
      downloadJson(new Blob([json],{type:'application/json'}),base+'.drumpart.json');
    } else downloadJson(projectDownload(project),base+'.drumvrm.json');
    bindText(get('project-message'), '');
  }catch(error){reportError(error, 'project-message');}
  finally{busy=false;projectBusy=false;controls();status(msg("Paused", "일시정지"));}
}
function showMissingProjectAssets() {
  if(!pendingProject)return;
  const missing=missingProjectAssets(pendingProject,projectFiles);
  get('project-relink').hidden=!missing.length;
  if(missing.length){bindText(get('project-message'), msg('Relink {0} original files: {1}', '원본 {0}개 연결 필요: {1}', missing.length, raw(missing.map(asset=>asset.name).join(', '))));feedback.warn(msg('Original files are needed', '원본 파일을 연결해 주세요'), panelAction('source', 'project-relink'), true);}
}
async function restorePendingProject() {
  const project=pendingProject;if(!project)return;
  if(missingProjectAssets(project,projectFiles).length){showMissingProjectAssets();return;}
  const file=(kind:ProjectAsset['kind'])=>{const reference=project.assets.find(asset=>asset.kind===kind);return reference?projectFiles.get(reference.sha256)!:null;};
  let adapter:HumanoidRigAdapter|null=null;
  let preparedAppearance:Awaited<ReturnType<DrumScene['prepareProjectAppearance']>>|null=null;
  let modelInfo:VRMInspection|null=null;
  let setMaterialMode:LoadedFBX['setMaterialMode']|undefined;
  // The active evaluator stays playable until the project scene also succeeds.
  const nextEngine=engine.forkForProject();
  try {
    if(await projectEngineHash()!==project.engineModuleSha256)throw new Error(msg("The saved project uses a different engine version. Open it in the matching app version or prepare a new performance from the original MIDI.", "저장한 프로젝트와 현재 엔진 버전이 다릅니다. 동일 버전에서 열거나 원본 MIDI로 새 연주를 준비해 주세요."));
    const midiFile=file('midi')!,midiBytes=new Uint8Array(await midiFile.arrayBuffer()),info=await nextEngine.inspect(midiBytes);
    await nextEngine.validateProjectSource(midiBytes,project.selection,project.plan);
    if(project.rig==='vrm'){
      const loaded=await loadLocalVRM(file('vrm')!);modelInfo=loaded.info;
      try{adapter=new VRMHumanoidRigAdapter(loaded.vrm,`vrm1:${project.assets.find(asset=>asset.kind==='vrm')!.sha256}`);}
      catch(error){VRMUtils.deepDispose(loaded.vrm.scene);throw error;}
    }else if(project.rig==='fbx'){
      const ref=project.assets.find(a=>a.kind==='fbx')!;
      const original=(asset:ProjectAsset)=>new File([projectFiles.get(asset.sha256)!],asset.name);
      const loaded=await loadLocalFBX(original(ref),project.assets.filter(a=>a.kind==='fbxTexture').map(original));
      setMaterialMode=loaded.setMaterialMode;
      try{await loaded.applyTextures(project.fbx!);adapter=new FBXHumanoidRigAdapter(loaded.scene,project.fbx!,`fbx:${ref.sha256}`,loaded.release);}
      catch(error){loaded.dispose();throw error;}
    }else adapter=new NativeHumanoidRigAdapter();
    const mode=projectMotionMode(project);
    adapter=motionAdapter(adapter,mode);
    const profile=adapter.setCalibration(project.calibration,project.kit);
    if(JSON.stringify(profile)!==JSON.stringify(project.profile))throw new Error(msg("The saved body measurements differ from the current rig. Prepare a new performance from the original MIDI.", "저장한 체형 측정값과 현재 리그가 다릅니다. 원본 MIDI로 새 연주를 준비해 주세요."));
    const restored=await nextEngine.restorePlan(project.plan,profile,project.kit);
    const restoredTime=tempoTime(songAtOutput(project.outputTime),project.audio.tempo,'video');
    const pose=nextEngine.evaluate(restoredTime);
    if(!pose)throw new Error(msg('The saved pose is unavailable.', '저장된 자세를 불러올 수 없습니다.'));
    if(adapter instanceof SharedHumanoidRigAdapter)adapter.applyAt(pose,restored,restoredTime);
    else adapter.applyPose(pose);
    const nextWav=project.audio.source==='wav'?await loadLocalWav(file('wav')!):null;
    if(project.audio.tempo&&!validTempo(project.audio.tempo,restored.duration,nextWav?.buffer.duration))throw Error(msg('Check the drum recording.','드럼 음원을 확인해 주세요.'));
    const last=restored.hits.at(-1)?.time??NaN;
    const {tempo,ending=[]}=project.audio;
    if(ending.length&&!validEnding(ending,tempo,last,nextWav?.buffer.duration))throw Error(msg('Check the drum recording.','드럼 음원을 확인해 주세요.'));
    const picks=nextWav&&tempo?restoreEnding(wavEnding(nextWav.buffer,tempo,last,restored.kit),ending,tempo):[];
    const aligned=nextWav?alignWavToPlan(nextWav.buffer,restored,project.audio.offsetSeconds,project.audio.keepEnding,project.audio.tempo):null;
    const nextBuffer=aligned?.buffer??await synthesis.run(restored);
    const parts=new Map<PieceId,File>();for(const ref of project.assets)if(ref.kind==='drumPart')parts.set(ref.pieceId!,projectFiles.get(ref.sha256)!);
    preparedAppearance=await scene.prepareProjectAppearance(project.appearance.preset,project.appearance.pieces,parts);
    preparedAppearance.validateLayout(project.kit);
    await scene.adoptProject(preparedAppearance,restored,adapter);
    adapter=null;
    const previousEngine=engine;engine=nextEngine;previousEngine.dispose();
    audio?.pause();openPanel('source');
    notifications.invalidate('performance');notifications.invalidate('audio');notifications.invalidate('review');
    plan=restored;bytes=midiBytes;fileName=midiFile.name;preparedSelection=structuredClone(project.selection);arrangement=arrangementOf(restored);sourceReferences=structuredClone(project.assets);currentFBX=project.fbx?structuredClone(project.fbx):undefined;
    wavTempo=project.audio.tempo;wav=nextWav;wavOffset=project.audio.offsetSeconds;keepWavEnding=!!project.audio.keepEnding;
    get<HTMLInputElement>('wav-ending').checked=keepWavEnding;wavAlignmentInfo=aligned?.info;
    committedPreset=project.appearance.preset;get<HTMLSelectElement>('kit-preset').value=committedPreset;
    bindText(get('file-name'), raw(fileName));bindText(get('file-detail'), msg("{0} KiB · restored from project", "{0} KiB · 프로젝트에서 복원", (midiBytes.byteLength/1024).toFixed(1)));
    fillSelection(info);
    for(const input of document.querySelectorAll<HTMLInputElement>('#tracks input'))input.checked=project.selection.tracks.includes(Number(input.value));
    get<HTMLSelectElement>('channel').value=project.selection.channel===null?'all':String(project.selection.channel);
    get<HTMLSelectElement>('mapping-profile').value=project.selection.mappingProfile!;get<HTMLInputElement>('count-in-75').checked=project.selection.countInNote75!;
    get<HTMLInputElement>('hihat-policy').checked=project.selection.hihatPolicy==='shortOpenClose';get<HTMLInputElement>('hihat-openness').value=String(project.selection.hihatOpenness!*100);
    get<HTMLInputElement>('wav-offset').value=String(wavOffset);get<HTMLInputElement>('volume').value=String(project.audio.volume);
    spacePreset.value = project.view.space ?? 'clean';
    lighting.valueAsNumber = project.view.lighting ?? 1;
    gestures.checked = project.view.gestures ?? false;
    motionBlur.checked = project.view.motionBlur ?? false;
    scene.setSpace(project.view.space ?? 'clean'); updateLighting(); scene.setGestures(gestures.checked);
    setTheme(project.view.theme);scene.setBackground(project.view.background);get<HTMLInputElement>('background').value=project.view.background;
    for(const [id,value] of [['character-visible',project.view.character],['skeleton-visible',project.view.skeleton],['model-visible',project.view.model]] as const)get<HTMLInputElement>(id).checked=value;
    scene.setCharacterVisible(project.view.character);scene.setSkeletonVisible(project.view.skeleton);scene.setModelVisible(project.view.model);refreshCharacterDisplay();
    get<HTMLInputElement>('hit-response').checked=project.hitResponse.enabled;get<HTMLInputElement>('hit-strength').value=String(project.hitResponse.strength);responseChosen=true;scene.setHitResponse(project.hitResponse);
    get<HTMLInputElement>('timeline-zoom').value=String(project.view.timelineZoom);timeline.setZoom(project.view.timelineZoom);
    scene.setViewState(project.camera);for(const button of document.querySelectorAll<HTMLButtonElement>('[data-camera]'))button.setAttribute('aria-pressed',String(button.dataset.camera===project.camera.view));
    const characterPreset=CHARACTER_PRESETS.find(entry=>entry.sha256===project.assets.find(asset=>asset.kind==='vrm')?.sha256);
    motionMode=mode;
    const characterHash=project.assets.find(asset=>asset.kind===project.rig)?.sha256;
    committedCharacter=characterHash?presetForHash(characterHash)?.id??'local':'native';refreshCharacterPreset();
    camera.load(plan,project.cameraTrack,true);
    youtube.restore(project.youtube);
    replaceAudio(nextBuffer,project.outputTime);strokes.sync(plan,true,project.strokeEdits??[],project.correction);
    strokes.setEnding(nextWav?.buffer,picks,ending);showWavInfo(aligned?.info);showModelInfo(modelInfo,characterPreset);
    if (project.stickFit) {
      try { await adjustSticks(restored, project.stickFit); }
      catch {
        feedback.warn(msg('Project opened without the saved stick adjustment. Check and refit.',
          '저장한 스틱 보정을 적용하지 못했습니다. 열린 프로젝트에서 확인하고 다시 보정하세요.'),
          panelAction('character', 'adjust-sticks'), true);
      }
    }
    if(setMaterialMode)showFBXInfo(project.assets.find(a=>a.kind==='fbx')!.name,setMaterialMode);
    bindText(get('character-message'), project.rig==='fbx'?msg("Project FBX", "프로젝트 FBX"):project.rig==='vrm'?msg("Project VRM", "프로젝트 VRM"):msg("Default skeleton", "기본 스켈레톤"));
    bindText(get('metric-duration'), clockText(plan.duration));bindText(get('metric-hits'), plan.hits.length.toLocaleString());bindText(get('metric-tempos'), String(plan.tempoCount));bindText(get('plan-label'), 'READY');get('stage-empty').hidden=true;
    clearHardwareHistory();
    fitProposal=null;preFitSetup=null;fitBaseline=structuredClone(project.kit);fitState=msg("Saved layout restored", "저장한 배치 복원");invalidateReview();refreshCalibration();refreshTarget();refreshPiece();renderDiagnostics();
    pendingProject=null;get('project-relink').hidden=true;bindText(get('project-message'), '');
  } finally {if(nextEngine!==engine)nextEngine.dispose();adapter?.dispose();preparedAppearance?.dispose();}
}
get('project-open').onclick=()=>get<HTMLInputElement>('project-file').click();
get<HTMLInputElement>('project-file').onchange=async event=>{
  const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';if(!file||busy||exporting||modelBusy)return;
  busy=true;projectBusy=true;controls();audio?.pause();
  try{if(file.size>MAX_PROJECT_BYTES)throw new Error(msg("The project must be no larger than 32 MiB.", "프로젝트는 32 MiB 이하여야 합니다."));const candidate=parseProject(await file.text());if(await projectEngineHash()!==candidate.engineModuleSha256)throw new Error(msg("The saved project uses a different engine version. Prepare the original MIDI again.", "저장한 프로젝트와 현재 엔진 버전이 다릅니다. 원본 MIDI를 다시 준비해 주세요."));pendingProject=candidate;await restorePendingProject();}
  catch(error){reportError(error, 'project-message');}
  finally{busy=false;projectBusy=false;controls();}
};
get('project-relink').onclick=()=>get<HTMLInputElement>('project-assets').click();
get<HTMLInputElement>('project-assets').onchange=async event=>{
  const input=event.target as HTMLInputElement,files=[...input.files??[]];input.value='';if(!pendingProject||!files.length||busy||exporting||modelBusy)return;
  busy=true;projectBusy=true;controls();
  try {
    const rejected:string[]=[];
    for(let file of files){
      if (pendingProject.rig==='vrm' && /\.(zip|vrm)$/i.test(file.name)) {
        const prepared=await prepareCharacterFile(file);
        if (!prepared) continue;
        file=prepared.file;
      }
      if(file.size>100*1024*1024){rejected.push(file.name);continue;}const ref=await fileReference('midi',file);if(pendingProject.assets.some(asset=>asset.sha256===ref.sha256&&asset.bytes===ref.bytes))projectFiles.set(ref.sha256,file);else rejected.push(file.name);}
    await restorePendingProject();
    if(rejected.length){feedback.warn(msg('Some source files did not match', '일치하지 않는 원본 파일이 있습니다'),panelAction('source','project-relink'),!!pendingProject);bindText(get('project-message'), joinMessages([boundText(get('project-message')), msg(" Files excluded because they did not match: {0}", " 일치하지 않아 제외한 파일: {0}", raw(rejected.join(', ')))], ''));}
  }catch(error){reportError(error, 'project-message');}
  finally{busy=false;projectBusy=false;controls();}
};

get<HTMLInputElement>('hihat-policy').onchange=()=>controls();
function mappingEdited(){bindText(get('mapping-pending'),msg('Apply settings to update the performance.', '설정을 적용하면 연주가 갱신됩니다.'));}
get('tracks').addEventListener('change',mappingEdited);
get('channel').addEventListener('change',mappingEdited);
get<HTMLSelectElement>('mapping-profile').onchange=()=>{bindText(get('mapping-pending'), msg('Apply settings to update the performance.', '설정을 적용하면 연주가 갱신됩니다.'));controls();};
async function connectVerifiedTiming(video: string | undefined, signal: AbortSignal) {
  if (!video) return false;
  const input = get<HTMLInputElement>('youtube-url');
  input.value = 'https://youtu.be/' + video;
  input.dispatchEvent(new Event('input'));
  if (youtube.hasSavedTiming(video)) {
    return youtube.connectVideo(video, false);
  }
  const hash = sourceReferences.find(ref => ref.kind === 'midi')?.sha256;
  if (hash && plan && youtube.findShared) {
    const sharedSync = await youtube.findShared(hash, video, plan.duration, signal).catch(() => undefined);
    if (signal.aborted || disposed) return false;
    if (sharedSync) {
      youtube.restore(sharedSync, undefined, true);
      return youtube.connectVideo(video, false);
    }
  }
  return false;
}

async function openUserMidi(file: File, enter?: () => void) {
  if (busy || exporting || modelBusy || openingSong) return;
  const controller = (openingSong = new AbortController());
  const stem = file.name.replace(/\.midi?$/i, '');
  const parts = stem.split(/\s+[–-]\s+/, 2);
  const artist = parts.length === 2 ? parts[0].trim() : '';
  const title = (parts.length === 2 ? parts[1] : stem).trim();
  let candidateVideo = (!plan && videoId(get<HTMLInputElement>('youtube-url').value)) || undefined;
  if (!candidateVideo) {
    try { candidateVideo = takeVideoChoice('', artist, title, localStorage); } catch { /* optional */ }
  }
  candidateVideo ??= matchingVideo('', artist, title);
  if (!plan) get<HTMLInputElement>('youtube-url').value = '';
  get('stage-empty').hidden = true;
  arrival.beginMidi(file.name, candidateVideo);
  let completed = false;
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    if (controller.signal.aborted || disposed) return;
    await loadFile(data, file.name, true);
    if (controller.signal.aborted || disposed || bytes !== data || !plan || !audio) return;
    enter?.();
    if (player.mobile) {
      openPanel(null);
      if (get('view-mode').getAttribute('aria-pressed') !== 'true') get<HTMLButtonElement>('view-mode').click();
      camera.focusMobile();
    }
    const finalVideo = arrival.takeQueuedVideo() ?? candidateVideo;
    await connectVerifiedTiming(finalVideo, controller.signal);
    if (controller.signal.aborted || disposed || bytes !== data || !audio) return;
    await arrival.completeLoad(data, file.name, finalVideo);
    if (controller.signal.aborted || disposed || bytes !== data || !audio) return;
    completed = true;
    if (!audio.playing && !youtube.waiting) {
      const transport=audio;
      await transport.play(undefined,()=>{}).catch(()=>{});
      if (audio!==transport || disposed || controller.signal.aborted) return;
      if (!transport.playing && !youtube.waiting) notifications.post('midi-start','info',{
        title:msg('Press Play to start the drums.','재생을 눌러 드럼 연주를 시작하세요.'),
        action:{label:msg('Play','재생'),run:()=>{if(audio===transport && !transport.playing)get<HTMLButtonElement>('play').click();}},
      });
    }
    if (audio.playing || youtube.waiting) status(msg('Playing','연주 중'),'playing');
    arrival.finishMidi();
    controls();
  } catch (error) {
    if (!controller.signal.aborted && !disposed) midiStartError(uiError(error));
  } finally {
    if (openingSong === controller) openingSong = undefined;
    if (!completed) arrival.finish();
    if (!plan) get('stage-empty').hidden = false;
    controls();
  }
}
get('upload').onclick=()=>get<HTMLInputElement>('file').click();
function selectStudioMidi(files:FileList|null) {
  if (!files?.length) return;
  const file = singleMidi(files);
  if (!file) {
    notifications.post('midi-start', 'error', {title:msg('Choose one .mid or .midi file up to 10 MiB.', '10 MiB 이하의 .mid 또는 .midi 파일 하나를 선택하세요.')});
    return;
  }
  if (plan && !confirm(translate(msg('Replacing this song discards unsaved changes.','곡을 교체하면 저장하지 않은 변경 사항이 사라집니다.')))) return;
  void openUserMidi(file);
}
get<HTMLInputElement>('file').onchange=event=>{
  const input=event.target as HTMLInputElement;
  selectStudioMidi(input.files);
  input.value='';
};
for(const demo of DEMO_CATALOG)get<HTMLSelectElement>('demo-select').add(uiOption(demo.label,demo.id));
get<HTMLAnchorElement>('demo-notice').href=`${import.meta.env.BASE_URL}demos/NOTICE.txt`;
get('demo-load').onclick=()=>void loadSelectedDemo(get<HTMLSelectElement>('demo-select').value as DemoId);
const dropzone=get('dropzone');
dropzone.ondragover = event => {
  event.preventDefault();
  if (!busy && !exporting && !modelBusy && event.dataTransfer?.types.includes('Files')) dropzone.classList.add('dragging');
};
dropzone.ondragleave = () => dropzone.classList.remove('dragging');
dropzone.ondrop = event => {
  event.preventDefault();
  dropzone.classList.remove('dragging');
  if (busy || exporting || modelBusy || !event.dataTransfer?.files.length) return;
  selectStudioMidi(event.dataTransfer.files);
};
function cancelPreparation() {
  tempoJob?.abort();
  feedback.cancel();
  const wasReview=reviewRunning;++loadGeneration;++reviewGeneration;reviewRunning=false;
  demoController?.abort();demoController=null;
  if (stagedEngine) { stagedEngine.dispose(); stagedEngine=undefined; }
  else engine.cancel();
  synthesis.cancel();busy=false;showWavInfo();
  message(wasReview?msg("Song review cancelled.", "곡 검수를 취소했습니다."):msg("Preparation cancelled. Any previous performance is still available.", "준비를 취소했습니다. 기존 연주가 있다면 다시 재생할 수 있습니다."));
  if(wasReview)bindText(get('review-status'),msg("Review cancelled.", "검수를 취소했습니다."));
  status(plan?msg("Paused", "일시정지"):msg("Idle", "대기"));
  controls();
}
get('cancel-analysis').onclick=cancelPreparation;
get('replan').onclick=async()=>{if(!bytes||busy||exporting||modelBusy)return;const generation=++loadGeneration,time=audio?.pause()??0;busy=true;controls();status(msg("Preparing", "준비 중"),'working');try{if(await prepare(generation,time))get('mapping-provisional').hidden=true;}catch(e){if(generation===loadGeneration){message(msg("{0} The previous performance is preserved. Check that note edits remain compatible with the changed mapping and track selection.", "{0} 기존 연주는 유지됩니다. 음표 편집과 변경한 매핑·트랙 선택의 호환성을 확인하세요.", uiError(e)),true);status(msg("Needs attention", "확인 필요"),'error');}}finally{if(generation===loadGeneration){busy=false;controls();}}};
get('play').onclick=async()=>{
  if(!audio||!plan)return;
  if(strokes.open){strokes.togglePlayback();return;}
  notifications.invalidate('bookmark-play');
  try{if(audio.playing){audio.pause();opening?.stopped();status(msg("Paused", "일시정지"));}else{if(audio.currentTime>=(buffer?.duration??outputDuration(plan))-.01)audio.seek(0);await audio.play();status(msg("Playing", "연주 중"),'playing');}}
  catch(e){message(msg("Unable to start audio. {0}", "소리를 시작하지 못했습니다. {0}", uiError(e)),true);}
};
get('reset').onclick=()=>{audio?.pause();opening?.stopped();audio?.seek(0);updateFrame(0);status(msg("Ready", "준비 완료"),'ready');};
const playhead = get<HTMLInputElement>('seek');
playhead.oninput=()=>{audio?.scrub(playhead.valueAsNumber);updateFrame(playhead.valueAsNumber);};
playhead.onchange=()=>audio?.commitScrub(playhead.valueAsNumber);
get<HTMLInputElement>('volume').oninput=()=>audio?.setVolume(Number(get<HTMLInputElement>('volume').value));
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-camera]'))button.onclick=()=>{camera.manual();scene.setCamera(button.dataset.camera as CameraView);for(const other of document.querySelectorAll('[data-camera]'))other.setAttribute('aria-pressed',String(other===button));};
get<HTMLInputElement>('background').oninput=()=>scene.setBackground(get<HTMLInputElement>('background').value);
get('cancel-export').onclick=()=>{feedback.cancel();exportController?.abort();};
get('export').onclick=async()=>{
  if(!plan||!buffer||opening||exporting||modelBusy)return;
  const currentPlan=plan; const currentBuffer=buffer; const restoreTime=audio?.pause()??0;
  exporting=true;exportController=new AbortController();controls();status(msg("Creating video", "영상 만드는 중"),'working');
  get<HTMLProgressElement>('progress').value=0;bindText(get('progress-text'), msg("Checking encoders…", "인코더 확인 중…"));
  get('download').hidden=true;
  try {
    const profiles=await probeExport(get<HTMLInputElement>('mute-export').checked, exportController.signal);
    if(exportController.signal.aborted)throw new DOMException(msg("Export cancelled.", "내보내기를 취소했습니다."),'AbortError');
    if(!profiles.length)throw new Error(msg("No supported video/audio encoder was found in this browser. Use a recent version of Chrome or Edge.", "이 브라우저에서 지원하는 영상·오디오 인코더를 찾지 못했습니다. 최신 Chrome 또는 Edge를 사용해 주세요."));
    const profile=profiles[0];
    scene.setExportMode(true);scene.resize(1280,720);
    // The display grid is never an export source, including shutter samples.
    const renderFrame = engine.workerBacked ? async (time:number,reuseDepth=false) => {
      const [{pose}]=await engine.exact([time]);
      scene.applyPose(pose,time);
      camera.apply(time);
      studio.draw(reuseDepth);
    } : studio.renderAt;
    const result=await exportVideo({canvas:stage,motionBlur:motionBlur.checked,...tempoFrames(wavTempo,renderFrame,camera.shutter),
      plan:{duration:tempoDuration(currentPlan.duration,wavTempo)},audio:currentBuffer,keepWavEnding:!!wavTempo||keepWavEnding,profile,signal:exportController.signal,onProgress:p=>{get<HTMLProgressElement>('progress').value=p;bindText(get('progress-text'), `${Math.round(p*100)}% · ${profile.extension.toUpperCase()}`);}});
    if(downloadUrl)URL.revokeObjectURL(downloadUrl);downloadUrl=URL.createObjectURL(result.blob);
    const download=get<HTMLAnchorElement>('download');download.href=downloadUrl;download.download=`${fileName.replace(/\.(mid|midi)$/i,'').replace(/[^\p{L}\p{N} _-]/gu,'_')}-drum.${result.extension}`;download.hidden=false;
    bindText(get('export-note'), msg("{0} · {1} frames · {2} s · {3} · {4} MiB", "{0} · {1} 프레임 · {2}초 · {3} · {4} MiB", result.extension.toUpperCase(), result.frames, result.duration.toFixed(2), profile.audioCodec?(wav?msg("Includes user WAV", "사용자 WAV 포함"):msg("Includes synthesized drums", "합성 드럼 오디오 포함")):msg("Silent export selected", "선택한 무음 출력"), (result.blob.size/1048576).toFixed(1)));
    message(msg("Video ready. Download it from the Export panel.", "영상이 완성됐습니다. 내보내기 패널에서 다운로드하세요."));status(msg("Video ready", "영상 준비 완료"),'ready');
  } catch(e){const cancelled=e instanceof DOMException&&e.name==='AbortError';if(!cancelled)message(cancelled?msg("Video export cancelled. You can play or export again.", "영상 추출을 취소했습니다. 다시 재생하거나 내보낼 수 있습니다."):msg("Video export failed: {0}", "영상 추출 실패: {0}", uiError(e)),!cancelled);status(cancelled?msg("Ready", "준비 완료"):msg("Export needs attention", "출력 확인 필요"),cancelled?'ready':'error');}
  finally {exporting=false;exportController=null;scene.setExportMode(false);scene.resize();updateFrame(restoreTime);controls();}
};
document.addEventListener('keydown',e=>{
  if(app.hidden||document.querySelector('dialog[open]')||e.defaultPrevented||e.isComposing)return;
  const target=e.target as HTMLElement;
  if(strokes.open&&e.key==='Escape'){
    e.preventDefault();get<HTMLButtonElement>('stroke-close').click();return;
  }
  if(e.code!=='Space'||e.altKey||e.ctrlKey||e.metaKey)return;
  const inReview=strokes.open&&target.closest('#stroke-bar,#stroke-toggle,#stroke-markers');
  if(!inReview&&/INPUT|SELECT|BUTTON|TEXTAREA/.test(target.tagName))return;
  e.preventDefault();
  if(!e.repeat)get<HTMLButtonElement>('play').click();
});
const resizeObserver=new ResizeObserver(()=>{if(!exporting){scene.resize();timeline.resize();}});resizeObserver.observe(get('stage-view'));
const player = mountViewingPlayer(app, camera, () => audio);
let disposed=false;
// Orbit and resize still render while paused. Avoid evaluating an identical
// performance and walking a potentially large imported skeleton each frame.
let lastTickTime=NaN, lastTickPanel: Panel|null=null;
let advanceLanding: ((now:number) => void) | undefined;
let previousPaint=NaN;
function tick(now=NaN) {
  if(disposed)return;
  const frameMs=now-previousPaint;
  previousPaint=now;
  if(!exporting) {
    advanceLanding?.(performance.now());
    if(audio?.playing&&strokes.open)strokes.close();
    const time=strokes.time()??audio?.displayTime(frameMs)??0;
    if(plan) {
      if(time!==lastTickTime||activePanel!==lastTickPanel)updateFrame(time);
      lastTickTime=time;lastTickPanel=activePanel;
      get<HTMLInputElement>('seek').value=String(time);
      bindText(get('current-time'),clockText(time));timeline.setTime(strokes.open?time:outputAtSong(performanceTime(time)));
      const playing=strokes.open?strokes.playing:audio?.playing??false;
      if(get('play').dataset.icon!==(playing?'pause':'play')){
        setButtonIcon(get('play'),playing?'pause':'play');
        bindAttribute(get('play'),'aria-label',playing?msg('Pause','일시정지'):msg('Play','재생'));
      }
      if (openingReady && !playing) opening?.stopped();
      const labels = get('status').classList;
      if (youtube.waiting && !busy && !modelBusy) {
        if (!labels.contains('buffering')) status(msg('Buffering','버퍼링 중'),'working buffering');
      } else if(playing&&!busy&&!modelBusy&&!labels.contains('playing'))status(msg('Playing','연주 중'),'playing');
      else if(!playing&&(labels.contains('playing')||labels.contains('buffering'))){
        const done=time>=(buffer?.duration??outputDuration(plan))-.02;
        status(done?msg('Performance complete','연주 완료'):msg('Paused','일시정지'),done?'ready':'');
      }
    }
    player.sync(strokes.playing);
    studio.draw();
  }
  requestAnimationFrame(tick);
}
tick();
controls();timeline.resize();setCharacterDisplay('skeleton');
async function initializeStudio(landing = false) {
  modelBusy=true;controls();
  const local=import.meta.env.DEV?import('./local-character-presets').then(library=>library.listLocalCharacterPresets(AbortSignal.timeout(5000))):Promise.resolve([]);
  const defaults=Promise.allSettled([local,readCharacterDefault(),readHubPresets()] as const);
  try{
    await scene.whenEquipmentReady();
    await engine.setSetup(scene.getRigProfile(),scene.getKitLayout());
    await refreshIdlePose();
    refreshCalibration();refreshFitState();
    const [catalog,choice,library]=await defaults;
    if(library.status==='fulfilled')hubPresets=library.value;
    if(catalog.status==='fulfilled')localPresets=catalog.value;
    if(choice.status==='fulfilled')savedCharacter=choice.value;
    else unreadableDefault=choice.reason instanceof InvalidCharacterDefault;
    try {
      if(unreadableDefault)throw new InvalidCharacterDefault();
      const source=startupCharacter(savedCharacter,localPresets,CHARACTER_PRESETS,hubPresets)
        ?? (landing && !savedCharacter ? LANDING_CHARACTER : undefined);
      if(source)await loadCharacterSource(source,[],AbortSignal.timeout(20000));
      if(catalog.status==='rejected')notifications.post('character','warning',{title:msg('Could not read local presets','이 컴퓨터의 프리셋을 읽지 못했습니다'),action:panelAction('character')});
    } catch {
      notifications.post('character','warning',{title:msg('Choose another default character','다른 기본 캐릭터를 선택하세요'),action:panelAction('character')});
    }
    refreshCharacterPreset();
  }
  catch(error){message(uiError(error),true);return;}
  finally{modelBusy=false;controls();}
}

// These handlers retain their existing validation, cancellation and commit boundaries.
function notifyHandler(id: string, event: 'onclick' | 'onchange', scope: string, title: string, success: string, panel: Panel) {
  const element = get<HTMLInputElement>(id), original = element[event];
  if (!original) return;
  element[event] = async function (e: Event) {
    if (busy || exporting || modelBusy || element.disabled) return;
    if (element.type === 'file' && !element.files?.length) return;
    if (id === 'wav-apply' && !get<HTMLInputElement>('wav-offset').reportValidity()) return;
    await feedback.run(scope, title, success, panelAction(panel), () => original.call(element, e as PointerEvent));
  };
}
notifyHandler('replan','onclick','performance',msg('Preparing MIDI…','MIDI 준비 중…'),msg('MIDI settings applied','MIDI 설정을 적용했습니다'),'source');
notifyHandler('wav-file','onchange','audio',msg('Reading WAV…','WAV를 읽는 중…'),msg('WAV loaded','WAV를 불러왔습니다'),'source');
notifyHandler('wav-apply','onclick','audio',msg('Aligning audio…','오디오 정렬 중…'),msg('Audio settings applied','오디오 설정을 적용했습니다'),'source');
notifyHandler('wav-remove','onclick','audio',msg('Restoring audio…','오디오 복원 중…'),msg('Synthesized drums restored','합성 드럼으로 복원했습니다'),'source');
notifyHandler('part-save','onclick','project-save',msg('Exporting drum part…','드럼 파트 내보내는 중…'),msg('Drum part ready for Band Studio','Band Studio용 드럼 파트를 준비했습니다'),'source');
notifyHandler('project-save','onclick','project-save',msg('Saving project…','프로젝트 저장 중…'),msg('Project file ready','프로젝트 파일을 준비했습니다'),'source');
notifyHandler('project-file','onchange','project',msg('Opening project…','프로젝트 여는 중…'),msg('Project restored','프로젝트를 복원했습니다'),'source');
notifyHandler('project-assets','onchange','project',msg('Checking source files…','원본 파일 확인 중…'),msg('Source files linked','원본 파일을 연결했습니다'),'source');
notifyHandler('review-scan','onclick','review',msg('Reviewing song…','곡 검수 중…'),msg('Song review complete','곡 검수를 완료했습니다'),'analysis');
notifyHandler('export','onclick','export',msg('Creating video…','영상 만드는 중…'),msg('Video ready to download','다운로드할 영상이 준비됐습니다'),'export');

let openingSong: AbortController | undefined;
window.addEventListener('pagehide',()=>{
  openingSong?.abort();
  youtube.releaseRecording();
});

let liveEnabled = mcpEnabled || !!(import.meta.env.DEV && import.meta.env.LOCAL_SONGS && import.meta.env.VIDEO_ANALYSIS);
const catalog = loadCatalog(()=>{ liveEnabled=true; });

async function playUnlisted(link:string, other?:string, imported?:import('./live-song').ImportedDrums) {
  if (openingSong || busy || modelBusy || exporting || disposed) return;
  const controller = openingSong = new AbortController();
  const generation = loadGeneration;
  const official=mcpEnabled && !imported && scoreUrl(link);
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(official?900000:imported && import.meta.env.BOOKMARK_STUDY?180000:90000)]);
  if (plan && !official) { clearPerformance(); bytes=null; controls(); }
  const progress=(title:string)=>notifications.begin('local-song',{
    title,
    action:{label:msg('Cancel','취소'),run:()=>controller.abort()},
  });
  progress(official ? msg('Connecting to Songsterr…','Songsterr 연결 중…')
    : msg('Finding the drum part and analyzing the recording…','드럼 악보와 원곡 분석 중…'));
  const fallback = (message:string, video?:string)=>{
    const input=get<HTMLInputElement>('youtube-url');
    input.value=video ? 'https://youtu.be/'+video : link;
    input.dispatchEvent(new Event('input'));
    openPanel('source');
    get<HTMLButtonElement>('song-find').click();
    notifications.post('conversion','warning',{title:message,action:panelAction('source','upload')});
  };
  try {
    const song:Awaited<ReturnType<typeof import('./live-song').liveSong>> & {
      recording?:import('./recording-analysis').AnalysisPreview;points?:unknown;
      autoTrack?:string|null;sticks?:boolean;
    }=official
      ? await (await import('./songsterr-mcp')).loadScore(official,other,signal,
        ()=>progress(msg('Reading the drum score and preparing audio…','드럼 악보와 원곡을 불러오는 중…')))
      : await (await import('./live-song')).liveSong(link,other,signal,imported);
    if (controller.signal.aborted || generation!==loadGeneration || disposed || busy || modelBusy || exporting) return;
    const {midi,video,estimated,features}=song;
    if (!midi) {
      const {songsterrError}=await import('./landing-songsterr');
      fallback(song.error ? songsterrError(song.error)
        : msg('No reliable drum part found. Open a drum MIDI.','드럼을 구분할 수 없습니다. 드럼 MIDI를 열어 주세요.'),video);
      return;
    }
    notifications.invalidate('local-song');
    if (official && plan) { clearPerformance(); bytes=null; controls(); }
    youtube.restore();
    await loadFile(midi,estimated ? song.filename.replace('[Estimated drums]', translate(msg('[Estimated drums]', '[추정 연주]'))) : song.filename);
    if (controller.signal.aborted || bytes!==midi || !plan || !audio || disposed || generation+1!==loadGeneration) return;
    if (estimated && video) {
      youtube.restore({videoId:video,offsetSeconds:0,tempoPercent:100});
      controls();
      get<HTMLButtonElement>('youtube-connect').click();
      notifications.post('conversion','warning',{
        title:msg('Estimated drums · Check against the recording','추정 연주 · 원곡과 비교해 주세요'),
        detail:song.score ? msg('The score was unavailable. Hits are estimated from the mix.','악보를 가져오지 못해 원곡에서 타격을 추정했습니다.')
          : msg('Hits are estimated from the mix.','원곡에서 타격을 추정했습니다.'),
        action:panelAction('source','upload'),
      });
    } else if (video) {
      const current:PerformancePlan=plan;
      const hash=sourceReferences.find(ref=>ref.kind==='midi')?.sha256;
      const fresh=official && import.meta.env.DEV && import.meta.env.FRESH_SYNC;
      let sync=fresh ? undefined : lookupTiming(hash,video,current.duration);
      if (official && !fresh && !sync) sync=validatedTiming(video,song.points,current.duration);
      let fromCommunity=false;
      if (!fresh && !sync && hash && youtube.findShared) {
        sync=await youtube.findShared(hash,video,current.duration,signal);
        if (signal.aborted || bytes!==midi || current!==plan || disposed || generation+1!==loadGeneration ||
            busy || modelBusy || exporting || get<HTMLInputElement>('youtube-url').value) return;
        fromCommunity=!!sync;
      }
      if (!sync && (song.recording || (official && !import.meta.env.STUDIO_BETA))) {
        progress(msg('Matching drum hits to the recording…','원곡에 드럼 타격을 맞추는 중…'));
        const {analyseVideo}=await import('./recording-analysis');
        const points=await analyseVideo(video,current,AbortSignal.any([signal,AbortSignal.timeout(65000)]),song.recording).catch(()=>null);
        sync=validatedTiming(video,points,current.duration);
      }
      if (!sync && features) {
        const {matchInWorker}=await import('./recording-analysis');
        const points=await matchInWorker({features},current,signal).catch(()=>null);
        sync=validatedTiming(video,points,current.duration);
      }
      if (controller.signal.aborted || bytes!==midi || current!==plan || disposed || generation+1!==loadGeneration
        || busy || modelBusy || exporting || get<HTMLInputElement>('youtube-url').value) return;
      const preview=song.recording;
      youtube.restore(sync ?? {videoId:video,offsetSeconds:0,tempoPercent:100},preview,fromCommunity);
      controls();
      if (sync) {
        if (!preview || !youtube.startRecording()) get<HTMLButtonElement>('youtube-connect').click();
      }
      else notifications.post('audio','warning',{
        title:msg('Timing uncertain. Playing drums only.','싱크가 불확실해 드럼만 연주합니다.'),
        action:panelAction('source','youtube-connect'),
      });
    } else {
      const input=get<HTMLInputElement>('youtube-url');
      input.value=link;
      input.dispatchEvent(new Event('input'));
      openPanel('source');
      get<HTMLButtonElement>('song-find').click();
    }
    if (song.autoTrack || song.sticks) notifications.post('conversion','warning',{
      title:song.autoTrack ? msg('Selected drum track {0}','드럼 트랙 {0}을 선택했습니다',song.autoTrack)
        : msg('Stick clicks use the side-stick sound','스틱끼리 치는 소리는 사이드스틱으로 재생합니다'),
      detail:song.autoTrack && song.sticks ? msg('Stick clicks use the side-stick sound.','스틱끼리 치는 소리는 사이드스틱으로 재생합니다.')
        : song.autoTrack ? msg('Paste a specific track link to switch parts.','다른 파트로 바꾸려면 해당 트랙 링크를 넣어 주세요.') : undefined,
    });
    else if (song.warnings) notifications.post('conversion','warning',{
      title:msg('Check the converted rhythm against the score.','변환한 리듬을 악보와 대조해 주세요.'),
      detail:msg('Conversion warnings: {0}','변환 경고 {0}건',song.warnings),
    });
    get<HTMLButtonElement>('play').click();
  } catch (error) {
    if (official) {
      if (controller.signal.aborted || disposed || generation!==loadGeneration || (error instanceof Error && error.name==='AbortError')) return;
      const {songsterrError}=await import('./landing-songsterr');
      // On narrow screens the inspector covers both the notice and its action.
      openPanel(matchMedia('(max-width: 790px)').matches ? null : 'source');
      const input=get<HTMLInputElement>('youtube-url');
      if (!plan && !input.value) {input.value=link;input.dispatchEvent(new Event('input'));}
      if (error instanceof Error && error.message==='ownTabOnly') {
        notifications.post('conversion','warning',{title:songsterrError(error),
          detail:msg('Open a drum MIDI to play this song.', '이 곡을 연주하려면 드럼 MIDI를 열어 주세요.'),
          action:{label:msg('Open MIDI','MIDI 열기'),run:()=>get<HTMLButtonElement>('start-upload').click()}});
      } else notifications.post('conversion','error',{title:songsterrError(error),
        action:{label:msg('Retry','다시 시도'),run:()=>{
          if (generation===loadGeneration) void playUnlisted(link,other);
        }}});
      return;
    }
    if (!controller.signal.aborted && generation===loadGeneration && !disposed)
      fallback(msg('Could not prepare the song. Open a drum MIDI.','곡을 준비하지 못했습니다. 드럼 MIDI를 열어 주세요.'));
  } finally {
    controller.abort();
    notifications.invalidate('local-song');
    openingSong=undefined;
  }
}

async function playLinkedSong(entry?: LinkedSong) {
  if (openingSong || busy || modelBusy || exporting || disposed) return;
  // A landing preview must not keep its old timeline while opening a song.
  if (plan) { clearPerformance(); bytes=null; controls(); }
  const controller = new AbortController();
  openingSong = controller;
  notifications.begin('local-song', {
    title:msg('Opening song…','곡 준비 중…'),
    action:{label:msg('Cancel','취소'),run:()=>controller.abort()},
  });
  const previous = loadGeneration;
  try {
    const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]);
    const local = import.meta.env.DEV && import.meta.env.LOCAL_SONGS && !entry
      ? await getLocalSong(signal) : undefined;
    const source = entry ? await loadCatalogMidi(entry, signal) : undefined;
    if (controller.signal.aborted || disposed || previous!==loadGeneration) return;
    const midi = source?.data ?? (local && Uint8Array.from(local.demo.bytes));
    if (!midi) throw Error('Missing MIDI');
    const recording = source?.localAudio || (import.meta.env.DEV && local && import.meta.env.CONTINUOUS_DEMO)
      ? prepareAnalysisPreview(entry?.videoId ?? sandman.videoId,AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])).catch(()=>undefined)
      : undefined;
    const [prepared,motion] = await Promise.all([recording,entry && loadCatalogMotion(entry,signal,projectEngineHash)]);
    if (controller.signal.aborted || disposed || busy || modelBusy || exporting || previous!==loadGeneration) return;
    if (local) engine.offerDemo(local.demo);
    else if (motion) engine.offerDemo({...motion,bytes:Array.from(midi)});
    notifications.invalidate('local-song');
    youtube.restore();
    await loadFile(midi,(entry?.title ?? sandman.title)+'.mid');
    if (bytes!==midi || !audio || !plan || disposed) return;
    const hash = sourceReferences.find(ref=>ref.kind==='midi')?.sha256;
    const sync = local ? songTiming(local,hash,plan.duration)
      : entry && hash===entry.midiSha256 && validatedTiming(entry.videoId,entry.points,plan.duration);
    if (!sync) {
      notifications.post('audio','error',{title:msg('Check the MIDI and video timing.','MIDI와 영상의 싱크를 확인해 주세요.')});
      return;
    }
    if (controller.signal.aborted || busy || modelBusy || exporting || previous+1!==loadGeneration) return;
    youtube.restore(sync,prepared);
    controls();
    if (!youtube.startRecording()) {
      if (recording) notifications.post('audio','warning',{
        title:msg('Could not prepare audio. Connecting to YouTube.', '음원을 준비하지 못해 YouTube 영상으로 연결합니다.'),
      });
      get<HTMLButtonElement>('youtube-connect').click();
    }
    get<HTMLButtonElement>('play').click();
  } catch {
    if (!controller.signal.aborted) notifications.post('audio','error',{
      title:msg('Could not load the song. Open a drum MIDI file.', '곡을 불러올 수 없습니다. 드럼 MIDI 파일을 열어 주세요.'),action:panelAction('source'),
    });
  } finally {
    controller.abort();
    notifications.invalidate('local-song');
    openingSong = undefined;
  }
}
const pageParams = new URLSearchParams(location.search);
const openLink = mountStudioLink(app,()=>!openingSong && !busy && !modelBusy && !exporting && !disposed,()=>!!plan,playUnlisted);
if (mcpEnabled) {
  const account=await import('./songsterr-mcp');
  void account.checkConnection().catch(()=>{});
  get<HTMLButtonElement>('mcp-play').onclick=()=>{
    const link=scoreUrl(get<HTMLInputElement>('youtube-url').value);
    if (link) openLink(link);
  };
  get<HTMLButtonElement>('mcp-disconnect').onclick=async()=>{
    openingSong?.abort();
    try {
      await account.disconnect();
      notifications.post('songsterr','info',{title:msg('Songsterr disconnected','Songsterr 연결을 해제했습니다')});
    } catch { notifications.post('songsterr','error',{title:msg('Could not end the session. Retry.','연결 해제에 실패했습니다. 다시 시도하세요.')}); }
  };
}
{
  const find=get<HTMLButtonElement>('song-find');
  const original=find.onclick;
  find.onclick=async function(event) {
    const input = get<HTMLInputElement>('youtube-url');
    const link = input.value;
    if (!bytes) {
      if (import.meta.env.DEV && import.meta.env.LOCAL_SONGS && matchesSandman(link)) return playLinkedSong();
      const entry = matchSong(await catalog,link);
      if (input.value!==link || disposed) return;
      if (!bytes && entry) return playLinkedSong(entry);
    }
    return original?.call(this,event);
  };
}

if (import.meta.env.DEV && import.meta.env.DRUM_CONNECT && location.hash.startsWith('#connect=')) {
  const { connectedDrums, songsterrError } = await import('./landing-songsterr');
  const controller = new AbortController();
  const operation = notifications.begin('songsterr', {
    title: msg('Opening drum part…', '드럼 파트를 여는 중…'),
    action: { label: msg('Cancel', '취소'), run: () => controller.abort() },
  });
  void Promise.allSettled([initializeStudio(true), connectedDrums(controller.signal)]).then(async ([setup, result]) => {
    if (controller.signal.aborted || disposed || bytes || busy || modelBusy || exporting) {
      notifications.invalidate('songsterr');
      return;
    }
    if (setup.status === 'rejected' || result.status === 'rejected') {
      notifications.finish(operation, 'error', {
        title: msg('Could not load the drum part', '드럼 파트를 가져오지 못했습니다'),
        detail: songsterrError(result.status === 'rejected' ? result.reason : setup),
        action: panelAction('source'),
      });
      return;
    }
    if (result.value.score && import.meta.env.VIDEO_ANALYSIS) {
      notifications.invalidate('songsterr');
      await playUnlisted(result.value.score,undefined,result.value);
      return;
    }
    const { file, warnings } = result.value;
    const midi = new Uint8Array(await file.arrayBuffer());
    notifications.invalidate('songsterr');
    if (controller.signal.aborted || disposed || bytes || busy || modelBusy || exporting) return;
    await loadFile(midi, file.name);
    if (bytes !== midi || !audio || !plan) return;
    if (warnings) notifications.post('conversion', 'warning', {
      title: msg('Check the converted rhythm against the score.', '변환한 리듬을 악보와 대조해 주세요.'),
      detail: msg('Conversion warnings: {0}', '변환 경고 {0}건', warnings),
    });
    get<HTMLButtonElement>('play').click();
  });
} else if (incomingPart!==undefined) {
  // A bookmark opens an independent Studio. Never start or wait for the landing demo.
  const controller=openingSong=new AbortController();
  const generation=loadGeneration;
  const part=incomingPart;
  get('stage-empty').hidden=true;
  let initialVideo:string|undefined;
  if (part) {
    const earlyArtist=typeof part.meta.artist==='string' ? part.meta.artist : '';
    const earlyTitle=typeof part.meta.title==='string' ? part.meta.title : '';
    try { initialVideo=takeVideoChoice(part.url,earlyArtist,earlyTitle,localStorage); } catch { /* optional */ }
    const tabVideo=typeof part.meta.video==='string' && /^[\w-]{11}$/.test(part.meta.video) ? part.meta.video : undefined;
    initialVideo??=tabVideo ?? matchingVideo(part.url,earlyArtist,earlyTitle);
    arrival.begin(part,initialVideo);
  }
  void (async()=>{
    let opened=false;
    try {
      const [setup,converted]=await Promise.allSettled([initializeStudio(true),part
        ? convertBookmark(part,controller.signal) : Promise.reject(Error('metadata'))]);
      if (controller.signal.aborted || generation!==loadGeneration || disposed || bytes || busy || modelBusy || exporting) return;
      if (converted.status==='rejected') throw converted.reason;
      if (!part || setup.status==='rejected') throw Error('setup');
      arrival.preparing();
      const {file,warnings,artist,title}=converted.value;
      const resolvedArtist=artist ?? (typeof part.meta.artist==='string' ? part.meta.artist : '');
      const resolvedTitle=title ?? (typeof part.meta.title==='string' ? part.meta.title : '');
      if (!initialVideo) {
        try { initialVideo=takeVideoChoice(part.url,resolvedArtist,resolvedTitle,localStorage); } catch { /* optional */ }
        initialVideo??=matchingVideo(part.url,resolvedArtist,resolvedTitle);
      }
      const chosenVideo=arrival.takeQueuedVideo() ?? initialVideo;
      const midi=new Uint8Array(await file.arrayBuffer());
      if (controller.signal.aborted) return;
      await loadFile(midi,file.name,true);
      const activeTransport=():StudioTransport|null=>audio;
      const transport=activeTransport();
      if (!transport || !plan || bytes!==midi || controller.signal.aborted || disposed) return;
      const finalVideo=arrival.takeQueuedVideo() ?? chosenVideo;
      await connectVerifiedTiming(finalVideo,controller.signal);
      if (transport!==activeTransport() || controller.signal.aborted || disposed) return;
      if (!notifications.unresolved.some(n=>n.scope==='performance')) notifications.invalidate('performance');
      if (warnings) notifications.post('conversion','warning',{
        title:msg('Check the converted rhythm against the score.', '변환한 리듬을 악보와 대조해 주세요.'),
        detail:msg('Conversion warnings: {0}', '변환 경고 {0}건',warnings),
      });
      await arrival.completeLoad(midi,file.name,finalVideo);
      if (transport!==activeTransport() || controller.signal.aborted || disposed) return;
      await transport.play(undefined,()=>{}).catch(()=>{});
      if (transport!==activeTransport() || controller.signal.aborted || disposed) return;
      if (transport.playing) status(msg('Playing','연주 중'),'playing');
      arrival.ready(part,transport,youtube.videoId ?? finalVideo);
      opened=true;
      controls();
    } catch (error) {
      if (!controller.signal.aborted) {
        const {songsterrError}=await import('./landing-songsterr');
        notifications.post('songsterr','error',{title:songsterrError(error),
          action:{label:msg('Open MIDI','MIDI 열기'),run:()=>get<HTMLButtonElement>('start-upload').click()}});
      }
    } finally {
      openingSong=undefined;
      if (!opened) arrival.finish();
      if (!plan) get('stage-empty').hidden=false;
    }
  })();
} else if (pageParams.get('studio') === '1') {
  if (pageParams.get('sample') === 'side-street') {
    // Use the same exported SMF as the band. An import started by the user
    // always takes precedence over a late response for the example.
    const generation = loadGeneration;
    void initializeStudio(true).then(async () => {
      const current = () => generation === loadGeneration && !disposed && !bytes && !busy && !modelBusy && !exporting;
      if (!current()) return;
      try {
        const response = await fetch(import.meta.env.BASE_URL + 'sample/score.mid', { cache: 'no-cache', signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw Error('Sample MIDI unavailable');
        const data = new Uint8Array(await response.arrayBuffer());
        if (current()) await loadFile(data, 'Side Street.mid');
      } catch {
        if (current()) midiStartError(msg('Could not load the sample MIDI.', '예제 MIDI를 불러올 수 없습니다.'));
      }
    });
  } else void initializeStudio(!!import.meta.env.STUDIO_BETA);
} else {
  app.hidden = true;
  const { mountLanding } = await import('./landing').catch(() => ({ mountLanding: null }));
  if (!mountLanding) {
    app.hidden = false;
    void initializeStudio(!!import.meta.env.STUDIO_BETA);
  } else {
    // Fetch in parallel with the character. EngineClient checks MIDI, settings,
    // rig and prepared data again, with normal worker planning on a miss.
    const groove = import.meta.env.PROD
      ? fetch(import.meta.env.BASE_URL+'assets/studio-groove.json',{cache:'no-cache',signal:AbortSignal.timeout(3500)})
          .then(response=>response.ok ? response.json() : null).catch(()=>null)
      : null;
    let skipGroove = false;
    advanceLanding = mountLanding({
      app, stage, scene, notifications, catalog, liveEnabled:()=>liveEnabled,
      initialize: () => initializeStudio(true),
      async openSong(link,other) {
        if (mcpEnabled && scoreUrl(link)) return playUnlisted(link,other);
        if (other && liveEnabled) return playUnlisted(link,other);
        if (import.meta.env.DEV && import.meta.env.LOCAL_SONGS && matchesSandman(link)) return playLinkedSong();
        const entry = matchSong(await catalog,link);
        if (entry) return playLinkedSong(entry);
        if (liveEnabled && !import.meta.env.STUDIO_BETA) return playUnlisted(link);
        if (plan) { clearPerformance(); bytes = null; controls(); }
        const input = get<HTMLInputElement>('youtube-url');
        input.value = link;
        input.dispatchEvent(new Event('input'));
        if (import.meta.env.DEV && import.meta.env.LOCAL_SONGS && scoreUrl(link)) {
          const { requestDrums, songsterrError } = await import('./landing-songsterr');
          const task = new AbortController();
          const previous = loadGeneration;
          notifications.begin('songsterr', {title:msg('Opening drum part…','드럼 파트를 여는 중…'),
            action:{label:msg('Cancel','취소'),run:()=>task.abort()}});
          try {
            const {file,warnings} = await requestDrums(link,task.signal);
            const midi = new Uint8Array(await file.arrayBuffer());
            if (task.signal.aborted || disposed || loadGeneration !== previous) return;
            await loadFile(midi,file.name);
            if (bytes !== midi || !audio || !plan) return;
            if (warnings) notifications.post('conversion','warning',{title:msg('Check the converted rhythm against the score.','변환한 리듬을 악보와 대조해 주세요.')});
            get<HTMLButtonElement>('play').click();
          } catch (error) {
            if (task.signal.aborted || disposed || loadGeneration !== previous) return;
            notifications.post('conversion','warning',{title:songsterrError(error),action:panelAction('source','upload')});
          } finally { notifications.invalidate('songsterr'); }
        }
        openPanel('source');
        get<HTMLButtonElement>('song-find').click();
        if (!plan) notifications.post('audio','info',{
          title:msg('Open a matching drum MIDI to play along.', '이 곡의 드럼 MIDI를 열어 연주하세요.'),
          action:{label:msg('Open MIDI','MIDI 열기'),run:()=>get<HTMLButtonElement>('upload').click()},
        });
      },
      async playDemo(id) {
        await loadSelectedDemo(id);
        if (audio && plan && get<HTMLSelectElement>('demo-select').value===id) get<HTMLButtonElement>('play').click();
      },
      cancelDemo() {
        skipGroove = true;
        if (demoController) {
          notifications.invalidate('performance');
          cancelPreparation();
        }
      },
      async loadStudioDemo() {
        const prepared = await groove;
        if (skipGroove || disposed) return null;
        if (prepared) engine.offerDemo(prepared);
        await loadSelectedDemo('studio');
        return audio;
      },
      importMidi:openUserMidi,
      restore() {
        advanceLanding = undefined;
        scene.setTheme(theme);
        scene.resize();
        scene.setCamera('stage');
        controls();
        camera.reframe();
        timeline.resize();
        camera.focusMobile();
      },
    });
  }
}
window.addEventListener('beforeunload',()=>{disposed=true;pendingHardware?.staged.dispose();stagedEngine?.dispose();releaseOpening();strokes.dispose();youtube.disconnect();demoController?.abort();engine.dispose();synthesis.cancel();audio?.dispose();scene.dispose();timeline.dispose();resizeObserver.disconnect();disposeNotifications();if(downloadUrl)URL.revokeObjectURL(downloadUrl);});
