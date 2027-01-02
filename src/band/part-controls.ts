import { toggleInspector } from './inspector';
import { getLocale, msg, translate } from '../i18n';
import type { NotificationFeedback } from '../notification-feedback';
import type { BandStage } from './stage';

// A user-picked file stays in this tab. A model/locale refit consumes the
// one-shot File reference on startup. Never place the score or path in a URL.
interface Override { file: File | null; revision: string }

export function drumModeLabel(mode: 'shared' | 'fitted') {
  return mode === 'shared' ? msg('Shared skeleton', '공통 스켈레톤') : msg('Fit to character', '캐릭터별 맞춤');
}

export function partControls(
  stage: BandStage, shell: HTMLElement, media: HTMLMediaElement, feedback: NotificationFeedback,
  tr: (english: string, korean: string) => string, refresh: () => void,
) {
  const dialog = document.getElementById('partDialog') as HTMLDialogElement;
  const open = document.getElementById('drumPart') as HTMLButtonElement;
  const choose = document.getElementById('choosePart') as HTMLButtonElement;
  const included = document.getElementById('includedPart') as HTMLButtonElement;
  const reset = document.getElementById('resetPart') as HTMLButtonElement;
  const file = document.getElementById('drumFile') as HTMLInputElement;
  const wait = document.getElementById('partWait') as HTMLDialogElement;
  const cancel = document.getElementById('cancelPart') as HTMLButtonElement;
  const revision = document.querySelector<HTMLMetaElement>('meta[name="project-sha256"]')!.content;
  let override: Override | undefined;
  const show = () => {
    media.pause();
    const part = stage.drumPart;
    document.getElementById('partName')!.textContent =
      part ? override?.file?.name ?? tr('Embedded drum part', '포함된 드럼 파트') : tr('Original take', '기본 연주');
    document.getElementById('partSummary')!.textContent = [
      stage.plan.hits.length.toLocaleString(getLocale()) + tr(' hits', '타'),
      part && translate(drumModeLabel(part.motionMode)),
    ].filter(Boolean).join(' · ');
    included.hidden = !stage.embeddedPart || stage.embeddedPart === part?.sha256;
    reset.hidden = !part;
    toggleInspector(dialog);
  };
  const indicate = () => open.classList.toggle('selected', !!stage.drumPart);

  const progress = (step: string) => {
    for (const item of wait.querySelectorAll<HTMLElement>('[data-step]')) {
      if (step === item.dataset.step) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    }
  };

  async function apply(pick: File | 'embedded' | null) {
    if (shell.inert) return;
    media.pause();
    dialog.close();
    const controller = new AbortController();
    shell.inert = true;
    try {
      if (pick) {
        document.getElementById('partFileName')!.textContent =
          pick === 'embedded' ? tr('Embedded drum part', '포함된 드럼 파트') : pick.name;
        progress('check');
        cancel.onclick = () => controller.abort();
        wait.oncancel = event => { event.preventDefault(); controller.abort(); };
        wait.showModal();
      }
      await feedback.run('project', msg('Preparing drum part', '드럼 파트 준비 중'),
        pick ? msg('Drum part loaded', '드럼 파트를 불러왔습니다') : msg('Original drums restored', '기본 연주를 복원했습니다'),
        { label: msg('Drum part', '드럼 파트'), run: show }, async () => {
          // Let the progress notice paint before the synchronous WASM checks.
          await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
          try {
            await stage.setDrumPart(pick ?? undefined, { signal: controller.signal, progress });
            override = pick === 'embedded' ? undefined : { revision, file: pick };
          } catch (error) {
            if (controller.signal.aborted) feedback.cancel();
            else throw error;
          }
        });
    } finally {
      wait.close();
      cancel.onclick = wait.oncancel = null;
      shell.inert = false;
      indicate();
      refresh();
      open.focus({ preventScroll: true });
    }
  }
  open.onclick = show;
  choose.onclick = () => file.click();
  file.onchange = () => {
    const pick = file.files?.[0];
    file.value = '';
    if (pick) void apply(pick);
  };
  included.onclick = () => void apply('embedded');
  reset.onclick = () => void apply(null);
  indicate();
  return {
    reopen(url: URL) {
      const edits = stage.strings.overrides();
      if (!override && !edits.length) { location.href = url.href; return; }
      try {
        history.replaceState({ ...history.state, drumRefit: override, stringRefit: { revision, edits } }, '', url);
        location.reload();
      } catch {
        feedback.fail(msg('This browser cannot carry the parts across a refit. Export this take before changing models.',
          '이 브라우저에서는 악기 변경 중 파트를 유지할 수 없습니다. 변경 전에 영상을 저장해 주세요.'));
      }
    },
    async resume() {
      const state = history.state;
      if (!state?.drumRefit && !state?.stringRefit) return;
      const { drumRefit, stringRefit, ...rest } = state;
      history.replaceState(rest, '');
      if ((drumRefit?.file && drumRefit.revision !== revision) ||
          (stringRefit?.edits?.length && stringRefit.revision !== revision)) {
        feedback.store.post('project', 'warning', {
          title: tr('The performance changed. Reopen the edited parts.',
            '공연이 변경되었습니다. 편집한 파트를 다시 열어 주세요.'),
        });
        return;
      }
      if (stringRefit?.revision === revision && stringRefit.edits?.length) {
        try {
          stage.strings.install(stringRefit.edits);
          refresh();
        } catch (error) {
          feedback.fail(error instanceof Error ? error.message : String(error));
        }
      }
      if (drumRefit?.revision === revision && (drumRefit.file === null || drumRefit.file instanceof File))
        await apply(drumRefit.file);
    },
  };
}
