# <img src="public/icons/headphones.png" width="40" height="40" alt="" align="middle"> Drum VRM

[English](README.md) · **한국어**

드럼 MIDI를 열면 브라우저에서 캐릭터가 악보에 맞춰 연주합니다. 녹음한 음원에 연주를 맞추고 카메라 구도를 편집해 영상으로 저장하세요. Drum VRM은 무료 오픈 소스 3D 드럼 스튜디오입니다.

**[데모 직접 체험하기](https://postmelee.github.io/drum-vrm/?demo=1&lang=ko) · [내 MIDI 열기](https://postmelee.github.io/drum-vrm/?lang=ko#import) · [사용 안내](docs/README.ko.md)**

Guitar Pro 악보와 녹음이 있다면 [내 컴퓨터에서 밴드 공연을 만들 수 있습니다](#내-컴퓨터에서-밴드-스튜디오-사용하기). [스튜디오의 구조와 목표](#동작-구조)도 살펴보세요.

https://github.com/user-attachments/assets/3f3fd9a9-35c7-4031-88a0-d5da38ce787e

*아몬드 아이의 〈투명소녀1〉 연주 예시 · [30초 영상 직접 열기](https://postmelee.github.io/drum-vrm/demos/transparent-girl-1-excerpt.mp4) · [영상과 음원 이용 조건](public/demos/transparent-girl-1-excerpt-provenance.json)*

## 사용 방법

[데모 목록](https://postmelee.github.io/drum-vrm/?demo=1&lang=ko)에서 **Studio Groove**를 고르세요. 자동으로 시작하지 않으면 **재생**을 누르세요. 무대를 드래그해 둘러보거나 **연주자** 시점으로 바꾸면 드러머가 보는 드럼 배치를 확인할 수 있습니다. 별도 파일은 필요 없습니다.

<details>
<summary>스튜디오 화면 보기 · 카메라 트랙과 피아노 롤</summary>

[![Studio Groove 연주 장면과 카메라 트랙, 피아노 롤이 표시된 Drum VRM 스튜디오](docs/images/studio.ko.png)](https://postmelee.github.io/drum-vrm/?demo=1&lang=ko)

*Studio Groove 데모 · [AvatarSample_B](public/characters/avatar-sample-b-provenance.json) (VRoid Project, © pixiv Inc.)*

</details>

1. **악보 불러오기** — 첫 화면의 **곡 불러오기**에 드럼 MIDI를 끌어 놓거나 스튜디오에서 **파일 · 오디오 → MIDI 불러오기**를 누르세요. 긴 곡은 동작 계산 중에도 재생될 수 있습니다. 계산이 끝나면 일시정지하고 **MIDI 설정**에서 트랙과 채널, 음표별 악기를 확인하고 변경한 내용은 **설정 적용**으로 반영하세요.
2. **연주 듣기** — 기본 드럼 소리로 듣거나 **파일 · 오디오 → 연주 오디오 → WAV 불러오기**를 선택하세요. WAV를 불러오면 기본 드럼 소리 대신 녹음한 음원이 재생됩니다. 첫 타격과 중간 필인, 엔딩을 들어 보세요.
3. **구도 잡기** — 데스크톱에서는 **피아노 롤 → 카메라**, 휴대폰에서는 **편집 → 컷 편집**을 여세요. 컷을 고르고 화면을 드래그해 구도를 잡은 뒤 **이 컷에 고정**을 누르면 다시 생성해도 유지됩니다.
4. **저장하기** — 일시정지한 뒤 **파일 · 오디오 → 프로젝트 저장**으로 편집을 이어갈 수 있는 `.drumvrm.json` 파일을 만듭니다. **내보내기 → 영상 추출**로 1280 × 720, 초당 30프레임 영상을 저장합니다.

**프로젝트를 다시 열려면** 원본 MIDI와 사용한 음원·모델 파일, 저장할 때와 같은 WASM 엔진이 필요합니다. 일치하는 [릴리스](https://github.com/postmelee/drum-vrm/releases)를 사용하거나 원본 MIDI로 새 연주를 준비하세요. [프로젝트 호환성](docs/projects.ko.md#프로젝트-다시-열기)

## 스튜디오 활용하기

| 하고 싶은 일 | 사용 안내 |
| --- | --- |
| YouTube 또는 Songsterr 링크로 시작하기 | [링크·북마크와 미리듣기 음원](docs/projects.ko.md#링크나-북마크로-시작하기) |
| 같은 연주에서 캐릭터 바꾸기 | [캐릭터 모델](docs/models.ko.md)과 [좌석·드럼 배치·타점](docs/calibration.ko.md) |
| 어려운 구간을 확인하거나 연주할 손 바꾸기 | [피아노 롤과 분석](docs/calibration.ko.md#문제-구간-검수하기) |
| 녹음에 맞춰 싱크나 개별 타격 보정하기 | [WAV 싱크와 연주 보정](docs/export.ko.md#wav-싱크-맞추기) |
| 컷 편집·잠금과 크래시 초점 조절하기 | [카메라 트랙](docs/projects.ko.md#카메라-트랙-편집) |
| 영상에 쓸 시점·조명·소리 선택하기 | [영상 내보내기](docs/export.ko.md#영상-내보내기) |

YouTube와 탭 음원은 미리듣기용입니다. 녹음한 음원을 영상에 넣으려면 연주 오디오로 WAV를 불러오세요. [전체 사용 안내](docs/README.ko.md)

## 동작 구조

우리의 목표는 음악가가 악기별로 연주를 다듬고 공연 전체를 직접 연출할 수 있게 하는 것입니다. 예를 들어 드럼 보정은 그대로 두고 베이스 운지만 바꾼 뒤 같은 후렴을 다른 각도에서 촬영할 수 있어야 합니다.

| 시작할 곳 | 지금 할 수 있는 일 |
| --- | --- |
| **Drum Studio** · [웹 앱](https://postmelee.github.io/drum-vrm/?lang=ko) | MIDI를 재생하고 WAV에 맞춰 연주를 보정한 뒤 단독 프로젝트나 영상으로 저장합니다. |
| **[String Studio](specs/architecture/band-strings.ko.md)** · 로컬 빌드 | 녹음을 들으며 기타·베이스 운지와 피킹을 편집하고 트랙별로 저장합니다. |
| **[Band Studio](specs/architecture/band-stage.ko.md)** · 로컬 빌드 | Guitar Pro 악보에 맞춰 VRM 연주자와 보컬을 배치하고 관객을 추가할 수 있습니다. 컷을 편집하고 준비한 음원과 함께 공연 영상으로 내보냅니다. |

아래 그림은 로컬 제작 과정을 보여 줍니다. 점선은 앞으로 검토하거나 구현할 기능입니다. 악보와 음원만으로 합주를 시작할 수 있고, 원하는 파트만 별도로 편집할 수 있습니다.

```mermaid
flowchart TB
  P["공통 공연 프로젝트 · 계획"] -.-> T["악보·음원·공통 시간축"]
  P -.-> C["배역·VRM·악기 설정"]
  P -.-> V["Vocal Studio · 구상"]
  P -.-> D
  P -.-> S
  D["Drum Studio"] -->|드럼 파트| R["공통 연주 런타임"]
  S["String Studio"] -->|기타·베이스 파트| R
  V -.-> R
  T --> R
  C --> R
  R --> B["Band Studio"]
  B --> L["공연장·조명·관객"]
  B --> A["자동 연출·카메라 편집"]
  B --> X["미리보기와 영상 출력"]
  classDef core fill:#dbeafe,stroke:#2563eb,color:#10244b
  classDef upcoming fill:#ffedd5,stroke:#c65d16,color:#5f280b,stroke-dasharray:4 3
  class P,V upcoming
  class R,B core
```

Rust가 드럼 동작과 타브 악보의 운지를 계획하고 WebAssembly를 통해 두 기능을 브라우저에 제공합니다. Three.js는 지정한 시각에 맞춰 연주자를 무대에 그립니다. [아키텍처 개요](specs/architecture/overview.ko.md#여러-파트가-공유하는-무대)에서 음원 재생 위치가 영상 한 프레임이 되는 과정을 살펴볼 수 있습니다.

**다음 목표**는 파트와 배역, 악기, 무대, 컷과 재생 위치까지 공연 전체를 다시 열고 같은 설정으로 영상을 출력하는 것입니다. 현재는 파트와 컷 파일을 따로 보관하세요. 탭에서 바꾼 내용이 명령줄 렌더러가 읽는 HTML에 자동으로 저장되지는 않습니다. [개발 방향](specs/requirements.ko.md#로컬-합주와-향후-방향)

[기술 설계](specs/README.ko.md) · [개발과 검증](docs/handoff.md) · [열린 이슈](https://github.com/postmelee/drum-vrm/issues)

## 지원 파일과 사용 환경

불러온 MIDI, WAV, 모델 파일은 브라우저에서 처리하며 서버로 전송하지 않습니다.

| 파일 | 지원 형식과 제한 |
| --- | --- |
| MIDI | `.mid`, `.midi` (SMF 0 또는 1, PPQ 기준). 최대 10 MiB, 트랙 512개, 이벤트 20만 개. 선택한 트랙 기준 최대 7분, 지원하는 드럼 음표 5만 개 |
| [WAV](docs/export.ko.md) | 모노 또는 스테레오 오디오(PCM 또는 부동소수점). 최대 100 MiB, 7분. 시작 위치는 앞뒤로 최대 300초 조절 가능 |
| [캐릭터](docs/models.ko.md#지원-파일) | 리소스를 포함한 VRM 0.0 또는 1.0, 최대 1 GiB ZIP 안의 VRM도 지원. VRM은 입력 256 MiB, 최적화 후 50 MiB 이하. 뼈대가 있는 바이너리 FBX 7.4 또는 7.5는 최대 50 MiB |
| [드럼 외형](docs/calibration.ko.md#받침대페달을-유지하며-드럼-몸체-교체하기) | 리소스를 포함한 정적 GLB 2.0 모델. 최대 25 MiB |

한 곡을 준비하는 데 수십 초가 걸릴 수 있습니다. 음표가 많은 곡은 파일 크기와 관계없이 [동작 계산 한도](specs/architecture/engine-contract.ko.md#준비와-worker-경계)에 도달할 수 있습니다. 빠른 연타나 캐릭터의 체형, 의상에 따라 동작이 어색하거나 몸과 악기가 겹쳐 보일 수 있습니다.

브라우저에서 WebGL, WebAssembly, Web Audio를 지원해야 합니다. 영상 내보내기에는 WebCodecs와 HTTPS 또는 localhost 환경이 필요합니다. 브라우저와 운영체제에 따라 MP4(H.264/AAC) 또는 WebM(영상은 VP9 또는 VP8, 오디오는 Opus)으로 저장합니다. 영상에는 연주 전 0.5초와 연주 후 0.25초가 추가됩니다.

이 문서는 저장소의 소스 코드를 기준으로 작성했습니다. 웹 앱과 다운로드한 버전에서 사용할 수 있는 기능은 다를 수 있습니다.

## 로컬 개발

Node.js 24 이상, [rust-toolchain.toml](rust-toolchain.toml)의 Rust 1.94.1과 `wasm32-unknown-unknown`, wasm-pack 0.15.0을 사용합니다. 의존성은 `package-lock.json`과 `Cargo.lock`에 고정합니다.

```sh
npm ci
cargo install wasm-pack --version 0.15.0 --locked
npm run build:wasm
npm run dev
```

터미널에 표시된 로컬 주소에서 `/drum-vrm/`을 엽니다. 첫 화면과 스튜디오에서 영어·한국어·일본어를 선택할 수 있습니다. 한국어는 `?lang=ko`, 일본어는 `?lang=ja`를 붙이세요. 빈 스튜디오로 바로 들어가려면 `/drum-vrm/?studio=1`을 사용하세요. `src/wasm/`은 생성 파일이며, Rust를 수정하면 `npm run build:wasm`으로 다시 만듭니다.

`npm run build` 후 `npm run preview`를 실행하고 Vite가 표시한 주소에서 `/drum-vrm/`을 여세요. 선택 기능인 공유 싱크를 확인하려면 `npm run sync:server`를 실행하고 개발 환경의 `VITE_SYNC_ORIGIN`에 해당 서버의 주소를 지정하세요.

<details>
<summary>검사 명령, 라이선스 고지와 배포용 빌드</summary>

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

`npm run licenses`는 설치한 npm 패키지와 `Cargo.lock`에 기록된 Rust 패키지, 원본 라이선스를 바탕으로 라이선스 고지문을 생성합니다. 먼저 `cargo fetch --locked`를 실행하거나 Rust 코드를 빌드하세요. 빌드 결과물은 `dist/`이고 Vite 기본 경로는 `/drum-vrm/`입니다.

</details>

## 내 컴퓨터에서 밴드 스튜디오 사용하기

위 방법으로 패키지를 설치하고 WASM을 빌드합니다. 로컬 합주 작업에는 FFmpeg,
ffprobe와 데스크톱 Chrome도 필요합니다. 드럼과 피크로 연주할 기타·베이스
합계 1~3파트가 있는 Guitar Pro 악보, 같은 편곡의 MP3 또는 WAV를 준비하세요.
`--midi score.mid`를 생략하면 악보 자체의 재생 이벤트를 사용합니다.
보컬 파트가 있으면 첫 기타 연주자가 붐 마이크 앞에서 노래합니다. 별도 보컬을
두려면 준비 명령에 `--vocalist solo`를 추가하세요. 다른 연주자가 노래하려면
`--vocalist 2`처럼 기타·베이스 파트 번호를 지정하세요.

```sh
npm run band:prepare -- --tab score.gp --audio mix.mp3 --midi score.mid --name take
npm run band:studio -- take
npm run band:audit -- take
npm run band:render -- take --label Live
npm run band:render -- take --view boards --label Fretboards
```

Chrome에서 `.local/band.noindex/take/Band Studio.html`을 여세요. **지판 모아보기**로 각 파트를 비교하고 컷을 편집한 뒤 **영상 저장**을 선택하면 720p 30fps로 저장합니다. 로컬 렌더러의 기본값은 1080p 60fps입니다. 테이크와 HTML에는 녹음과 모델이 포함되므로 비공개로 보관하세요.

<details>
<summary>배역 지정, 파트 편집과 저장한 컷으로 영상 만들기</summary>

로컬 VRM을 쓰려면 `band:prepare`에 `--drummer drums.vrm --player-vrm 1=lead.vrm
--player-vrm 2=rhythm.vrm --player-vrm 3=bass.vrm`을 추가하세요.
기타·베이스 번호는 악보 순서대로 지정하고 없는 파트는 생략합니다.
한 모델이 여러 악기를 맡아도 됩니다. 배역을 바꿀 때 테이크 이름도 바꾸면
연주자별 운지와 피크 그립, 스트랩 보정을 비교할 수 있습니다.

[보정한 드럼 연주](specs/architecture/drum-part.ko.md)를 쓰려면 Drum Studio에서
같은 MIDI를 열고 **파일 · 오디오 → 드럼 파트 내보내기**를 선택하세요.
Band Studio의 **드럼 파트 → 파트 또는 프로젝트 열기…**에서 내보낸 파일이나
기존 `.drumvrm.json` 프로젝트를 열 수 있습니다. **기본 연주 복원**을 누르면
악보와 함께 준비한 드럼으로 돌아갑니다. 합주 음원과 컷은 모두 유지됩니다.

보정한 드럼을 HTML에 포함하려면 검사나 렌더링 전에
`npm run band:studio -- take --drum-part "take.drumpart.json"`을 실행하세요.
탭에서 고른 파일은 저장된 HTML을 변경하지 않습니다.

기타와 베이스의 손동작은 [String Studio](specs/architecture/band-strings.ko.md)에서
한 파트씩 다듬을 수 있습니다. `npm run string:studio -- take --player 1`을 실행하고
Chrome에서 `.local/band.noindex/take/String Studio.html`을 여세요. **피크 그립**으로
엄지와 검지를 보고 **G** 키로 팜 뮤트나 파워코드를 찾으세요. 타브에서 왼손 운지와
피킹 방향을 바꾼 뒤 파트마다 **파트 저장**을 누르세요. 소리는 원본 합주 음원입니다.

같은 테이크의 Band Studio에서 **기타·베이스 → 파트 열기…**를 누르면
여러 `.stringpart.json`을 한 번에 적용할 수 있습니다. 드럼까지 보정한 합주 영상을
만들려면 다음과 같이 각 파일을 포함하세요. `--with-strings`는 두 스튜디오를
함께 만듭니다. **기타·베이스**에서 파트 옆 **String Studio ↗**를 누르면
같은 시각과 무대 배치로 피크를 볼 수 있습니다.

```sh
npm run band:studio -- take --with-strings --drum-part take.drumpart.json --string-part lead.stringpart.json --string-part bass.stringpart.json
npm run band:render -- take --view grip --player 1 --label Pick
```

**악기·배치**에서 기타와 베이스, 드럼 세트를 바꾸세요. 호환되는 파트에는
TL62B, Jazzmaster, 4001, Ludwig Classic Maple을 기본으로 사용합니다.
`npm run --silent band:studio -- --list-instruments`로 ID와 기본값을 확인하세요.
기타 두 대와 베이스 순서라면 스튜디오 생성 명령에
`--instruments jazzmaster,tl62b,4001 --kit tama`를 추가해 시작 조합을 바꿀 수 있습니다.
검사와 렌더 명령도 옵션을 따로 지정한 항목만 바꾸고 나머지는 이 조합을 유지합니다.

**무대 배치**는 객석에서 본 왼쪽부터 표시합니다. 기타 1이 보컬을 맡고 기타 2와
베이스가 함께 연주할 때 기본 위치는 왼쪽 베이스, 오른쪽 기타 2입니다.
반대 순서를 고른 뒤 **적용**을 누르면 두 연주자가 자리를 바꿉니다.
이 트랙 순서에서 바뀐 배치로 영상을 만들려면
`npm run band:render -- take --stage-order 2,1,3 --label Reverse`를 실행하세요.
브라우저에서 바꾼 값은 URL에 남습니다. 각 숫자는 보컬을 맡은 기타를 포함해
타브의 현악기 파트에 1부터 매긴 번호입니다.

곡 없이 3D 뷰어를 사용하려면 `npm run band:instruments`를 실행한 뒤 Chrome에서
`.local/band.noindex/Instruments.html`을 여세요. 악기를 돌려 보고 지판 마감을
비교하거나 헤드머신을 확대하고 정적 GLB를 저장할 수 있습니다.
[여섯 가지 드럼 세트](specs/architecture/band-stage.ko.md#악기)를 바꿔 가며
같은 시점에서 스네어와 스내피, 심벌, 페달을 비교할 수 있습니다.

타브 아래 화살표로 현재와 다음 음의 피킹 방향을 확인하세요.
팜 뮤트는 다운피킹으로 연주하고 화살표 옆에 **PM**을 표시합니다.
뮤트 전후의 일반 피킹도 브리지 가까이에서 합니다. 베이스는 손목이 아래팔과
나란해지도록 손과 피크를 함께 돌립니다. 두 음 파워코드는 곡을 준비할 때
기타 연주자의 손 벌림과 눌러야 하는 위치 사이의 거리를 비교해 운지를 고릅니다.
악기와 지판은 실제 치수를 유지합니다.
기타는 악보의 리듬을 따르며 같은 방향으로 연속해서 칠 때 사이에 빈 스트로크를
넣습니다. 빠른 베이스 라인은 피크 방향을 번갈아 바꿉니다. 0.25배속으로 재생하면
운지가 바뀌거나 피크가 현 위로 돌아오는 순간을 볼 수 있습니다.

`band:audit`는 Chrome에서 손가락과 현의 간격을 측정하고 접촉 결과와 드럼
진단을 비공개 JSON 파일에 기록합니다.
60fps의 모든 프레임을 검사하려면 `npm run band:audit -- take --frames`를 실행하세요.
보고서에는 쉼표를 포함해 양손의 이웃한 손가락이 가장 많이 겹친 시각,
엄지와 검지가 피크 양면에 닿는 정도, 오른손목이 가장 많이 꺾인 각도도 기록합니다.
**지판 따라가기**로 한 연주자의 손을 가까이 볼 수 있습니다. 편집한 컷으로 1080p 60fps MP4를 만들려면
첫 번째 렌더 명령에 `--cuts path/to/cuts.json`을 추가하고 새 이름을 지정합니다.
`--pipe`를 추가하면 중간 H.264 파일 생성을 생략합니다. [입력 형식과 단축키, 한계](specs/architecture/band-stage.ko.md)

</details>

<details>
<summary>관객 추가, 받기 동작 확인과 반복 동작 내보내기</summary>

공연에 관객 228명을 넣으려면 `npm run band:studio -- take --audience`를
실행하세요. 음원과 악보의 강약에 맞춰 모시핏에 들어오고 서로 부딪힌 뒤
균형을 잡고 빠져나갑니다. 카메라 메뉴에서 **모시핏 전경**, **충돌 따라가기**,
**동작 따라가기**, **양손 받기 따라가기**를 써 보세요. 자동 연출은 기존 컷 경계를 유지합니다.
빈 객석으로 돌아가려면 `--audience` 없이 다시 만드세요.
관객이 있는 공연에서 `npm run band:render -- take --replay auto`를 실행하면
최대 여섯 장면을 ⅓배속으로 보여주는 무음 `Replay.mp4`가 만들어집니다.
공연 장면과 두 사람만 분리한 화면을 나란히 놓고 발마다 디딘 시간을 표시합니다.
`npm run band:render -- take --visits auto`로 만드는 `Visits.mp4`에서는
민트색 상의를 입은 관객마다 들어오고 나가는 과정을 ½배속으로 따라갑니다.

양손으로 받아내는 장면을 보려면 `--audience`로 공연을 만든 다음
`npm run audience:rim -- take`를 실행하고 `.local/band.noindex/take/Hands.html`을
여세요. **1**, **2**, **3**으로 손바닥, 옆모습, 뒷줄까지 번갈아 봅니다.
**주변 관객**을 켜면 손을 뗀 뒤 팔꿈치가 지나갈 자리를 확인할 수 있습니다.
**GLB**는 해당 인물이 균형을 되찾는 과정까지 원래 속도로 저장합니다.
`npm run audience:sleeves:check -- take --fps 240 --group`로 처음 손을 뻗을 때부터 뒷줄이 균형을 되찾을 때까지 양팔과 옷이 겹치는지 확인하세요.
[받기 동작과 검사](specs/architecture/rim-support.ko.md)에서 자세한 내용을 확인하세요.

[관객 한 사람을 따라가려면](specs/architecture/rim-support.ko.md#관객-한-사람-보기)
`npm run audience:focus -- take`를 실행하고 `.local/band.noindex/take/Focus.html`을
여세요. 춤이나 받기 구간을 골라 상체를 확대하고 같은 녹음 시각에서 팔 보정과
뼈대 표시를 켜거나 끌 수 있습니다.

무음 반복 동작은 `npm run audience:live`와
`npm run audience:live:check`로 만들고 검사합니다. `.local/audience.noindex/Live/Pit Room.html`을
열거나 3D 장면에서 `Club.glb`를 반복 재생할 수 있습니다. `--motion`을 쓰면
전신 동작은 `Loops/`에, 상체 관절 회전만 있는 동작은 `Layers/`에 저장합니다.
[스텝과 상체를 조합](specs/architecture/rim-support.ko.md#스텝과-상체-조합)하려면
각 조합을 `--mix StepName+UpperName`으로 지정하고 `Pairs.html`을 여세요.
[관객 안내](specs/architecture/band-stage.ko.md)에서 로컬 영상의 동작 추출과
`--motion`으로 여러 관객에게 동작을 나누는 방법, 기존 걸음에 상체 동작만
입히는 방법, 개별 충돌 확인, 진입자와 개인 동작 내보내기,
`npm run audience:build`로 기존 6인용 `Pit.glb`를 만드는 방법을 확인하세요.

</details>

## 연구와 라이선스

**Keiichi Nagata의 [Yamaha DTX402 Series — Drum Score / Instruction](https://data.yamaha.com/files/download/other_assets/7/1224887/DTX_DrumScore_Instruction_eng.pdf)** (© 2018 Yamaha Corporation), 그립 교육 자료와 애니메이션 연구를 참고해 독자적인 동작 규칙을 개발합니다. [연주 원칙과 출처](docs/performance-foundations.ko.md), [연구 자료와 이용 조건](docs/research/references.md), [실제 드러머의 MIDI 연구](docs/research/drummer-midi.md)를 참고하세요. 출처 표기가 공식 보증을 뜻하지는 않습니다.

- 프로젝트 자체 코드는 [MIT](LICENSE)입니다. [배포 고지](public/licenses.txt)에는 의존성, 버전, 출처, 라이선스와 Mediabunny 및 `@coderline/alphatab` MPL-2.0의 해당 소스 링크, 그리고 `src/songsterr-converter/`의 MIT 고지가 있습니다.
- [드럼 에셋](public/models/README.ko.md)은 Innerscene CC0와 Batoski·smoj CC BY 3.0의 출처·저자·변형 정보를 유지합니다.
- [`투명소녀1.mid`](public/demos/transparent-girl-1-provenance.json)는 이 프로젝트와 함께 배포하도록 별도 허락을 받았습니다. 곡에 MIT가 적용되지는 않습니다.
- 첫 화면의 [정글 포켓 모델](public/characters/jungle-pocket-provenance.json)은 비상업적 용도로만 사용할 수 있습니다. [아몬드 아이의 투명소녀1 연주 영상](public/demos/transparent-girl-1-excerpt-provenance.json)과 음원에는 MIT 라이선스가 적용되지 않습니다.
- [포함된 VRM 샘플](docs/models.ko.md#포함된-캐릭터-프리셋)마다 이용 조건이 다릅니다. Seed-san, Low-Poly Godette, Unity-chan · Sporty 영상을 공개할 때는 크레딧을 직접 표기하세요.
- [Unity-chan · Sporty](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270) 제작 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL · [Unity-Chan 라이선스](https://unity3d.jp/unity-chan_contents/license.php?lang=ja).
- 외부 사운드 샘플·모션 데이터셋·ML 가중치는 포함하지 않습니다. 데이터와 가중치의 이용 조건은 논문 라이선스와 별도로 확인하세요.
