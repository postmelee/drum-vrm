# <img src="public/icons/headphones.png" width="40" height="40" alt="" align="middle"> Drum VRM

[English](README.md) · **한국어**

Drum VRM은 무료 오픈 소스 3D 드럼 스튜디오입니다. 브라우저에서 드럼 MIDI 파일을 열면 캐릭터가 악보에 맞춰 연주합니다. 기본 드럼 소리를 사용하거나 WAV 파일에 연주를 맞추고, 카메라 시점을 선택해 영상으로 내보낼 수 있습니다. MIDI, WAV, 캐릭터 파일은 기기 안에서 처리합니다.

**[앱 사용하기](https://postmelee.github.io/drum-vrm/?lang=ko) · [Open in English](https://postmelee.github.io/drum-vrm/?lang=en) · [사용 안내](docs/README.ko.md) · [기술 설계](specs/README.ko.md)**

![Drum VRM 저장소 빌드에서 기본 스켈레톤으로 자세 검증 패턴을 연주하는 모습](docs/images/studio-v49.png)

*위 화면은 연주 계획기 v49를 적용한 [Drum VRM v0.3.0](#어떤-버전을-사용하고-있나요)입니다.*

## 로컬 v0.4.0 후보에서 연출하기

첫 화면의 **곡 불러오기 → MIDI 파일 열기**에서 내 곡을 선택합니다. **스튜디오 열기**를 누르면 30초 분량의 Studio Groove 데모가 준비됩니다. **파일 · 오디오**에서 WAV를 추가하면 합성 드럼 소리 대신 녹음한 음원에 맞춰 연주합니다.

MIDI를 불러와 재생하면 **자동 연출**이 음악에 맞춰 시점을 바꿉니다. 휴대폰에서는
**보기**에서 컷을 바꾸지 않고 시점을 둘러볼 수 있습니다. **편집** → **컷 편집**에서
이웃 컷으로 이동하거나 경계를 미세 조정하세요. 데스크톱에서는 **피아노 롤**을 엽니다.
편집 중에 화면을 드래그하고 **이 컷에 고정**을 눌러 구도를 유지하세요.
**자동 생성**을 누를 때마다 잠그지 않은 구간의 구도가 조금씩 바뀝니다.
고정 시점으로 동작을 확인한 뒤 **내보내기**에서 **자동 연출 적용**을 선택하세요.
[구도 편집과 저장](docs/projects.ko.md#카메라-트랙-편집)을 참고하세요.
[릴리스 노트 초안](docs/studio-0.4.ko.md)에서 연주 동작과 카메라 편집, 프로젝트 호환성을 확인하세요. 현재 공개 전 검토 단계입니다.

## 사용 방법

**짧은 데모** — **파일 · 오디오 → 데모**에서 **자세 검증 패턴 · 12초**를 선택하고 **불러오기**와 **재생**을 차례로 누릅니다. **캐릭터**에서 AvatarSample_B, Seed-san, Twist로 바꿔 가며 [같은 연주를 비교](docs/models.ko.md#같은-연주로-모델-비교하기)해 보세요.

공개 앱의 **캐릭터** 메뉴에서 Unity-chan · Sporty를 비롯한 **프리셋 9종**을 바로 선택할 수 있습니다. 선택한 모델만 내려받습니다. [VRoid Hub에서 받은 모델을 브라우저에 저장](docs/models.ko.md#vroid-hub-모델을-브라우저에-저장하기)할 수도 있습니다.

**캐릭터 → 추천**에서 원본을 내려받아 연결하세요. **내 모델**에서 저장한 캐릭터를 다시 선택하고 관리할 수 있습니다.

**전곡 데모** — **파일 · 오디오 → 데모**에서 **투명소녀1 · 3분 13초**를 고르고 **불러오기**를 누릅니다. [데모 악보](docs/calibration.ko.md#데모-악보-사용하기)는 1,720번의 타격으로 구성되며 마지막에 양쪽 크래시와 킥을 함께 칩니다. 데모는 합성 드럼 소리로 재생됩니다. 녹음한 음원을 쓰려면 직접 WAV를 불러오세요.

### 내 음악으로 연주하기

1. **MIDI 불러오기** — `.mid` 또는 `.midi` 파일을 선택합니다. **MIDI 설정**에서 드럼 트랙·채널·매핑을 확인하고 변경했다면 **설정 적용**을 누릅니다.
2. **연주 확인하기** — **재생**을 누르고 타임라인에서 원하는 위치로 이동합니다. **피아노 롤**을 펼치면 마디·박자·음표를 볼 수 있습니다. 구간을 반복하려면 **반복**을 켜고 재생 위치를 옮겨 **시작 설정**과 **끝 설정**을 차례로 누릅니다. 반복은 미리보기에만 적용됩니다.
3. **드러머 선택하기** — 기본 스켈레톤이나 포함된 샘플을 쓰거나 **캐릭터 → 내 모델 → VRM / FBX 불러오기…**로 모델을 선택합니다. 기본값인 **공통 스켈레톤**은 캐릭터를 바꿔도 준비한 연주와 키트를 유지합니다. **동작 적용 → 캐릭터별 맞춤**을 고르면 해당 체형에 맞춰 좌석·키트·동작을 다시 계산합니다.
4. **음원 맞추기** — **파일 · 오디오 → 연주 오디오**에서 **WAV 불러오기…**를 누릅니다. WAV는 합성 드럼 소리를 대체합니다. 시작 위치를 조절하고 곡 끝의 여운을 살리려면 **MIDI 뒤의 WAV 여운 포함**을 켠 뒤 **오디오 설정 적용**을 누릅니다. 곡의 처음과 끝에서 [싱크를 확인](docs/export.ko.md)하세요.
5. **저장하거나 내보내기** — [프로젝트 저장](docs/projects.ko.md)은 음표 정보와 편집 내용, 설정을 로컬 `.drumvrm.json` 파일에 기록합니다. 다시 열려면 원본 파일과 같은 엔진 빌드가 필요합니다. **내보내기 → 영상 추출**을 누르면 선택한 오디오와 함께 1280 × 720, 30fps 영상으로 출력합니다. 무음 영상이 필요하면 **오디오 없이 내보내기**를 선택합니다.

링크나 저장한 설정에서 언어를 지정하지 않으면 첫 화면은 한국어 브라우저에서 한국어로, 그 외에는 영어로 표시됩니다. 도구 모음의 **EN / 한국어**로 바꿔도 불러온 파일과 재생 위치는 유지됩니다. 브라우저 저장소를 사용할 수 있으면 선택한 언어를 기억합니다.

## 드럼 연주와 동작 검수

- **손과 발의 움직임** — 이어지는 타격을 미리 살펴 연주할 손을 배정하고 다음 타격 준비와 반동을 연결합니다. MIDI 타격 시각과 뼈 길이는 유지합니다. 킥과 하이햇은 각자의 페달로 연주합니다.
- **스틱 접촉** — 악기 구조와 타격 간격을 바탕으로 [스네어 림샷, 크로스스틱 그립, 하이햇 가장자리 타격](specs/architecture/performance-expression.ko.md#타법과-스틱-각도)이 가능한지 검사합니다. 심벌은 타격 위치와 세기에 따라 흔들리고, 흔들리는 도중 다시 쳐도 반응이 이어집니다.
- **MIDI 해석** — General MIDI, Logic Drum Kit Designer(GM 모드), Songsterr Downloader 매핑별로 연주 가능한 음표 수를 비교합니다. 동률이고 해석이 같으면 GM을 우선합니다. 동률인데 해석이 다르거나 카운트인·짧은 하이햇 열기와 닫기를 조정하려면 **MIDI 설정**을 확인하세요. [Songsterr Downloader 파일](specs/architecture/midi-interpretation.ko.md#songsterr-downloader-호환-매핑)은 드럼 트랙만 선택하고 채널 10을 사용합니다. 앱은 내보낸 파일을 읽습니다. 원본 DAW 식별과 링크 가져오기는 지원하지 않습니다.
- **음표 수정** — [분석](docs/calibration.ko.md#문제-구간-검수하기)에서 미배정 타격과 접촉점 오차, 스틱 경로를 확인합니다. 원본 MIDI를 바꾸지 않고 특정 타격을 제외하거나 연주할 손을 지정할 수 있습니다. 도구 모음의 종 버튼으로 세션 기록과 확인이 필요한 알림을 다시 봅니다.
- **무대와 키트** — **연주** 시점에서 자유롭게 회전하거나 **정면**, **위**, 양쪽 측면과 고정된 **연주자** 시점을 비교합니다. 타격 반응을 켜고 끄거나 배경을 흰색과 검정으로 바꿀 수 있습니다. [좌석·타점·손바닥 방향을 조절](docs/calibration.ko.md)하거나 맞춤을 되돌릴 수 있습니다. Studio, Vintage, Electronic과 Innerscene, Batoski, smoj 모델을 제공합니다. 드럼 몸체를 교체해도 공통 받침대·페달과 소리는 유지됩니다.

이 소스에서는 **캐릭터 → 고개와 시선 움직임**을 켜면 다음 타격을 미리 바라보고
강한 박에 고개로 반응합니다. **내보내기 → 공간 → 스튜디오**를 선택하면 러그가
깔리고 지원하는 표면에 몸의 그림자와 약한 윤곽광이 생깁니다. 조명에 반응하는
캐릭터를 불러오면 드럼 헤드에는 스틱 그림자가, 의자에는 연주자의 그림자가
드리워집니다. FBX에서는
**캐릭터 → 재질 → 무광 조명**으로 부드러운 음영을 주거나 **텍스처 그대로**로
조명과 관계없이 원색을 유지할 수 있습니다. **[모션 블러](docs/export.ko.md)**는 영상 추출 시
빠른 스틱의 윤곽을 남깁니다. 접촉을 확인할 때는 기본 공간에서 블러를 꺼 두세요.

## 어떤 버전을 사용하고 있나요?

| 빌드 | 제공 범위 |
| --- | --- |
| 로컬 v0.4.0 후보 | [연주 계획기 v62](docs/verification/snare-swings.md)는 스네어 타격과 손목, 팔꿈치 동작을 다듬었습니다. [기본 키트](docs/verification/ride-reach.md)의 라이드를 연주자 쪽으로 옮기고 스튜디오에 자동 연출과 컷 편집 기능을 추가했습니다. |
| [Pages 공개 앱](https://postmelee.github.io/drum-vrm/) | [`faf021d`](https://github.com/postmelee/drum-vrm/commit/faf021d3889030d8db35593a49e508e67494c9a0)에서 프리셋 9종을 바로 선택하고 VRoid Hub 모델 18종의 출처를 볼 수 있습니다. Unity-chan · Sporty는 두 목록에 모두 있습니다. [Pages 배포 기록](docs/verification/character-presets.md#guided-character-library-on-pages)을 참고하세요. |
| [v0.3.0 다운로드](https://github.com/postmelee/drum-vrm/releases/tag/v0.3.0) | 다운로드 파일과 SHA-256 검증값은 이전 빌드 [`6b8a70d`](https://github.com/postmelee/drum-vrm/commit/6b8a70d0cffd2082b18bcf32ac101ae6179fa4e7) 기준입니다. AvatarSample_B, Seed-san, Twist와 **공통 스켈레톤**, 구간 반복, WAV 여운 유지 기능이 포함됩니다. |
| [태그 v0.2.0](https://github.com/postmelee/drum-vrm/releases/tag/v0.2.0) | MIDI 재생·출력, 기본 스켈레톤, 자체 도형과 Innerscene 키트, 정적 GLB 교체를 제공한 [과거 릴리스](docs/verification/studio-0.2.md)입니다. |

**업데이트 전**에 원본 MIDI, 연결한 파일, [프로젝트](docs/projects.ko.md)를 저장할 때 쓴 앱 빌드를 보관하세요. 저장한 프로젝트를 열려면 같은 WASM 엔진이 필요합니다. 다른 엔진으로 옮기려면 원본 MIDI를 다시 불러오고 편집 내용을 다시 적용하세요.

## 지원 입력과 제한

| 입력 | 지원 범위 |
| --- | --- |
| MIDI | `.mid` / `.midi`, SMF 0/1·PPQ 시간축. 10 MiB, 선택 트랙 기준 300초, 512트랙, 200,000이벤트, 선택한 지원 타격 50,000개까지. |
| WAV | PCM 또는 float, 모노·스테레오, 최대 100 MiB·300초. 시작 위치 ±300초. [형식과 자르기](docs/export.ko.md). |
| 캐릭터 | 리소스를 포함한 VRM 0.0/1.0 또는 리깅된 바이너리 FBX 7.4/7.5, 최대 50 MiB. FBX는 폴더 불러오기, 수동 본 연결, 3D 미리보기, 로컬 PNG/JPEG 연결 제안과 자동·무광·Unlit 표현을 지원합니다. [본·이미지·형식 제한](docs/models.ko.md#지원-파일). |
| 드럼 외형 | 리소스를 포함한 정적 GLB 2.0 단일 `.glb`, 최대 25 MiB. 스킨 모델 제외. [파일 준비와 맞춤](docs/calibration.ko.md#받침대페달을-유지하며-드럼-몸체-교체하기). |

음표가 밀집된 악보는 MIDI 입력 상한에 이르기 전에 휴머노이드 동작의 [제어 시각 6,000개 한도](specs/architecture/engine-contract.ko.md#준비와-worker-경계)에 도달할 수 있습니다. 설정 재계획을 취소해도 기존 설정을 유지합니다.

SMF 2·SMPTE 시간축·손상된 파일은 이유와 함께 거절합니다. 매핑되지 않은 음표는 알림을 남기고 드럼 합성에서 제외합니다. 지원하지만 리그가 연주할 수 없는 타격은 원래 소리·시각·원본 음표 표시를 유지하지만 타격 효과는 표시하지 않습니다. 타점에 닿지 않는 경우에는 경고가 표시됩니다.

한 곡 전체를 준비할 때 수십 초가 걸릴 수 있습니다. 빠른 연타, 먼 타점, 옷이나 체형에 따라 동작이 갑자기 바뀌거나 몸이 겹칠 수 있습니다. 접촉점과 실제로 보이는 자세를 함께 확인하세요. 시험한 악보와 모델은 [검증 기록](docs/README.ko.md#검증)에서 확인할 수 있습니다.

다음에 사용할 캐릭터는 [브라우저 기본값](docs/models.ko.md#브라우저-기본값)으로 지정합니다. 로컬 개발 서버에서는 [이 컴퓨터의 프리셋](docs/models.ko.md#이-컴퓨터의-프리셋)도 불러올 수 있습니다. 저장한 프로젝트를 열면 해당 프로젝트의 모델을 사용합니다.

## 브라우저와 출력 환경

검증 대상은 WebGL·WASM·Web Audio·WebCodecs를 제공하는 macOS 데스크톱 Chromium입니다. 영상 출력에는 HTTPS 또는 localhost가 필요합니다. 짧은 인코딩·디코딩 시험으로 MP4(H.264/AAC)와 WebM(VP9/Opus 또는 VP8/Opus)을 확인합니다. 오디오 처리에 실패하면 오류를 알립니다. 실제 지원 범위는 브라우저와 운영체제에 따라 달라집니다.

영상에는 시작 준비 0.5초와 끝 여운 0.25초가 포함됩니다. 정확히 30초인 악보는 923프레임, 약 30.77초로 출력됩니다. 탐색과 출력 결과를 일관되게 유지하기 위해 머리카락과 의상의 물리 동작을 초기화합니다. 오디오와 인코딩 결과는 메모리에 보관합니다. Safari, Firefox, 모바일과 최대 길이의 성능은 별도 검증이 필요합니다.

## 로컬 개발

Node.js 24 이상, [rust-toolchain.toml](rust-toolchain.toml)의 Rust 1.94.1과 `wasm32-unknown-unknown`, wasm-pack 0.15.0을 사용합니다. 의존성은 `package-lock.json`과 `Cargo.lock`에 고정합니다.

```sh
npm ci
cargo install wasm-pack --version 0.15.0 --locked
npm run build:wasm
npm run dev
```

서버가 출력한 로컬 주소의 `/drum-vrm/`을 엽니다. 한국어로 열려면 `/drum-vrm/?lang=ko`를, 빈 스튜디오로 바로 들어가려면 `/drum-vrm/?studio=1`을 사용하세요. `src/wasm/`은 생성 파일이며, Rust를 수정하면 `npm run build:wasm`으로 다시 만듭니다.

```sh
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
npm run typecheck
npm test
npm run docs:check
npm run licenses
npm run build
npm run preview
```

`npm run licenses`는 설치된 npm 의존성, Cargo 잠금 그래프와 원본 라이선스에서 배포 고지를 생성합니다. 잠긴 Rust 의존성을 먼저 가져오거나 빌드하세요. 프로덕션 결과물은 `dist/`이고 Vite 기본 경로는 `/drum-vrm/`입니다.

## 동작 구조

Rust가 MIDI를 해석해 `PerformancePlan`을 만듭니다. WASM은 요청한 곡 시각의 자세를 계산하므로 재생·탐색·영상 출력에 같은 동작을 사용할 수 있습니다. Three.js에서 `RigAdapter`가 실측한 스켈레톤·VRM·FBX에 자세를 적용합니다. 선택한 WAV 또는 합성 드럼 소리는 연주와 같은 시간축을 따릅니다.

[전체 구조도](specs/architecture/overview.ko.md), [MIDI 해석](specs/architecture/midi-interpretation.ko.md), [체형과 키트 보정](specs/architecture/calibration.ko.md), [리그 호환성](specs/architecture/rig-compatibility.ko.md), [의존성 선택 근거](specs/architecture/dependencies.ko.md)를 참고하세요.

## 개발 방향

[장기적인 스튜디오 계획](specs/requirements.ko.md#스튜디오의-장기-방향과-개발-원칙)에는 한 무대에서 각자의 파트를 연주하는 베이스·기타, 이후의 DAW 연동이 포함됩니다. 주법 프로필과 표현량 조절, 일반 휴머노이드 GLB 매핑, 피부 간격 정밀 보정, 고해상도와 3D 동작 출력도 후속 과제입니다. 진행 상황은 [이슈](https://github.com/postmelee/drum-vrm/issues)에서 관리합니다.

## 연구와 라이선스

**Keiichi Nagata의 [Yamaha DTX402 Series — Drum Score / Instruction](https://data.yamaha.com/files/download/other_assets/7/1224887/DTX_DrumScore_Instruction_eng.pdf)**(© 2018 Yamaha Corporation), 그립 교육 자료와 애니메이션 연구를 참고해 독자적인 동작 규칙을 개발합니다. [연주 원칙과 출처](docs/performance-foundations.ko.md), [연구·재사용 대장](docs/research/references.md), [실제 드러머의 MIDI 연구](docs/research/drummer-midi.md)를 참고하세요. 출처 표기가 공식 보증을 뜻하지는 않습니다.

- 프로젝트 자체 코드는 [MIT](LICENSE)입니다. [배포 고지](public/licenses.txt)에는 의존성, 버전, 출처, 라이선스와 Mediabunny MPL-2.0의 해당 소스 링크가 있습니다.
- [드럼 에셋](public/models/README.ko.md)은 Innerscene CC0와 Batoski·smoj CC BY 3.0의 출처·저자·변형 정보를 유지합니다.
- [`투명소녀1.mid`](public/demos/transparent-girl-1-provenance.json)는 이 프로젝트와 함께 배포하도록 별도 허락을 받았습니다. 곡에 MIT가 적용되지는 않습니다.
- [포함된 VRM 샘플](docs/models.ko.md#포함된-캐릭터-프리셋)마다 이용 조건이 다릅니다. Seed-san, Low-Poly Godette, Unity-chan · Sporty 영상을 공개할 때는 크레딧을 직접 표기하세요.
- [Unity-chan · Sporty](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270) 제작 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL · [Unity-Chan 라이선스](https://unity3d.jp/unity-chan_contents/license.php?lang=ja).
- 외부 사운드 샘플·모션 데이터셋·ML 가중치는 포함하지 않습니다. 데이터와 가중치의 이용 조건은 논문 라이선스와 별도로 확인하세요.
