import { diagnosticTitle } from './engine-messages';
import type { LayoutDelta } from './hardware-change';
import { bindText, msg, raw } from './i18n';
import { categories, type Category, type HardwareReview, type Interval } from './hardware-review';

const names: Record<Category, string> = {
  posture: msg("Posture · unique times", "자세 · 중복 제외"), anatomy: msg("Arm limits", "팔 한계"), palm: msg("Palm limits", "손바닥 한계"),
  equipment: msg("Equipment path", "장비 경로"), impact: msg("Body at impact", "타격 순간 신체"), torso: msg("Torso core", "몸통 중심부"),
  TOOL_EQUIPMENT_PATH_CLEARANCE: msg("Stick / equipment", "스틱 · 장비"), TOOL_PAIR_PATH_CLEARANCE: msg("Stick / stick", "스틱 · 스틱"),
};

export function renderHardwareReport(summary: HTMLElement, root: HTMLElement, review: HardwareReview | null, applied: boolean,
  seats: [number, number], changes: LayoutDelta[], clock: (time: number) => string, seek: (time: number) => void) {
  summary.replaceChildren(); root.replaceChildren();
  let section = summary;
  const note = (text: string) => {
    const p = document.createElement('p'); p.className = 'hint'; bindText(p,text); section.append(p);
  };
  if (changes.length) {
    note(applied ? msg("Applied adjustments", "적용한 조정") : msg("Proposed adjustments", "조정 제안"));
    const mm = (delta: number) => (delta > 0 ? '+' : '−') + Number((Math.abs(delta) * 1000).toFixed(2)) + ' mm';
    const axes = ['X', 'Y', 'Z'];
    for (const { piece, position, radius } of changes) {
      const shifts = position.flatMap((d, i) => Math.abs(d) > 1e-10 ? [axes[i] + ' ' + mm(d)] : []);
      const label = piece ? raw(piece.label) : msg("Seat", "좌석");
      if (shifts.length) note(msg("{0} · {1}", "{0} · {1}", label, raw(shifts.join(' / '))));
      if (Math.abs(radius) > 1e-10) note(msg("{0} radius · {1}", "{0} 반지름 · {1}", label, raw(mm(radius))));
    }
  }
  if (!review) { note(msg("No song loaded. Only the supports, reach and pedals were checked.", "곡이 없어 지지대·도달 범위·페달만 검사했습니다.")); return; }
  if (!applied) note(review.reason ? {
    source: msg("The source notes or edits changed.", "원본 음표나 편집 내용이 달라졌습니다."),
    contact: msg("Some required hits, controls or contacts could not be preserved.", "필수 타격·제어 동작 또는 접촉을 유지할 수 없습니다."),
    physical: msg("The sticks have a new or deeper obstruction.", "스틱 경로에 새 간섭이 생기거나 겹침이 깊어졌습니다."),
    missing: msg("Some measurements are missing. Try fitting again.", "일부 측정값이 없습니다. 다시 맞춰 보세요."),
  }[review.reason] : msg("The current layout is still active. Check the changes before applying.", "현재는 기존 배치입니다. 변경된 항목을 확인한 후 적용하세요."));
  if (review.reason === 'source') return;
  if (review.contactCode) note(diagnosticTitle(review.contactCode));
  const cm = (m: number) => Number((m * 100).toFixed(1));
  note(msg("Seat {0} → {1} cm · Hits with moved targets · {2}", "좌석 {0} → {1} cm · 타점 이동 {2}타", cm(seats[0]), cm(seats[1]), review.movedTargets));
  note(msg("Hand reassignments · {0} / Hits with new overlap · {1}", "손 배정 변경 {0}타 · 새 겹침 {1}타", review.changedHands, review.newHits));
  const marker = (time: number, label: string) => {
    const button = document.createElement('button');
    bindText(button, label); button.onclick = () => seek(time); summary.append(button);
  };
  if (review.firstHandChange !== undefined) marker(review.firstHandChange, msg("Hand change at {0}", "{0} 손 배정 변경", clock(review.firstHandChange)));
  if (review.wrist && review.decision !== 'incomplete') {
    const { meters, time, limb } = review.wrist;
    const distance = meters < .0001 ? '<0.1' : (meters * 1000).toFixed(1);
    marker(time, limb === 0
      ? msg("Rig · peak left wrist change {0} mm at {1}", "뼈대 · 왼쪽 손목 최대 차이 {0} mm · {1}", distance, clock(time))
      : msg("Rig · peak right wrist change {0} mm at {1}", "뼈대 · 오른쪽 손목 최대 차이 {0} mm · {1}", distance, clock(time)));
  }
  section = root;
  note(msg("Supports and both pedals passed the fit check. Compared {0} matching times.", "지지대와 양발의 페달 맞춤을 통과했습니다. 같은 시각 {0}곳을 비교했습니다.", review.samples));
  const jumps = new Set<number>();
  if (review.first !== undefined) jumps.add(review.first);
  const list = () => {
    const dl = document.createElement('dl'); dl.className = 'metrics'; root.append(dl);
    return (label: string, left: string | number, right: string | number, worse = false, time?: number) => {
      const row = document.createElement('div'), title = document.createElement('dt'), value = document.createElement('dd');
      bindText(title, label); value.textContent = `${left} → ${right}`;
      if (worse) {
        const bold = document.createElement('strong'); bold.append(value.firstChild!); value.append(bold);
        if (time !== undefined) jumps.add(time);
      }
      row.append(title,value); dl.append(row);
    };
  };
  note(applied ? msg("Previous → applied · planner samples", "이전 → 적용 · 연주 계획 표본") : msg("Previous → proposed · planner samples", "기존 → 후보 · 연주 계획 표본"));
  const row = list();
  row(msg("Unassigned hits", "미배정 타격"), ...review.missing, review.missing[1] > review.missing[0]);
  for (const key of categories) {
    const diff = review.paths[key];
    if (diff) row(names[key],diff.before.count,diff.after.count,diff.worse,diff.time);
  }
  if (review.decision === 'incomplete') return;
  note(msg("Same times · peak overlap estimate / longest run", "같은 시각 · 최대 겹침 추정치 / 최장 연속 시간"));
  const pair = list();
  for (const key of categories) {
    const diff = review.paired[key];
    if (!diff) continue;
    const format = (s: Interval) => (s.worst*1000).toFixed(1)+' mm'
      + (key === 'impact' ? '' : ' · '+Math.round(s.longest*1000)+' ms');
    pair(names[key],format(diff.before),format(diff.after),diff.worse,diff.time);
  }
  if (categories.some(k => k !== 'impact' && review.paired[k]?.after.count && !review.paired[k]?.after.longest))
    note(msg("A single affected sample spans 0 ms.", "한 표본에만 나타난 겹침은 0 ms로 표시합니다."));
  for (const time of [...jumps].sort((a,b) => a-b))
    if (time !== review.firstHandChange && time !== review.wrist?.time) marker(time, msg("Inspect at {0}", "{0}에서 확인", clock(time)));
}
