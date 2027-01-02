import { languageControl } from './language-control';
import { strokeBar, strokeSource } from './stroke-review';
import { mcpEnabled, linkButton, linkDialog } from './studio-link';
import { playerMarkup } from './viewing-player';
import { cameraMarkup } from './camera-editor';
import { helpMarkup } from './ui-help';
import { MAX_MIDI_SECONDS } from './studio-time';
import { msg } from './i18n';
import { createElement, Camera, ChartNoAxesColumn, ChevronDown, ChevronUp, Download, Drum, FolderOpen, Upload, Piano, SlidersHorizontal, Repeat, RotateCcw, Undo2, Redo2, UserRound, Volume2, Maximize, Link2 } from 'lucide';

const glyphs = {
  link: Link2, fullscreen: Maximize, upload: Upload, download: Download, source: FolderOpen, character: UserRound, drums: Drum,
  analysis: ChartNoAxesColumn, export: Download, camera: Camera, volume: Volume2, dropdown: ChevronDown,
  piano: Piano, adjust:SlidersHorizontal, expand: ChevronUp, repeat: Repeat, clear: RotateCcw, undo: Undo2, redo: Redo2,
};

/** Keep the labelled controls in place across locale switches and roll toggles. */
export function mountStudioChrome(root: HTMLElement, compact = matchMedia('(max-width: 880px)')) {
  for (const node of root.querySelectorAll<HTMLElement>('[data-glyph]')) {
    const icon = glyphs[node.dataset.glyph as keyof typeof glyphs];
    node.prepend(createElement(icon, { width: 17, height: 17, 'stroke-width': 1.8, 'aria-hidden': 'true', focusable: 'false' }));
  }
  // Move the live controls, preserving audio, listeners and range values.
  const dock = root.querySelector<HTMLElement>('.playback-dock')!;
  const utilities = root.querySelector('.utilities')!;
  const editor = root.querySelector('.editor')!;
  const transport = dock.querySelector<HTMLElement>('.transport')!;
  const original = Array.from(transport.children);
  const mobile = ['.volume','.time-display','#reset','#loop','#play'].map(selector => transport.querySelector(selector)!);
  const placePlayback = () => {
    if (compact.matches) {
      transport.append(...mobile);
      editor.prepend(dock);
    } else {
      transport.append(...original);
      utilities.before(dock);
    }
  };
  placePlayback();
  compact.addEventListener('change',placePlayback);
  const toggle = root.querySelector<HTMLButtonElement>('#roll-toggle')!;
  const roll = root.querySelector<HTMLElement>('#roll-detail')!;
  toggle.onclick = () => {
    roll.hidden = !roll.hidden;
    toggle.setAttribute('aria-expanded', String(!roll.hidden));
  };
}

/** Action-first workspace. Detailed diagnostics live in Analysis. */
export const studioTemplate = `  <header class="toolbar">
    <div class="project-title">
      <a id="drum-home" href="?lang=en" aria-label="${msg('Home', '홈')}" title="${msg('Home','홈')}">
        <img id="studio-logo" src="${import.meta.env.BASE_URL}icons/headphones.png" alt="">
      </a>
      <div id="modes" role="group" aria-label="${msg('Workspace','작업 모드')}">
        <button id="view-mode" aria-pressed="true">${msg('View','보기')}</button>
        <button id="edit-mode" aria-pressed="false" aria-controls="roll-detail">${msg('Edit','편집')}</button>
      </div>
      <div class="project-names"><h1>Drum VRM</h1><span id="stage-file" dir="auto"></span></div>
    </div>
    <div class="playback-dock">
      <button id="song-title" dir="auto" popovertarget="song-file"></button>
      <div class="transport" role="group" aria-label="${msg("Playback controls", "재생 제어")}">
        <button id="cancel-fit" class="cancel-task" hidden>${msg("Cancel fit", "맞춤 취소")}</button>
        <button id="cancel-analysis" class="cancel-task" hidden>${msg("Cancel preparation", "준비 취소")}</button>
        <button id="reset" aria-label="${msg("Back to start", "처음으로")}" title="${msg("Back to start", "처음으로")}" disabled></button>
        <button id="play" aria-label="${msg("Play", "재생")}" title="${msg("Play / pause (Space)", "재생 / 일시정지 (Space)")}" disabled></button>
        <button id="loop" data-glyph="repeat" aria-label="${msg('Repeat', '반복')}" title="${msg('Repeat', '반복')}" aria-pressed="false" aria-controls="loop-range" disabled></button>
        <output class="time-display"><span id="current-time">00:00</span> / <span id="duration">00:00</span></output>
        <button id="edit-mute"></button>
        <label class="volume" data-glyph="volume"><input id="volume" aria-label="${msg("Volume", "음량")}" title="${msg("Volume", "음량")}" type="range" min="0" max="1" step="0.01" value="0.6"/></label>
      </div>
    </div>
    <div class="utilities">
      ${linkButton}
      <button id="notifications-toggle"></button>
      <button id="theme" aria-label="${msg("Switch to dark mode", "다크 모드로 전환")}" title="${msg("Switch theme", "테마 전환")}">${msg("Dark", "다크")}</button>
      ${languageControl('language')}
      <button data-panel="export" data-glyph="export" aria-expanded="false" aria-controls="panel-export">${msg("Export", "내보내기")}</button>
    </div>
  </header>
  ${linkDialog}
  <div id="song-file" dir="auto" popover></div>
  <main class="workspace">
    <nav class="menus" aria-label="${msg("Settings menus", "설정 메뉴")}">
      <button data-panel="source" data-glyph="source" aria-expanded="false" aria-controls="panel-source">${msg("Files / Audio", "파일 · 오디오")}</button>
      <button data-panel="character" data-glyph="character" aria-expanded="false" aria-controls="panel-character">${msg("Character", "캐릭터")}</button>
      <button data-panel="drums" data-glyph="drums" aria-expanded="false" aria-controls="panel-drums">${msg("Drums", "드럼")}</button>
      <button data-panel="analysis" data-glyph="analysis" aria-expanded="false" aria-controls="panel-analysis">${msg("Analysis", "분석")}<span id="analysis-badge" hidden></span></button>
    </nav>
    <section class="studio" aria-label="${msg("3D drum performance", "3D 드럼 연주")}">
      <div class="stage-bar">
        <span id="recording-badge" hidden>${msg('Tab audio','탭 음원')}</span>
        <button id="add-recording" hidden>${msg('YouTube sync','YouTube 싱크')}</button>
        <span id="status">${msg("Idle", "대기")}</span>
        <button id="camera-views" class="camera-mobile" aria-haspopup="dialog" data-glyph="dropdown">${msg('Views','시점')}</button>
        <div id="camera-context" hidden>
          <span id="camera-state" aria-live="polite"></span>
          <button id="camera-pin" hidden title="${msg('Save this view for the entire shot and lock it','현재 구도를 이 컷 전체에 저장하고 잠급니다')}">${msg('Pin to shot','이 컷에 고정')}</button>
          <button id="camera-keep" hidden title="${msg('Protect this edit on regeneration','자동 생성해도 이 편집을 유지합니다')}">${msg('Lock shot','컷 잠금')}</button>
          <button id="camera-unlock" hidden>${msg('Unlock shot','잠금 해제')}</button>
          <button id="camera-revert" hidden title="${msg('Return to the directed view','자동 연출 시점으로 돌아갑니다')}">${msg('Revert view','시점 복귀')}</button>
        </div>
        <div class="view-controls" role="group" data-glyph="camera" aria-label="${msg("Camera view", "카메라 시점")}">
          <button id="camera-auto" aria-pressed="false" disabled>${msg("Director", "자동 연출")}</button>
          <span id="camera-view-options" class="camera-options">
          <button data-camera="stage" aria-pressed="true">${msg("Stage", "연주")}</button>
          <button data-camera="front" aria-pressed="false">${msg("Front", "정면")}</button>
          <button data-camera="top" aria-pressed="false">${msg("Top", "위")}</button>
          <button data-camera="left" aria-pressed="false" title="${msg("Player’s left side", "연주자의 왼쪽 측면")}">${msg("Left side", "왼쪽")}</button>
          <button data-camera="right" aria-pressed="false" title="${msg("Player’s right side", "연주자의 오른쪽 측면")}">${msg("Right side", "오른쪽")}</button>
          <button data-camera="player" aria-pressed="false">${msg("Player", "연주자")}</button>
          </span>
          <button id="expand-view" data-glyph="fullscreen" aria-label="${msg('Full screen','전체화면')}" title="${msg('Full screen','전체화면')}" disabled></button>
        </div>
      </div>
      <div class="stage-view" id="stage-view"><div id="youtube-dock" hidden></div><canvas id="stage" aria-label="${msg("Drum kit and performance skeleton", "드럼 세트와 연주 스켈레톤")}"></canvas><div id="video-frame" aria-hidden="true"></div>
        ${playerMarkup}
        <div id="stage-empty" class="stage-empty">${linkButton}<button id="start-upload">${msg("Import MIDI", "MIDI 불러오기")}</button><button id="start-demo">${msg("Prepare demo", "데모 재생 준비")}</button></div></div>
    </section>
    <aside id="inspector" class="inspector" hidden>
      <div class="inspector-heading"><h2 id="panel-title"></h2><button id="close-panel" aria-label="${msg("Close settings", "설정 닫기")}" title="${msg("Close (Esc)", "닫기 (Esc)")}"></button></div>
      <section id="panel-character" class="panel" hidden>
        <div class="model-switch" role="group" aria-label="${msg('Character library','캐릭터 라이브러리')}">
          <button aria-controls="model-builtins" aria-pressed="true">${msg('Presets','기본 제공')}</button>
          <button aria-controls="hub-library" aria-pressed="false">${msg('Discover','추천')}</button>
          <button aria-controls="model-personal" aria-pressed="false">${msg('My models','내 모델')}</button>
        </div>
        <div id="model-builtins">
        <label class="field">${msg("Character", "캐릭터")}<select id="character-preset"><option value="native">${msg("Default skeleton", "기본 스켈레톤")}</option></select></label>
          <button class="model-link" id="model-more">${msg('Find more on VRoid Hub →','VRoid Hub에서 더 찾기 →')}</button>
        </div>
        <div id="hub-library" hidden>
          <label class="field">${msg('Recommended model','추천 모델')}<select id="hub-model"></select></label>
          <div class="hub-source"><span id="hub-meta"></span><span id="hub-state" hidden></span></div>
          <p class="hint" id="hub-terms"></p>
          <a id="hub-license" target="_blank" rel="noopener noreferrer" hidden>${msg('License ↗','라이선스 ↗')}</a>
          <a id="hub-source" target="_blank" rel="noopener noreferrer" data-glyph="download"><span></span></a>
          <div id="hub-guide">
            <p class="hint">${msg('Sign in on Hub, select Download, review the terms and save the .vrm file.','Hub 로그인 후 Download를 누르고 이용 조건을 확인해 .vrm 파일을 받으세요.')}</p>
          </div>
          <button id="hub-use" hidden>${msg('Use model','모델 적용')}</button>
          <button id="hub-remove" hidden>${msg('Remove from browser','브라우저에서 삭제')}</button>
        </div>
        <div id="model-personal" hidden>
        <div class="button-row"><button id="character-import">${msg("Import VRM / ZIP / FBX…", "VRM / ZIP / FBX 불러오기…")}</button><button id="character-import-folder">${msg("Import folder…", "폴더 불러오기…")}</button></div><input id="character-file" type="file" accept=".vrm,.zip,.fbx,.png,.jpg,.jpeg" multiple hidden/><input id="character-folder" type="file" webkitdirectory multiple hidden/>
          <div id="model-saved"></div>
          <button class="model-link" id="model-find">${msg('Browse recommendations →','추천 모델 보기 →')}</button>
        </div>
        <div id="hub-drop" hidden>
          <button id="hub-save" aria-describedby="hub-help"><span data-glyph="upload"></span><small>${msg('Choose or drop one or more .vrm files','클릭 또는 .vrm 파일 드래그 · 여러 개 가능')}</small></button>
          <input id="hub-files" type="file" multiple accept=".vrm" hidden/>
          <p class="hint" id="hub-help">${msg('Originals from Discover are saved in this browser.','추천 목록의 원본을 이 브라우저에 저장합니다.')}</p>
        </div>
        <button id="character-cancel" hidden>${msg("Cancel download", "다운로드 취소")}</button>
        <div class="button-row" id="character-defaults" hidden><button id="character-default"></button><button id="character-forget">${msg("Clear browser default", "브라우저 기본값 삭제")}</button></div>
        <p class="hint" id="hub-credit" hidden><a target="_blank" rel="noopener noreferrer"></a></p>
        <p id="character-message" class="field-status"></p>
        <div id="character-info"></div>
        <label class="field">${msg('Motion', '동작 적용')}<select id="motion-mode"><option value="shared">${msg('Shared skeleton', '공통 스켈레톤')}</option><option value="fitted">${msg('Fit to character', '캐릭터별 맞춤')}</option></select></label>
        <label class="field">${msg("Display", "표시")}<select id="character-display"><option value="model">${msg("Model", "모델")}</option><option value="skeleton" selected>${msg("Skeleton", "뼈대")}</option><option value="both">${msg("Model + skeleton", "모델 + 뼈대")}</option><option value="hidden">${msg("Hidden", "숨김")}</option></select></label>
        <label class="check"><input id="performer-gesture" type="checkbox" checked/> ${msg('Head and eye movement', '고개와 시선 움직임')}</label>
        <button id="adjust-sticks" hidden disabled></button>
        <div hidden><input id="character-visible" type="checkbox" checked/><input id="skeleton-visible" type="checkbox" checked/><input id="model-visible" type="checkbox"/></div>
        <details class="help-section"><summary>${msg('Which motion mode?', '동작 적용 방식 안내')}</summary><p class="hint">${msg('Shared skeleton keeps the performance and kit when you change models. If hands, shoes or clothing overlap too much, Fit to character recalculates the layout and motion.', '공통 스켈레톤은 캐릭터를 바꿔도 연주와 배치를 유지합니다. 손·신발·의상이 많이 겹치면 캐릭터별 맞춤으로 배치와 동작을 다시 계산하세요.')}</p><p class="hint">${msg('Check paths again after changing the motion, hit response or model.', '연주 동작, 타격 반응 또는 모델을 변경하면 스틱 경로를 다시 보정하세요.')}</p></details>
        <h3>${msg("Layout", "배치")}</h3>
        <div class="button-row"><button id="kit-fit">${msg("Automatic fit", "자동 맞춤")}</button><button id="kit-fit-restore" disabled>${msg("Undo fit", "맞춤 되돌리기")}</button></div>
        <p id="fit-state" class="field-status">${msg("Default layout", "기본 배치")}</p>
        <p id="calibration-message" class="field-status"></p>
        <button data-open-analysis>${msg("View analysis", "분석 보기")}</button>
        <details><summary>${msg("Manual adjustment", "수동 보정")}</summary>
        <label class="field">${msg("Palm direction", "손바닥 방향")}<select id="palm-orientation"><option value="natural">${msg("Natural / oblique", "자연스러운 사선")}</option><option value="up">${msg("Up", "위")}</option><option value="inward">${msg("Inward / thumbs up", "안쪽 · 엄지 위")}</option><option value="down">${msg("Down", "아래")}</option></select></label>

        <h3>${msg("Seat", "좌석")}</h3>
        <label class="field">${msg("Height (cm)", "높이 (cm)")}<input id="seat-height" type="number" min="30" max="120" step="0.1" required/></label>
        <label class="field">${msg("Seat depth (cm · forward +)", "앞뒤 위치 (cm · 앞쪽 +)")}<input id="seat-forward" type="number" min="-50" max="50" step="0.1" required/></label>
        <div class="button-row"><button id="seat-apply">${msg("Apply seat", "좌석 적용")}</button><button id="seat-auto">${msg("Auto-adjust seat only", "좌석만 자동 조정")}</button></div>
        <button id="kit-layout-reset">${msg("Reset drum layout", "드럼을 기본 배치로")}</button>
        </details>
        <details class="help-section"><summary>${msg("File and model guidance", "파일 · 모델 안내")}</summary><p class="hint">${msg("VRM up to 256 MiB (also in ZIP up to 1 GiB). Larger models must fit 50 MiB after removing unused shapes. Binary FBX 7.4 / 7.5 up to 50 MiB.", "VRM은 최대 256 MiB까지, VRM이 든 ZIP은 최대 1 GiB까지 선택할 수 있습니다. 사용하지 않는 변형을 제거한 VRM과 바이너리 FBX 7.4 / 7.5는 50 MiB 이하여야 합니다.")}</p><p class="hint">${msg("Export .vroid editing files as VRM 0.0 or 1.0. Hair and clothing physics are held still to keep playback and seeking consistent.", ".vroid 편집 파일은 VRM 0.0 또는 1.0으로 내보내세요. 머리카락·옷 물리는 재생과 탐색의 일치를 위해 정지합니다.")}</p><a href="${msg('https://github.com/postmelee/drum-vrm/blob/main/docs/models.md', 'https://github.com/postmelee/drum-vrm/blob/main/docs/models.ko.md')}" target="_blank" rel="noreferrer">${msg("Finding and importing models", "모델 확보 · 업로드 안내")}</a></details>
      </section>
      <section id="panel-drums" class="panel" hidden>
        <label class="field">${msg("Drum kit", "드럼 세트")}<select id="kit-preset"><option value="studio">${msg("Built-in · Studio", "기본 · Studio")}</option><option value="vintage">${msg("Built-in · Vintage", "기본 · Vintage")}</option><option value="electronic">${msg("Built-in · Electronic", "기본 · Electronic")}</option><option value="library">${msg("Acoustic · Innerscene", "어쿠스틱 · Innerscene")}</option><option value="batoski">${msg("Acoustic · Batoski", "어쿠스틱 · Batoski")}</option><option value="smoj">${msg("Low poly · smoj", "로우 폴리 · smoj")}</option></select></label>
        <label class="field">${msg("Hardware layout", "하드웨어 배치")}<select id="kit-hardware"><option value="floor-legs">${msg("Floor tom · three legs", "플로어 탐 · 세 다리")}</option><option value="suspended-floor">${msg("Suspended floor tom · ride stand", "서스펜션 플로어 탐 · 라이드 스탠드")}</option><option value="custom" disabled>${msg("Custom support", "사용자 지정 받침대")}</option></select></label>
        <button id="kit-hardware-restore" hidden disabled>${msg("Undo hardware change", "장착 변경 되돌리기")}</button>
        <h3>${msg("Kit pieces", "세트 구성")}</h3>
        <label class="field">${msg("Piece", "부품")}<select id="piece"><option value="kick">Kick</option><option value="snare">Snare</option><option value="hihat">Hi-hat</option><option value="tomHigh">High tom</option><option value="tomMid">Mid tom</option><option value="tomLow">Low tom</option><option value="crash">Crash L</option><option value="crashRight">Crash R</option><option value="ride">Ride</option></select></label>
        <details><summary>${msg("Manual layout / contacts", "배치 · 타점 수동 조정")}</summary>
          <label class="field">${msg("Contact target", "조절할 타점")}<select id="target-piece"><option value="kick">${msg("Kick pedal / kick layout", "Kick 페달 · 킥 배치")}</option><option value="snare">Snare</option><option value="hihat">${msg("Hi-hat cymbals", "Hi-hat 심벌")}</option><option value="pedalHat">${msg("Hi-hat pedal", "Hi-hat 페달")}</option><option value="tomHigh">High tom</option><option value="tomMid">Mid tom</option><option value="tomLow">Low tom</option><option value="crash">Crash L</option><option value="crashRight">Crash R</option><option value="ride">Ride</option></select></label>
          <label class="field">${msg("Sideways (cm · player right +)", "좌우 (cm · 연주자 오른쪽 +)")}<input id="target-x" type="number" min="-200" max="200" step="1"/></label>
          <label class="field">${msg("Height (cm)", "높이 (cm)")}<input id="target-y" type="number" min="2" max="250" step="1"/></label>
          <label class="field">${msg("Depth (cm · forward +)", "앞뒤 (cm · 앞쪽 +)")}<input id="target-z" type="number" min="-50" max="250" step="1"/></label>
          <div class="button-row"><button id="target-apply">${msg("Apply target", "타점 적용")}</button><button id="target-reset">${msg("Reset target", "타점 초기화")}</button></div>
          <p id="target-message" class="field-status"></p>
        </details>
        <label class="field">${msg("Built-in model", "기본 모델")}<select id="piece-model"><option value="asset" disabled>${msg("Preset / imported model", "프리셋 / 가져온 모델")}</option><option value="standard">${msg("Standard", "표준")}</option><option value="deep">${msg("Deep shell", "깊은 셸")}</option><option value="compact">${msg("Compact", "컴팩트")}</option></select></label>
        <div class="button-row"><button id="piece-reset">${msg("Restore piece preset", "부품을 프리셋으로 복원")}</button><button id="piece-import">${msg("Import GLB for this piece…", "이 부품의 GLB 불러오기…")}</button></div><input id="model-file" type="file" accept=".glb" hidden/>
        <p id="model-message" class="field-status"></p>
        <details><summary>${msg("Appearance / hit response", "외형 · 타격 반응")}</summary>
        <label class="field horizontal">${msg("Color", "색상")}<input id="piece-finish" type="color" value="#6b7280"/></label>
        <label class="field">${msg("Visual scale", "외형 크기")} <output id="piece-scale-value">100%</output><input id="piece-scale" type="range" min="0.75" max="1.25" step="0.01" value="1"/></label>
        <label class="field">${msg("Rotation", "회전")} <output id="piece-rotation-value">0°</output><input id="piece-rotation" aria-label="${msg("Piece rotation", "부품 회전")}" type="range" min="-180" max="180" step="1" value="0"/></label>
        <label class="check"><input id="hit-response" type="checkbox"/> ${msg("Hit response", "타격 반응")}</label><label class="field">${msg("Strength", "반응 강도")}<input id="hit-strength" aria-label="${msg("Hit response strength", "타격 반응 강도")}" type="range" min="0" max="1" step="0.05" value="0.65"/></label>
        <p class="hint">${msg("Appearance settings do not change contact targets or the performance layout.", "외형 설정은 타점과 연주 배치를 바꾸지 않습니다.")}</p></details>
        <details class="help-section"><summary>${msg("Model sources and file guidance", "모델 출처 · 파일 안내")}</summary><p>${msg("Static GLB · Up to 25 MiB", "정적 GLB · 최대 25 MiB")}</p><p>${msg("Use a piece GLB without stands or pedals. Check the surface and contact target after replacing a model.", "받침대·페달이 없는 부품 GLB를 사용하세요. 모델 교체 후 표면과 타점을 확인하세요.")}</p><p>${msg("The three built-in kits use procedural geometry. Innerscene is CC0; Batoski and smoj use CC BY 3.0. Each piece is fitted to its size and contact target.", "기본 3종은 자체 생성 도형입니다. Innerscene은 CC0, Batoski와 smoj는 CC BY 3.0 모델입니다. 부품별로 크기와 타점을 맞춥니다.")}</p><p>${msg("Skinned or rigged GLB, GLTF, FBX, OBJ and BLEND are not directly supported. Convert to a self-contained GLB.", "스킨·뼈대가 있는 GLB와 GLTF·FBX·OBJ·BLEND는 직접 지원하지 않습니다. 외부 파일 참조 없는 GLB로 변환하세요.")}</p><a href="https://github.com/postmelee/drum-vrm/blob/main/docs/research/drum-assets.md" target="_blank" rel="noreferrer">${msg("Model research and licenses", "모델 조사 · 라이선스")}</a></details>
      </section>
      <section id="panel-source" class="panel" hidden>
        <h3 class="section-first">${msg("Project", "프로젝트")}</h3><div class="button-row"><button id="project-save" disabled>${msg("Save project", "프로젝트 저장")}</button><button id="project-open">${msg("Open project…", "프로젝트 열기…")}</button><button id="part-save" disabled>${msg("Export drum part", "드럼 파트 내보내기")}</button><button id="project-relink" hidden>${msg("Relink source files…", "원본 파일 연결…")}</button></div><input id="project-file" type="file" accept=".json" hidden/><input id="project-assets" type="file" accept=".mid,.midi,.wav,.vrm,.zip,.fbx,.png,.jpg,.jpeg,.glb" multiple hidden/><p id="project-message" class="field-status"></p>${helpMarkup(msg('Project help', '프로젝트 도움말'), [msg('Projects include MIDI notes and performance settings. Keep the matching app version and original WAV, VRM, FBX, texture and GLB files for reopening.', '프로젝트에는 MIDI 노트와 연주 설정이 포함됩니다. 다시 열 때 사용할 같은 버전의 앱과 원본 WAV·VRM·FBX·텍스처·GLB를 함께 보관하세요.'), msg('Export the prepared performance as .drumpart.json for Band Studio. Use the same MIDI and engine build in both studios.', 'Band Studio에서 연주할 때는 .drumpart.json으로 내보내세요. 두 스튜디오에서 같은 MIDI와 엔진 빌드를 사용하세요.'), msg('Files are processed in your browser. Source files are matched by content, not just by name.', '파일은 브라우저 안에서 처리합니다. 원본 파일은 이름뿐 아니라 내용도 일치해야 합니다.')])}
        <div id="dropzone"><strong id="file-name">${msg("Choose a MIDI file", "MIDI 파일 선택")}</strong><p id="file-detail" class="hint">${msg("Drop to play · Up to 10 MiB / 7 minutes", "놓으면 자동 연주 · 최대 10 MiB / 7분")}</p><div class="button-row"><button id="upload">${msg("Import MIDI…", "MIDI 불러오기…")}</button></div><input id="file" type="file" accept=".mid,.midi,audio/midi,audio/x-midi" hidden/></div>
        <p id="source-summary" class="field-status"></p><button id="source-analysis" data-open-analysis hidden>${msg("View analysis", "분석 보기")}</button>
        <h3>${msg('YouTube preview', 'YouTube 원곡 미리듣기')}</h3>
        <div id="youtube-settings">
          <label for="youtube-url">${msg('YouTube or Songsterr link', 'YouTube 또는 Songsterr 링크')}</label>
          <input id="youtube-url" type="url" placeholder="https://youtu.be/…" autocomplete="off" spellcheck="false" />
          ${mcpEnabled ? `<div class="button-row">
            <button id="mcp-play" hidden>${msg('Play Songsterr score','Songsterr 악보로 연주')}</button>
            <button id="mcp-disconnect" hidden>${msg('Disconnect Songsterr','Songsterr 연결 해제')}</button>
          </div>` : ''}
          <div id="youtube-community" hidden>
            <label class="check"><input id="youtube-auto-lookup" type="checkbox" checked/>${msg('Apply shared timing on connect','연결할 때 공유 싱크 적용')}</label>
            <p class="hint">${msg('Lookup sends one combined MIDI and video fingerprint.', '조회 시 MIDI와 영상 ID를 합친 해시만 전송합니다.')}</p>
          </div>
          <div class="button-row"><button id="song-find">${msg('Find matches','추천 찾기')}</button><button id="youtube-connect" disabled>${msg('Connect YouTube', 'YouTube 연결')}</button><button id="youtube-stop" hidden>${msg('Use local audio', '기존 오디오로 듣기')}</button><button id="youtube-clear" hidden>${msg('Remove link', '링크 삭제')}</button></div>
          <div class="button-row">
            <button id="youtube-load-mp3">${msg('Open MP3 in this tab…','이 탭에서 MP3 열기…')}</button>
            <button id="youtube-continuous" hidden>${msg('Play tab audio','탭 음원으로 듣기')}</button>
            <button id="youtube-release" hidden>${msg('Remove tab audio','탭 음원 지우기')}</button>
          </div>
          <input type="file" hidden id="youtube-mp3" accept=".mp3,audio/mpeg">
          <div id="song-results" hidden aria-live="polite">
            <label for="song-query">${msg('Artist and song', '아티스트와 곡명')}</label>
            <input id="song-query" maxlength="180" autocomplete="off" />
            <div id="song-options"></div>
            <a id="song-search" target="_blank" rel="noopener noreferrer"></a>
          </div>
          <div id="youtube-sync" hidden>
            <div class="button-row">
              <button id="youtube-analyse">${msg('Auto-sync from audio…','음원으로 자동 보정…')}</button>
              ${import.meta.env.DEV && import.meta.env.VIDEO_ANALYSIS ? `<button id="youtube-video-analysis">${msg('Analyze YouTube locally','YouTube 로컬 분석')}</button>` : ''}
              <button id="youtube-undo" hidden>${msg('Undo auto-sync','자동 보정 취소')}</button>
            </div>
            <input id="youtube-recording" type="file" accept="audio/*,.wav,.mp3,.flac,.m4a" hidden />
            <label class="field">${msg('MIDI start in video (s)', '영상 속 MIDI 시작 (초)')}<input type="number" min="-360" max="86400" step="0.001" value="0" id="youtube-offset"/></label>
            <div class="button-row"><button id="youtube-earlier">−0.1 s</button><button id="youtube-later">+0.1 s</button><button id="youtube-first">${msg('First hit here', '여기를 첫 타로')}</button></div>
            <label class="field">${msg('Motion tempo (%)', '연주 동작 속도 (%)')}<input type="number" min="50" max="200" step="0.001" value="100" id="youtube-tempo"/></label>
            <div id="sync-count" class="field-status" hidden></div>
            <button id="youtube-unapply" hidden>${msg('Undo shared timing','공유 싱크 적용 취소')}</button>
            <div class="button-row">
              <button id="youtube-remember" hidden>${msg('Save timing here','이 기기에 싱크 저장')}</button>
              <button id="youtube-forget" hidden>${msg('Forget timing','저장한 싱크 삭제')}</button>
            </div>
            <details id="youtube-sharing" hidden>
              <summary>${msg('Share timing with others','다른 사용자와 싱크 공유')}</summary>
              <p class="hint">${msg('Publish the combined fingerprint and timing anchors. Keep this browser’s site data to update or withdraw them.', '조합 해시와 기준점을 공개합니다. 수정·철회하려면 이 브라우저의 사이트 데이터를 유지하세요.')}</p>
              <div class="button-row">
                <button id="youtube-share">${msg('Publish timing','싱크 공유하기')}</button>
                <button id="youtube-withdraw" hidden>${msg('Withdraw timing','공유 철회')}</button>
              </div>
            </details>
            <details id="sync-points">
              <summary>${msg('Sync anchors','싱크 기준점 보정')}</summary>
              <p class="hint">${msg('Match the same drum hit in the MIDI and video near each end. Capture each time separately or enter seconds.', '곡 앞뒤에서 각각 같은 타격을 찾아 MIDI와 영상 시각을 따로 찍거나 초 단위로 입력하세요.')}</p>
              ${['a','b'].map((key,i)=>`<fieldset>
                <legend>${i ? msg('B · Late hit','B · 뒷부분') : msg('A · Early hit','A · 앞부분')}</legend>
                <label>${msg('MIDI (s)','MIDI (초)')}<input id="sync-${key}-midi" type="number" min="0" step="0.001" max="${MAX_MIDI_SECONDS}" /></label>
                <button id="sync-${key}-note">${msg('Nearest hit','가까운 타격')}</button>
                <label>${msg('Video (s)','영상 (초)')}<input id="sync-${key}-video" type="number" min="0" max="86400" step="0.001"/></label>
                <button id="sync-${key}-time">${msg('Video now','현재 영상 시각')}</button>
              </fieldset>`).join('')}
              <p class="hint">${msg('After fitting A and B, capture a new hit in A and add it to adjust a section. Applying A and B again replaces all anchors.', 'A와 B로 보정한 뒤 새 타격을 A에 찍어 추가하면 구간별로 맞춥니다. 두 지점으로 다시 보정하면 기존 기준점을 교체합니다.')}</p>
              <button id="sync-add" hidden>${msg('Add A to current timing','기존 구간에 A 추가')}</button>
              <button id="sync-apply">${msg('Apply two-point sync','두 지점으로 보정')}</button>
            </details>
          </div>
        </div>
        ${helpMarkup(msg('Sync and export', '싱크 조절과 내보내기'), [
          msg('Choose your copy of the same recording, including the intro. Auto-sync reads it locally for timing only. Adjust the start if the video has extra silence. Save timing here reuses the anchors for this MIDI and video in this browser.', '도입부가 같은 원곡 파일을 선택하세요. 자동 보정은 브라우저에서 싱크만 분석합니다. 영상 앞에 여백이 있으면 시작 시각을 조절하세요. 이 기기에 저장하면 같은 브라우저에서 동일 MIDI와 영상에 자동 적용합니다.'),
          msg('MP3 stays in this tab for preview only. Leaving the page releases it. Projects and video exports exclude it.', 'MP3는 이 탭에서만 미리듣기에 사용하고 페이지를 떠나면 지웁니다. 프로젝트와 영상에는 포함되지 않습니다.'),
          msg('Find matches uses YouTube for video titles. Configured searches send the song name to Brave Search or YouTube. Local development can also use TheAudioDB. Open the suggested drum tab and import your MIDI separately.', '추천 찾기는 YouTube에서 제목을 조회합니다. 검색 설정에 따라 곡명을 Brave Search나 YouTube로 보냅니다. 로컬 개발 중에는 TheAudioDB도 사용할 수 있습니다. 추천 드럼 악보를 열고 MIDI는 별도로 불러오세요.'),
          msg('Prepare a MIDI, then connect to YouTube. Press play in the video if needed. Use its volume controls. Repeat is off during preview.', 'MIDI를 준비한 후 YouTube에 연결하세요. 필요하면 영상에서 재생을 눌러 주세요. 음량은 영상에서 조절하며 미리듣기 중에는 반복이 꺼집니다.'),
          msg('Pause the recording at the first drum hit and choose First hit here. Increase the start time to delay the drummer. If the drummer falls behind over time, increase motion tempo.', '영상에서 첫 드럼 소리가 날 때 멈추고 ‘여기를 첫 타로’를 누르세요. 시작 시간을 늘리면 동작이 늦어집니다. 곡 후반으로 갈수록 동작이 뒤처지면 속도를 높이세요.'),
          msg('Projects remember the link and sync. Reconnect after opening. Exports use local audio only.', '프로젝트에는 링크와 싱크가 저장됩니다. 다시 열면 연결을 눌러 주세요. 내보내기에는 로컬 오디오만 사용됩니다.')
        ])}
        <details id="midi-settings"><summary>${msg("MIDI settings", "MIDI 설정")}</summary><div id="selection" hidden><h3>${msg("Tracks", "트랙")}</h3><div id="tracks" class="track-list"></div><label class="field">${msg("MIDI channel", "MIDI 채널")}<select id="channel"><option value="all">${msg("All channels", "전체 채널")}</option></select></label><label class="field">${msg("Drum sound mapping", "드럼 음원 매핑")}<select id="mapping-profile"><option value="gm">General MIDI</option><option value="logicDkdGm">Logic · Drum Kit Designer (GM)</option><option value="songsterrDownloader">Songsterr Downloader (alphaTab 1.8.1)</option></select></label><p id="mapping-provisional" class="field-attention" hidden>${msg("Provisional mapping · choose and apply", "임시 매핑 · 확인 후 적용해 주세요")}</p><p id="mapping-pending" class="field-status"></p><details id="interpretation-options"><summary>${msg("Performance interpretation", "연주 의도 해석")}</summary><label id="count-in-choice" class="check" hidden><input id="count-in-75" type="checkbox"/><span id="count-in-label">${msg("Interpret as count-in", "카운트인으로 해석")}</span></label><div id="hihat-choice" hidden><label class="check"><input id="hihat-policy" type="checkbox"/> ${msg("Link short open / close pairs as a small opening", "짧은 열기·닫기를 작은 개방 동작으로 연결")}</label><label id="hihat-openness-field" class="field" hidden>${msg("Hi-hat opening (%)", "하이햇 열림 (%)")}<input id="hihat-openness" type="number" min="5" max="100" step="1" value="20" disabled/></label><p id="hihat-candidates" class="hint"></p><p class="hint">${msg("Enable only when intended: these may be actual foot hits. Original notes are preserved. The opening value is not a measured cymbal gap or timbre.", "실제 발 타격일 수도 있으므로 의도한 경우에만 선택하세요. 원본 노트는 보존되며, 열림 값은 실제 심벌 간격이나 음색의 측정값이 아닙니다.")}</p></div><p id="interpretation-empty" class="hint">${msg("No additional interpretation candidates in the prepared tracks.", "준비한 트랙에 추가 해석 후보가 없습니다.")}</p><p class="hint">${msg("Note 75 may be a clave in another sound source. Check the source mapping and intended performance. Changes apply after preparing again.", "75번은 다른 음원에서 클라베일 수 있습니다. 원래 음원의 매핑과 연주 의도를 확인하세요. 선택은 다시 준비한 뒤 적용됩니다.")}</p></details><details class="help-section"><summary>${msg("Supported mappings", "지원하는 매핑")}</summary><p class="hint">${msg("New MIDI uploads compare supported mappings automatically. You can override the selected candidate here; corrected GM exports should use General MIDI.", "새 MIDI를 불러오면 지원 매핑을 자동 비교합니다. 여기서 선택된 후보를 직접 바꿀 수 있으며 정상 GM 파일은 General MIDI를 사용하세요.")}</p><p class="hint">${msg("Supports General MIDI, Drum Kit Designer GM mode and the verified Songsterr Downloader drum subset. Its half-open hi-hat, choke and other percussion outputs remain unsupported. GM + ModWheel, V-Drum and device-specific continuous controllers are not supported. Filenames and track names do not identify the authoring app.", "General MIDI, Drum Kit Designer GM 모드와 검증된 Songsterr Downloader 드럼 항목을 지원합니다. 해당 호환 매핑의 반개방 하이햇·초크·기타 타악기는 미지원입니다. GM + ModWheel·V-Drum·장치별 연속 컨트롤러는 지원하지 않습니다. 파일명이나 트랙명으로 제작 프로그램을 확정하지 않습니다.")}</p></details><button id="replan">${msg("Apply settings", "설정 적용")}</button></div></details>
        <h3>${msg("Performance audio", "연주 오디오")}</h3><div class="button-row"><button id="wav-import">${msg("Load WAV…", "WAV 불러오기…")}</button><button id="wav-remove" disabled>${msg("Restore synthesized sound", "합성음으로 복원")}</button></div><input id="wav-file" type="file" accept=".wav,audio/wav" hidden/>
        ${strokeSource}
        <button id="wav-tempo" hidden aria-pressed="false"></button>
        <button id="wav-tail" hidden></button>
        <label class="field">${msg("WAV start position (seconds · relative to MIDI)", "WAV 시작 위치 (초 · MIDI 기준)")}<input id="wav-offset" type="number" min="-300" max="300" step="0.001" value="0"/></label>
        <button id="wav-suggest" hidden></button>
        <label class="check"><input id="wav-ending" type="checkbox"/>${msg("Keep WAV ending after MIDI", "MIDI 뒤의 WAV 여운 포함")}</label>
        <button id="wav-apply">${msg("Apply audio settings", "오디오 설정 적용")}</button>
        <p id="wav-info" class="field-status">${msg("Synthesized drum audio", "합성 드럼 오디오")}</p>${helpMarkup(msg('Audio help', '오디오 도움말'), [msg('Loading a WAV replaces synthesized audio. Positive offsets start the WAV later; the preparation time is added automatically.', 'WAV를 불러오면 합성음을 대체합니다. 시작 위치가 양수이면 WAV가 늦게 시작하며 준비 시간은 자동으로 더해집니다.'), msg('PCM / float WAV · mono or stereo · up to 100 MiB / 7 minutes. Matching tempo markers can suggest a start position. Apply it after checking. Keep the ending to extend playback and video up to the seven-minute limit.', 'PCM / float WAV · 모노·스테레오 · 최대 100 MiB / 7분. 템포 표시가 맞으면 시작 위치를 제안합니다. 확인 후 적용하세요. 여운을 포함하면 최대 7분 범위에서 재생과 영상이 함께 늘어납니다.')])}
        <details><summary>${msg("Demo", "데모")}</summary><label class="field">${msg("Demo selection", "데모 선택")}<select id="demo-select"></select></label><button id="demo-load">${msg("Load", "불러오기")}</button><p class="hint"><a id="demo-notice" target="_blank" rel="noreferrer">${msg("Demo source and terms", "데모 출처 · 이용 조건")}</a></p></details>
      </section>
      <section id="panel-analysis" class="panel" hidden>
        <p id="analysis-summary">${msg("Load a MIDI file to view the analysis.", "MIDI를 불러오면 분석 결과를 확인할 수 있습니다.")}</p>
        <details id="hardware-review" hidden>
          <summary>${msg("Hardware comparison", "장착 전후 비교")}</summary>
          <div id="hardware-summary"></div>
          <div id="hardware-actions" class="button-row" hidden>
            <button id="hardware-discard">${msg("Keep current layout", "기존 배치 유지")}</button>
            <button id="hardware-accept">${msg("Apply reviewed layout", "검토한 배치 적용")}</button>
          </div>
          <div id="hardware-results"></div>
        </details>
        <details id="operation-details"><summary>${msg("Task details", "작업 상세")}</summary><p id="operation-detail" tabindex="-1"></p></details>
        <details><summary>${msg("Mapping comparison", "매핑 비교")}</summary><p id="automatic-mapping" hidden></p><table id="mapping-table" hidden><thead><tr><th scope="col">${msg("Mapping", "매핑")}</th><th scope="col">${msg("Supported notes", "지원 음표")}</th></tr></thead><tbody id="mapping-comparison"></tbody></table><p id="mapping-evidence"></p></details><details><summary>${msg("Audio alignment", "오디오 정렬")}</summary><p id="audio-details"></p></details>
        <p id="fit-details" class="hint"></p>
        <details id="fit-capabilities" hidden><summary>${msg("Layout and hand-pair checks", "배치 · 양손 조합 검사")}</summary><p id="fit-capability-summary" class="hint"></p><ul id="fit-capability-list"></ul></details>
        <button id="analysis-source">${msg("Open MIDI settings", "MIDI 설정 열기")}</button>
        <h3>${msg("Performance information", "연주 정보")} <span id="plan-label">—</span></h3><dl class="metrics"><div><dt>${msg("Song duration", "곡 길이")}</dt><dd id="metric-duration">—</dd></div><div><dt>${msg("Hits", "타격")}</dt><dd id="metric-hits">—</dd></div><div><dt>${msg("Tempo segments", "템포 구간")}</dt><dd id="metric-tempos">—</dd></div></dl>
        <details><summary>${msg("Interpretation and layout", "해석 · 배치 정보")}</summary><p id="interpretation-summary"></p><p id="setup-summary"></p></details><details id="performance-review"><summary>${msg("Pose and synchronization review", "자세 · 동기화 검수")}</summary><label class="field">${msg("Song time (seconds)", "곡 시각 (초)")}<input id="review-time" type="number" min="-0.5" max="${MAX_MIDI_SECONDS}" step="0.001" value="0"/></label><div class="button-row"><button id="review-jump">${msg("Go", "이동")}</button><button id="review-previous">${msg("Previous hit", "이전 타격")}</button><button id="review-next">${msg("Next hit", "다음 타격")}</button></div><div class="button-row"><select id="review-checkpoint" aria-label="${msg("Review checkpoint", "검수 시점")}"><option value="">${msg("Review checkpoint…", "검수 시점…")}</option></select><button id="review-current">${msg("Inspect pose", "현재 자세 검사")}</button><button id="review-trace">${msg("Current stick paths", "현재 스틱 궤적")}</button><button id="review-trace-hide">${msg("Hide paths", "궤적 숨기기")}</button><button id="review-scan">${msg("Review song", "곡 검수")}</button><button id="review-download">${msg("Save review JSON", "검수 JSON 저장")}</button></div><p id="review-status" class="field-status"></p><p id="review-measurement" class="hint"></p><p id="review-posture" class="hint"></p><p id="review-impact" class="hint"></p></details><details id="diagnostics" hidden><summary id="diagnostic-summary"></summary><ul id="diagnostic-list"></ul></details>
        <details id="arrangement-editor"><summary>${msg("Note arrangement", "선택 음표의 연주 편집")}</summary><p class="hint">${msg("Click a piano-roll note or find notes near the current time. Original MIDI and WAV files stay unchanged.", "피아노 롤의 음표를 클릭하거나 현재 시각 주변 음표를 찾으세요. 원본 MIDI와 WAV는 바꾸지 않습니다.")}</p><div class="button-row"><button id="arrangement-nearest">${msg("Notes near current time", "현재 시각 음표")}</button><button id="arrangement-previous">${msg("Previous note", "이전 음표")}</button><button id="arrangement-next">${msg("Next note", "다음 음표")}</button></div><label class="field">${msg("Source note", "원본 음표")}<select id="arrangement-event"><option value="">${msg("None selected", "선택 없음")}</option></select></label><p id="arrangement-detail" class="hint"></p><label class="check"><input id="arrangement-omit" type="checkbox"/> ${msg("Omit this note", "이 음표를 연주에서 제외")}</label><label class="field">${msg("Playing hand", "연주 손")}<select id="arrangement-hand"><option value="auto">${msg("Auto", "자동")}</option><option value="0">${msg("Left", "왼손")}</option><option value="1">${msg("Right", "오른손")}</option></select></label><div class="button-row"><button id="arrangement-apply">${msg("Apply note edit", "음표 편집 적용")}</button><button id="arrangement-reset">${msg("Reset all note edits", "모든 음표 편집 복원")}</button></div><p id="arrangement-status" class="field-status">${msg("If a hand assignment is impossible, the source hit is preserved and reported as unassigned. Edits can be saved in a project.", "손 지정이 불가능한 경우 원본 타격을 보존하고 동작 미배정으로 알립니다. 편집은 프로젝트에 저장할 수 있습니다.")}</p></details>
        <details><summary>${msg("Contact measurements", "접촉 계측")}</summary><p id="contact-info" class="hint">${msg("Compares actual hand-attached stick tips and foot markers with the plan.", "실제 손에 부착한 스틱 끝과 발의 기준점을 계획과 비교합니다.")}</p></details>
        ${helpMarkup(msg('Analysis help', '분석 도움말'), [msg('Expand a diagnostic for its full explanation and a jump to its time. Unassigned motion keeps the original sound and hit time.', '분석 항목을 펼치면 전체 설명과 해당 시각 이동 버튼이 나옵니다. 동작 미배정 타격도 원래 소리와 타격 시각은 유지합니다.'), msg('Song review compares playback and seek poses at 30 fps and near hits. Proxy and foot-marker checks do not guarantee skin, shoe or clothing clearance.', '곡 검수는 30fps와 타격 전후의 재생·탐색 자세를 비교합니다. 근사 형상과 발 기준점 검사로 피부·신발·의상 충돌까지 보장하지는 않습니다.'), msg('Review JSON includes layout, body measurements and numeric results, without original MIDI notes or uploaded assets. It is not sent to a server.', '검수 JSON에는 배치·체형·수치 결과가 포함되며 원본 MIDI 노트와 업로드 파일은 제외합니다. 서버로 전송하지 않습니다.')])}
      </section>
      <section id="panel-export" class="panel" hidden>
        <fieldset id="camera-output" disabled>
          <legend>${msg('Video camera','영상 시점')}</legend>
          <label><input type="radio" name="video-view" id="camera-directed" checked/> ${msg('Follow camera track','자동 연출 적용')}</label>
          <label><input type="radio" name="video-view" id="camera-fixed"/> ${msg('Hold current view for entire video','현재 시점으로 전곡 고정')}</label>
        </fieldset>
        <div class="format"><strong>1280 × 720</strong><span>30 fps</span></div><label class="check"><input type="checkbox" id="mute-export"/> ${msg("Export without audio", "오디오 없이 내보내기")}</label>
        <label class="check"><input id="motion-blur" type="checkbox"/> ${msg("Motion blur", "모션 블러")}</label>
        <button id="export" disabled>${msg("Export video", "영상 추출")}</button><div id="export-progress" hidden><progress id="progress" max="1" value="0"></progress><div class="progress-label"><span id="progress-text">${msg("Checking encoders…", "인코더 확인 중…")}</span><button id="cancel-export">${msg("Cancel", "취소")}</button></div></div>
        <a id="download" class="download-link" hidden>${msg("Download video", "완성된 영상 다운로드")}</a><p id="export-note" class="hint"></p>
        <label class="field">${msg("Space", "공간")}<select id="space-preset"><option value="clean">${msg("Clean", "기본")}</option><option value="studio">${msg("Studio", "스튜디오")}</option><option value="concert">${msg("Concert", "콘서트")}</option><option value="cinematic">${msg("Cinematic", "시네마틱")}</option></select></label>
        <label class="field">${msg("Lighting", "조명")} <output id="lighting-value" for="lighting">100%</output><input id="lighting" type="range" min="0" max="1.5" step="0.01" value="1"/></label>
        <label class="field horizontal">${msg("Video background", "영상 배경")}<input id="background" type="color" value="#ffffff"/></label>
        ${helpMarkup(msg('Export help', '내보내기 도움말'), [msg('Motion blur keeps the center pose sharp. Export takes longer. Space and lighting also apply to the preview.', '모션 블러는 중심 자세의 윤곽을 남기며 추출 시간이 늘어납니다. 공간과 조명은 미리보기에도 적용됩니다.'), msg('Saves MP4 or WebM depending on codec support. Includes 0.5 seconds of preparation and a 0.25-second tail.', '지원 코덱에 따라 MP4 또는 WebM으로 저장합니다. 시작 준비 0.5초와 끝 여운 0.25초를 포함합니다.')])}
        <a class="license-link" href="./licenses.txt" target="_blank">${msg("Open-source and asset licenses", "오픈소스 · 에셋 라이선스")}</a>
      </section>
    </aside>
  </main>
  <section class="editor" aria-label="${msg("MIDI preview", "MIDI 미리보기")}">
    ${strokeBar}
    <div class="editor-toolbar">
      <button id="roll-toggle" data-glyph="piano" aria-expanded="false" aria-controls="roll-detail">${msg('Piano roll', '피아노 롤')}<span data-glyph="expand"></span></button>
      <button id="stroke-toggle" aria-controls="stroke-bar" aria-expanded="false" hidden>${msg('Performance corrections','연주 보정')} <span id="stroke-total"></span></button>
      <span id="mini-title" data-glyph="piano">${msg("Piano roll", "피아노 롤")}</span>
      <div class="overview">
        <canvas id="timeline-overview" aria-hidden="true"></canvas>
        <div id="stroke-markers" hidden></div>
        <input id="seek" aria-label="${msg("Playback position", "재생 위치")}" type="range" min="0" max="1" step="0.001" value="0" disabled/>
      </div>
      <label class="roll-zoom">${msg("Zoom", "확대")} <input id="timeline-zoom" aria-label="${msg("MIDI zoom", "MIDI 확대")}" type="range" min="1" max="16" step="0.25" value="1"/></label>
      <div id="loop-range" role="group" aria-label="${msg('Repeat range', '반복 구간')}" hidden>
        <button id="loop-start" title="${msg('Set start at playhead', '현재 위치를 시작점으로')}">${msg('Set start', '시작 설정')} <span id="loop-start-time">00:00.000</span></button>
        <button id="loop-end" title="${msg('Set end at playhead', '현재 위치를 끝점으로')}">${msg('Set end', '끝 설정')} <span id="loop-end-time">00:00.000</span></button>
        <button id="loop-clear" data-glyph="clear" aria-label="${msg('Reset to full song', '한 곡 전체로 초기화')}" title="${msg('Reset to full song', '한 곡 전체로 초기화')}"></button>
      </div>
    </div>
    <div id="roll-detail" hidden>
      ${cameraMarkup}
      <div id="timeline"></div>
    </div>
  </section>
  <dialog id="camera-sheet" aria-labelledby="camera-sheet-title">
    <header><strong id="camera-sheet-title"></strong><button id="camera-done" autofocus>${msg('Done','완료')}</button></header>
  </dialog>
`;
