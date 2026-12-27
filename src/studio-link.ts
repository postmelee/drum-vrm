import { bindText, msg, translate } from './i18n';
import { scoreUrl, videoId } from './landing-links';
import { mountSongStart, songStartMarkup } from './song-start';

export const mcpEnabled = !!(import.meta.env.STUDIO_BETA || (import.meta.env.DEV && import.meta.env.SONGSTERR_MCP));

export const linkButton = `<button class="open-link" data-glyph="link" aria-haspopup="dialog"
  aria-label="${msg('Play from link', '링크로 연주')}" title="${msg('Play from link', '링크로 연주')}"><span>${msg('Play from link', '링크로 연주')}</span></button>`;

export const linkDialog = `<dialog id="studio-link" aria-labelledby="link-title">
  <form novalidate>
    <h2 id="link-title">${msg('Play from link', '링크로 연주')}</h2>
    ${mcpEnabled ? `<div class="score-method">
      <button type="button" id="via-bookmark" aria-pressed="true">${msg('Bookmark', '북마크')}</button>
      <button type="button" id="via-account" aria-pressed="false">${msg('My own tabs', '내가 만든 악보')}</button>
    </div>` : ''}
    ${songStartMarkup(true)}
    <div id="account-options" ${mcpEnabled ? '' : 'hidden'}>
      <label>${msg('Songsterr score URL', 'Songsterr 악보 링크')}
        <input id="link-score" inputmode="url" dir="ltr" ${mcpEnabled ? 'required' : ''} autocomplete="off" placeholder="https://www.songsterr.com/a/wsa/…" />
      </label>
      <p>${msg('Use a tab you created on Songsterr. We’ll find the recording and sync the drums.', 'Songsterr에서 직접 만든 악보를 넣으면 원곡을 찾아 싱크를 맞춥니다.')}</p>
      <details><summary>${msg('Choose a YouTube video (optional)', 'YouTube 영상 직접 선택 (선택 사항)')}</summary>
        <label>${msg('YouTube URL', 'YouTube 링크')}<input id="link-video" inputmode="url" dir="ltr" autocomplete="off" placeholder="https://youtu.be/…" /></label>
        <p>${msg('Other versions may need manual sync.', '다른 버전은 싱크를 직접 조절해야 할 수 있습니다.')}</p>
      </details>
      <section hidden><p>${msg('Replacing this song discards unsaved changes.', '곡을 교체하면 저장하지 않은 변경 사항이 사라집니다.')}</p>
        <button type="button" id="link-save">${msg('Save current project', '현재 프로젝트 저장')}</button>
      </section>
    </div>
    <footer><button type="button" id="link-cancel">${msg('Cancel', '취소')}</button><button type="submit" hidden></button></footer>
  </form>
</dialog>`;

export function mountStudioLink(
  root: HTMLElement,
  ready: () => boolean,
  loaded: () => boolean,
  play?: (link: string, video?: string) => void,
) {
  const dialog = root.querySelector<HTMLDialogElement>('#studio-link')!;
  const form = dialog.querySelector('form')!;
  const score = form.querySelector<HTMLInputElement>('#link-score')!;
  const video = form.querySelector<HTMLInputElement>('#link-video')!;
  const submit = form.querySelector<HTMLButtonElement>('footer button[type=submit]')!;
  const save = root.querySelector<HTMLButtonElement>('#project-save')!;
  const localSave = form.querySelector<HTMLButtonElement>('#link-save')!;
  const options = form.querySelector<HTMLDetailsElement>('#account-options details')!;
  const starter = mountSongStart(form.querySelector<HTMLElement>('#studio-bookmark-guide')!);
  dialog.onclose = () => starter.reset();
  let bookmark = true;

  function method(useBookmark: boolean) {
    bookmark = mcpEnabled ? useBookmark : true;
    starter.reset();
    if (mcpEnabled) {
      form.querySelector('#via-bookmark')!.setAttribute('aria-pressed', String(bookmark));
      form.querySelector('#via-account')!.setAttribute('aria-pressed', String(!bookmark));
    }
    form.querySelector<HTMLElement>('#studio-bookmark-guide')!.hidden = !bookmark;
    form.querySelector<HTMLElement>('#account-options')!.hidden = bookmark;
    submit.hidden = bookmark;
    score.required = !bookmark;
    score.setCustomValidity('');
    video.setCustomValidity('');
    bindText(submit, loaded() ? msg('Replace and play', '곡 교체 후 연주') : msg('Play', '연주하기'));
  }

  form.querySelector<HTMLButtonElement>('#link-midi')!.onclick = () => {
    dialog.close();
    root.querySelector<HTMLButtonElement>('#start-upload')!.click();
  };
  if (mcpEnabled) {
    form.querySelector<HTMLButtonElement>('#via-bookmark')!.onclick = () => method(true);
    form.querySelector<HTMLButtonElement>('#via-account')!.onclick = () => method(false);
  }

  function open(value?: string) {
    if (root.hidden || document.querySelector('dialog[open]') || !ready()) return;
    if (value && scoreUrl(value)) {
      score.value = value;
      video.value = '';
      options.open = false;
    }
    form.querySelector<HTMLElement>('#account-options section')!.hidden = !loaded();
    localSave.disabled = save.disabled;
    method(true);
    dialog.showModal();
    starter.focus(value);
  }

  for (const button of root.querySelectorAll<HTMLButtonElement>('.open-link')) button.onclick = () => open();
  document.addEventListener('paste', event => {
    if (
      event.defaultPrevented ||
      !(event.target instanceof HTMLElement) ||
      event.target.closest('input,textarea,select,[contenteditable]')
    ) {
      return;
    }
    const text = event.clipboardData?.getData('text/plain')?.trim() ?? '';
    const value = scoreUrl(text) ?? (videoId(text) ? text : undefined);
    if (value) open(value);
  });
  localSave.onclick = () => {
    dialog.close();
    save.click();
  };
  form.querySelector<HTMLButtonElement>('#link-cancel')!.onclick = () => dialog.close();
  form.onsubmit = event => {
    event.preventDefault();
    if (bookmark) {
      if (ready()) void starter.submit();
      return;
    }
    const link = scoreUrl(score.value);
    const id = options.open ? videoId(video.value) : undefined;
    score.setCustomValidity(link ? '' : translate(msg('Enter a Songsterr score URL.', 'Songsterr 악보 링크를 입력해 주세요.')));
    video.setCustomValidity(
      options.open && video.value.trim() && !id
        ? translate(msg('Enter a YouTube video URL.', 'YouTube 영상 링크를 입력해 주세요.'))
        : '',
    );
    if (!form.reportValidity() || !link || !ready()) return;
    dialog.close();
    score.value = '';
    video.value = '';
    options.open = false;
    play?.(link, id ? 'https://youtu.be/' + id : undefined);
  };
  return open;
}
