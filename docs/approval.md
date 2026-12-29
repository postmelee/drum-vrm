# MVP 구현과 배포 승인

현재 상태: **후속 작업은 이슈·PR로 진행하며 새 릴리스·배포는 배치별 사용자 승인 필요**. 아래 MVP 승인은 과거 기록이다. 기록 기준일: 2026-10-24 (Asia/Seoul).

초기 준비 범위는 개발 계획, 공개 GitHub 저장소 생성, 이슈와 마일스톤 구성, 장기 작업 문서 및 출처·라이선스 조사였다. 저장소 공개는 사용자가 2026-10-24에 선택했다.

2026-10-24 사용자가 계획과 MIT 라이선스를 승인하고 MVP 구현·검증·GitHub Pages 배포를 요청했다. 다음 범위를 진행한다.

- M1과 M2 구현: MIDI 업로드·사전 계산, 확장 가능한 기본 휴머노이드 리그, 재생·일시정지·탐색, 자체 합성 드럼 음향, 720p30 영상 다운로드.
- Rust/WASM + Three.js + 지원 브라우저의 WebCodecs 및 Mediabunny 구성.
- 테스트 통과 후 `postmelee/drum-vrm`의 GitHub Pages에 공개 MVP 배포.
- 자체 소스의 MIT 라이선스 채택. 제3자 구성요소는 각각의 원래 라이선스를 유지한다.

승인 근거: 이 채팅의 사용자 메시지 “좋아, 이 계획과 MIT 라이선스로 진행해줘. MVP를 구현하고 검증한 뒤 GitHub Pages에 배포해서 테스트 링크를 알려줘. 진행하면서 이슈와 문서도 갱신해줘.”

담당 이슈: #3 승인 완료, #4–#12 구현·검증·배포. 해당 승인 범위에서 반복 승인 없이 진행한다.

M3와 M4는 장기 로드맵이며 첫 MVP 완료 조건이 아니다.

## 2026-10-24 사용자 UI 후속 요청

사용자가 Logic Pro형 최소 UI, 라이트/다크, 지정 사이트 글꼴, 메뉴로 여는 네 설정 화면, 스켈레톤 표시, 드럼 정면 편집/모델 교체와 무료 모델 조사를 요청했다. 이슈 #25로 추적하며 기존 구현·검증·Pages 배포 및 문서 갱신 승인에 따라 반영한다. 전체 WAV/VRM/프로젝트 저장 백로그를 자동으로 승인한 것으로 해석하지 않는다.


## 2026-10-24 latest direction — batch release approval required

The owner explicitly requested issue/PR work only unless instructed otherwise, followed by one batch release after approval. This supersedes the ongoing deployment interpretation in the historical UI follow-up section above.

- Continue requested analysis, implementation, verification, issue updates, documentation, and review PRs.
- Do not create release tags, publish Releases, or deploy Pages without explicit approval of the reviewed batch. A PR merge is not that approval.
- Present the exact commit, included changes, test evidence, and remaining limitations before a release decision.
- The current public baseline remains v0.2.0, app commit `3e8be9333cedbc9845dbc3e4cebd73961af697b4`, until a new release is approved.
- Public user documentation must be maintained in English and Korean; existing Korean documents are preserved. Engineering-only material may be English.

See [release policy / 릴리스 정책](release-policy.md). This record documents the owner's instruction; it does not itself grant a future release approval.

## 2026-10-25 — merge and Pages-only deployment approval

The owner instructed: “남은 PR도 검토후 문제없다면 병합하고 현재까지 진행된 것을 Pages에 배포해줘. 릴리즈는 하지 말아줘.”

This authorizes review and merge of the remaining PRs #34/#39 and one Pages deployment of the verified integrated main commit. Record that exact commit, workflow run and public checks on the PRs and #36. It does **not** authorize a version bump, release tag or GitHub Release. The earlier v0.2.0 public-state statements above remain historical. Further feature work waits for the owner's next instruction; this is not ongoing deployment approval.


## 2026-10-26 — browser performance batch, merge and Pages only

The owner requested Pages access to the current changes while away from the local server, then explicitly approved merging PRs #40/#41 and deploying the tested integrated commit by replying “승인할게” to that concrete scope. Both PRs were merged and commit `045b78aa56f00709471359d8e861c420222bda93` was deployed. Its tree exactly matches tested candidate `5d5d7ae6363f4562209bc5c94f4e2860d8d3903d`.

This approval covers that batch only, with no version bump, release tag or GitHub Release. [Deployment evidence](verification/pages-browser-performance.md) records the successful workflow, public artifact comparison and browser smoke checks. It does not authorize future deployments or declare remaining motion-quality issues complete.


## 2026-10-26 — groove-hand correction Pages approval

After reviewing the PR #43 change summary, test evidence and explicit undeployed status, the owner requested: “Pages 배포해서 내가 변경을 확인할 수 있게 해줘.” This authorizes publication of that reviewed correction. PR #43 was merged as `22e182a8153e3f409ac4a93bb49c9021e96ed15c`; the integrated tree equals tested head `09639306a0c87e9436ca42a144f2d1275b3f766b`. [Deployment evidence](verification/pages-browser-performance.md#groove-hand-correction-follow-up) records the successful Pages run. No tag or GitHub Release was created. This does not authorize subsequent batches.

## 2026-10-26 — automatic fitting and measured-clearance batch

The owner explicitly requested continuing through the stage before randomized
strike-location variation, reorganizing/updating issues, merging PRs where needed,
and deploying the result: “이것까지 고려해서 위치 분산 추가 작업 전까지 진행하고 배포해줘.
이슈 재정립과 업데이트, pr 병합이 필요하다면 진행하며 계속해줘.”

This authorizes the tested automatic-fit/menu and measured body-clearance batch,
including shared reference-pose/target-pair constraints, temporal torso/elbow
coordination and responsive preparation. Record the exact reviewed commit and
Pages workflow in [batch evidence](verification/body-clearance-measurements.md).
It does not authorize randomized strike variation, version changes, release tags
or GitHub Releases. Remaining fast-transfer and skin/clothing limits stay open;
this is not continuing deployment approval for later features.

The approved batch was merged as `dc581d203f7416b34388bca309f496c07e8d241d` through PR #45
and published by [Pages run 40261433421](https://github.com/postmelee/drum-vrm/actions/runs/40261433421).
The tested head and merge tree match; [publication verification](verification/body-clearance-measurements.md#pages-publication)
records actual artifact and browser checks. No tag or GitHub Release was created.

## 2026-10-26 — English interface, demo and contact batch

The owner explicitly requested an English-default website, a simple language
switch and matching English/Korean README links, then merge and Pages publication:
“그 다음 병합 및 pages 배포해줘.” The same instruction defers unresolved tom/cymbal
approach contacts and Twist automatic fitting until after deployment.

This covers #47 (public demo), #48 (equipment/contact/count-in) and #50 (English
interface). Tested UI head `28b2c246fc24ca9236283a825bf73256569cbca9` and integrated
candidate `2f9ca06cfa9fa19b493608e3e8f6881ac41257dc` have identical trees. The
[batch record](verification/pages-english-interface.md) records checks, publication
and retained limits. This is one batch's Pages approval, not permission for a
version bump, release tag, GitHub Release or later deployment. #18/#20/#23 remain
open for the deferred motion-quality work.

The approved main candidate was published by [Pages run 40281668719](https://github.com/postmelee/drum-vrm/actions/runs/40281668719).
The publication record verifies the served files against that workflow's artifact.

## 2026-10-26 — Official character preset batch

The owner explicitly requested that the previously local test VRMs be made
selectable from a website dropdown and deployed on Pages. The reviewed scope is
[PR #52](https://github.com/postmelee/drum-vrm/pull/52): unchanged official
AvatarSample_B, Seed-san and Twist samples, their recorded distribution terms,
on-demand selection through the existing importer, and bilingual guidance.
Other private/user models are not authorized by this artifact review.

Tested head `e16fee1a700cc851a18786cf415722239b108ac6` and integrated main candidate
`d23a9400abc9461633f26a9b805659026626a633` have identical trees. Publication evidence
belongs to the [preset verification record](verification/character-presets.md).
This approval does not cover a release/tag or further motion changes; Twist fit
and approach-contact limitations remain explicit.

## 2026-10-27 — Detailed hardware Pages batch

The owner requested realistic tom holders and crash stands, multi-view layout
inspection, and publication: “완료 후 내가 pages에서 확인 가능하게 배포해줘.”
This covers the detailed hardware increment and its pending prerequisites,
PR #55 (VRM 0.0 imports) and PR #57 (natural posture/contact), reviewed together
on the hardware branch. The [verification record](verification/detailed-hardware.md)
records tests and the explicitly incomplete full-song motion boundary. Its linked
PR publication record identifies the exact integrated commit, CI and served
artifact after manual deployment. No release/tag or randomized strike variation
is included, and this does not authorize later unrelated deployment.


## 2026-10-29 — Common fitting checkpoint Pages approval

After the report for PR #64 at `b837104f21385376adb76c3346353067b75d0eef`
explicitly retained tool-path/posture failures and withheld publication, the
owner instructed: “우선 병합하고 Pages에 배포해줘.” This supersedes the earlier
requirement to finish all motion acceptance before publishing this batch.

The approved scope includes the PR's existing #58 prerequisite and integration
with the current main branch, preserving its notification UI and MIDI support.
Routine conflict resolution must preserve both sides' behavior and be verified
before merging. This is approval for a known-incomplete public testing build,
not a claim of natural-motion acceptance or authorization for a release/tag.
[#18](https://github.com/postmelee/drum-vrm/issues/18) and
[#23](https://github.com/postmelee/drum-vrm/issues/23) remain open.

The [PR #64 publication record](https://github.com/postmelee/drum-vrm/pull/64)
records the exact integrated commit, workflow, served artifact and browser checks
after deployment. The [measurement report](verification/common-motion-fit.md)
retains the original source identities and limitations; later UI integration
does not rewrite those measured results. This approval does not cover later
unrelated changes or continuing deployment.

## v0.3.0 studio release

On 2026-12-16 KST the owner reviewed the Pages UI comparison and approved
[PR #65](https://github.com/postmelee/drum-vrm/pull/65) at
`2d496523f010f24aec3ae1eb90e601b4f92cd273` for merge after checks, one
Pages deployment, the v0.3.0 tag and a GitHub Release. The owner separately
approved the documentation follow-up after validation. Private model,
mix and video files stay local.

The [candidate CI](https://github.com/postmelee/drum-vrm/actions/runs/49683096020)
passed. The [merge commit](https://github.com/postmelee/drum-vrm/commit/6b8a70d0cffd2082b18bcf32ac101ae6179fa4e7)
and candidate have the same Git tree, `03fef32eaaa85337f52853d697d81fe4d302ff8d`.
The [main CI](https://github.com/postmelee/drum-vrm/actions/runs/49685043659)
and [Pages run](https://github.com/postmelee/drum-vrm/actions/runs/49685109513)
target that merge commit.

The [release record](https://github.com/postmelee/drum-vrm/releases/tag/v0.3.0)
links the [public app](https://postmelee.github.io/drum-vrm/) to its
deployed archive, checksum, browser checks and remaining limits.
Keep the [local evidence](verification/studio-0.3-candidate.md) separate.
Issues [#18](https://github.com/postmelee/drum-vrm/issues/18) and
[#23](https://github.com/postmelee/drum-vrm/issues/23) retain the motion
and preparation follow-up.

## Character library Pages approval

On 2026-12-16 KST the owner approved the Korean and English character
panel and [PR #67](https://github.com/postmelee/drum-vrm/pull/67) at
`51117d5cd54808c0e5186144f7714394f0ba7f55` for merge after checks, one
Pages deployment of the same tree and a documentation-only follow-up
after public verification. The approval covers nine selectable presets.
Of the 18 Hub listings, Unity-chan · Sporty is also bundled. The other 17
remain source links with optional browser storage. The approval excludes
a release tag and GitHub Release.

[Candidate CI](https://github.com/postmelee/drum-vrm/actions/runs/49702028343)
passed. The [main merge](https://github.com/postmelee/drum-vrm/commit/319b3fc210c82d2a36bc6502e5e678eeadb58412)
has the same tree as the reviewed head,
`88b720439e1e9bbeff702f623c141b21f2205b7d`.
[Main CI](https://github.com/postmelee/drum-vrm/actions/runs/49703390192)
and [Pages](https://github.com/postmelee/drum-vrm/actions/runs/49703456216)
passed on that merge commit. The [deployment record](verification/character-presets.md#character-library-on-pages)
documents the public files and browser checks. No tag or GitHub Release changed.

## Guided character library approval

On 2026-12-16 KST the owner approved the reviewed UI at
`db3ec6747ad50fd3a591cfb590452a317f27a884` for [PR #69](https://github.com/postmelee/drum-vrm/pull/69),
merge after checks, one Pages deployment, public verification and a
documentation-only follow-up through merge. The [main merge](https://github.com/postmelee/drum-vrm/commit/faf021d3889030d8db35593a49e508e67494c9a0)
and approved candidate share tree `e79c0f491a6e5046eaa39c7ea2327ae16329f4ea`.
The [deployment record](verification/character-presets.md#guided-character-library-on-pages)
covers checks and limitations. No Hub API activation, release tag or GitHub Release was included.

## v0.4.0 deployment and landing assets

On 2026-12-18 KST the owner approved deployment of
`7cd91251987012c3d594b35d7c56c8a1c01bcd42` in [PR #72](https://github.com/postmelee/drum-vrm/pull/72).
The [main merge](https://github.com/postmelee/drum-vrm/commit/e8eeb4b474c41cf31a9a2ca63ed113fe7f7d0c76)
has the identical tree `2cf27a7babdf56d6d0e9a7eacf2b514b3406ba58`.
[PR checks](https://github.com/postmelee/drum-vrm/actions/runs/50125873534),
[main CI](https://github.com/postmelee/drum-vrm/actions/runs/50128602979) and
[Pages](https://github.com/postmelee/drum-vrm/actions/runs/50128645089) passed.
The owner also approved the corresponding tag and release. Publication
paused at draft stage when the owner identified two missing landing assets.

All 78 files at the [public site](https://postmelee.github.io/drum-vrm/)
matched Pages artifact `17150928156` by SHA-256, one after retry.
The draft archive SHA-256 was
`0cd626fbae914136de6e98be841347a5f934ea28f21e3ed2fc9abf4e4b0c0c01`.
The deployed WASM digest was
`0027c04b43fd6b5bfd54af9459bc2b20823cb89bd54c8e74034106029d189635`.
On macOS Chromium, the Korean 390 px layout opened Transparent Girl 1.
The English desktop studio saved nine shots after locking, regenerating,
undoing and redoing. A fresh session restored the track, one lock and
20.35 s position. The Posture study export decoded to 383 VP9 frames
at 720p30 and stereo Opus audio at 48 kHz.

The design preview had used a local preferred character and a local MP4.
On the same date, the owner confirmed original creator and recording
permissions and authorized public redistribution of the exact
[Jungle Pocket VRM](../public/characters/jungle-pocket-provenance.json)
and [30-second Almond Eye excerpt with sound](../public/demos/transparent-girl-1-excerpt-provenance.json).
The approval excludes other models, source recordings and link integrations.
The revised tree requires a separate publication decision.

## v0.4.0 publication

On 2026-12-18 KST the owner explicitly approved revised candidate
`51217444284fb3bfea6acf390a735b1e901ea604` for [PR #73](https://github.com/postmelee/drum-vrm/pull/73),
merge after verification, Pages redeployment, replacement of the unpublished
draft assets, tagging and publication. The [main merge](https://github.com/postmelee/drum-vrm/commit/64719f2c9260161c42923be0eec5311193fbf724)
and tag `v0.4.0` resolve to `64719f2c9260161c42923be0eec5311193fbf724`.
The candidate and main share tree `ae118ecf0a286f42b2495feb389a9f3064923ea0`.
[PR CI](https://github.com/postmelee/drum-vrm/actions/runs/50133529770),
[main CI](https://github.com/postmelee/drum-vrm/actions/runs/50136489432) and
[Pages](https://github.com/postmelee/drum-vrm/actions/runs/50136526107) passed.
This approval excludes subsequent releases and external link integration.

All 83 [site](https://postmelee.github.io/drum-vrm/) files matched Pages
artifact `17155357324` by SHA-256. Its ZIP digest was
`d4b2a17f79b7b4ba9abd86445c5ac97203742f2bfc069bd80a6a32f7123e6aa7`.
The engine digest matches the initial deployment above.
The [release](https://github.com/postmelee/drum-vrm/releases/tag/v0.4.0)
replaced both draft files. The anonymous download of
`drum-vrm-v0.4.0-pages.tar.gz` (100,221,658 bytes) matched
`SHA256SUMS.txt` at `c8e853f40bdc8a642c42791039688c320b56e947b71f6711540ba2d2a21d20d1`.
Decompression reproduced the exact Pages tar.

Chrome on macOS displayed Jungle Pocket on Korean desktop and English
phone-width layouts. The 30-second excerpt played muted in view, sought,
paused off screen and respected reduced motion. On the Korean phone layout
Transparent Girl 1 loaded and played. In English, saved camera data showed
that regeneration preserved the lock and undo/redo restored each state.
A fresh session restored nine shots, one lock and the 20.35 s position.
The 720p30 Posture study export decoded to 383 VP9 frames with audible
48 kHz Opus audio. Physical phones and Safari remain unverified.

## v0.5.0 and v0.5.1 publication records

These entries consolidate the owner approvals and public verification
already recorded in the release notes. Each approval covered its own
integration, tag, GitHub Release and manual Pages deployment.

| Version and approved PR | Published commit | Pages run and artifact | Release archive SHA-256 |
| --- | --- | --- | --- |
| [v0.5.0](https://github.com/postmelee/drum-vrm/releases/tag/v0.5.0) · [#74](https://github.com/postmelee/drum-vrm/pull/74) | `151421fdafd29f2139f7a4ac4d498b6b3cb8842b` | [51892032148](https://github.com/postmelee/drum-vrm/actions/runs/51892032148) · `17890646740` | `d5ab079267d77fb8f681b09b57b6254f2128ef13e7d6222fcd9d48a38b0e4447` |
| [v0.5.1](https://github.com/postmelee/drum-vrm/releases/tag/v0.5.1) · [#76](https://github.com/postmelee/drum-vrm/pull/76) | `50cccd45b3f71fbb1abbd65128295ea336d4171e` | [52436514078](https://github.com/postmelee/drum-vrm/actions/runs/52436514078) · `18110515842` | `2b7f16c7830028668eb66ebed98cadead715d3bfbdd0e3cccb59238f5e8d5bfc` |

The [site](https://postmelee.github.io/drum-vrm/) checks covered 33 live
files out of 112 in v0.5.0 and 72 out of 114 in v0.5.1. The latter replaced
the older MIDI walkthrough with the silent bookmark guide. Each release
links the checks and includes the matching Pages archive and checksum file.

## v0.6.0 publication

On 2026-12-29 the owner approved the v0.6.0 tag, [GitHub Release](https://github.com/postmelee/drum-vrm/releases/tag/v0.6.0) and [Pages deployment](https://github.com/postmelee/drum-vrm/actions/runs/52465872020) for [PR #78](https://github.com/postmelee/drum-vrm/pull/78) at `497deb73713a1018fa0b4a5f6aee677288149ef2`. The [main checks](https://github.com/postmelee/drum-vrm/actions/runs/52464230401) passed before dispatch.

- [Public studio](https://postmelee.github.io/drum-vrm/) · Pages artifact `18121453511`. The site check covered 99 file hashes and 15 additional HTTP header checks.
- [Published archive](https://github.com/postmelee/drum-vrm/releases/download/v0.6.0/drum-vrm-v0.6.0-pages.tar.gz) · SHA-256 `9ed1d06577b3425ff0523f0f1139773d13661c726313e0b3ed30dccb194d0e5a` · [Checksums](https://github.com/postmelee/drum-vrm/releases/download/v0.6.0/SHA256SUMS.txt).
- [Issue #77](https://github.com/postmelee/drum-vrm/issues/77) records the approval, production project restore and decoded output. [Integration checks](verification/studio-0.6-candidate.md) cover a separate build. Exact restore requires the matching engine. Physical phones, independent live platform timing and full visual acceptance remained open for this release.
