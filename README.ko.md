# <img src="public/icons/headphones.png" width="40" height="40" alt="" align="middle"> Drum VRM

[English](README.md) · **한국어**

Drum VRM은 브라우저에서 사용하는 무료 오픈 소스 3D 드럼 스튜디오입니다. 드럼 MIDI 파일을 열면 캐릭터가 악보에 맞춰 연주합니다. 기본 드럼 소리로 듣거나 WAV 음원에 연주를 맞출 수 있습니다. 카메라 구도를 편집해 연주 영상을 저장할 수도 있습니다.

**[앱 열기](https://postmelee.github.io/drum-vrm/?lang=ko) · [사용 안내](docs/README.ko.md) · [기술 문서](specs/README.ko.md) · [릴리스](https://github.com/postmelee/drum-vrm/releases)**

![Studio Groove 연주 장면과 카메라 트랙, 피아노 롤이 표시된 Drum VRM 스튜디오](docs/images/studio.ko.png)

*Studio Groove 데모 · [AvatarSample_B](public/characters/avatar-sample-b-provenance.json) (VRoid Project, © pixiv Inc.)*

## 사용 방법

첫 화면에서 **스튜디오 열기**를 선택한 뒤 **재생**을 누르면 30초 길이의 **Studio Groove** 데모를 볼 수 있습니다. **파일 · 오디오 → 데모**에서 [다른 데모](docs/calibration.ko.md#데모-악보-사용하기)를 골라 **불러오기**를 누르면 12초짜리 자세 검증 패턴이나 **투명소녀1** 전곡도 재생할 수 있습니다.

### 링크·북마크와 탭 음원

**내 곡으로 연주하기**에서 YouTube 또는 Songsterr 링크를 붙여 넣거나 **사용 방법**을 눌러 무음 북마크 설치 예시를 단계별로 확인하세요. **Drum VRM** 버튼을 브라우저 북마크바에 한 번만 끌어 놓은 뒤, Songsterr 드럼 악보 화면에서 북마크를 클릭하면 새 탭에서 스튜디오가 열리며 모달 배경 없이 좌측 하단 싱크 독이 표시되어 로딩 중에도 3D 카메라와 스튜디오를 조작할 수 있고 연결된 YouTube 영상도 자동으로 감지합니다. 저장된 싱크 기준점이 있거나 로딩 중 음원을 미리 올려두면 YouTube 영상과 3D 드러머가 즉시 함께 재생되고, 그렇지 않으면 기본 드럼 소리로 먼저 시작하며 좌측 하단 싱크 독이 대기합니다. 곡 불러오기 영역에 드럼 MIDI를 직접 끌어 놓거나 **MIDI 파일 열기**로 열 수도 있습니다.

YouTube와 싱크를 맞춰 함께 재생하거나 박자·속도 변화를 정밀하게 보정하려면 좌측 하단 싱크 독이나 무대 위(또는 상단 **YouTube 싱크** / **정밀 싱크 · MP3/WAV**)에 MP3, WAV, M4A, FLAC 음원(12초~7분, 최대 100 MiB)을 끌어 놓으세요. 브라우저에서 파형을 분석한 뒤 같은 좌측 하단 자리에서 곧바로 동기화된 인앱 YouTube 동시 재생으로 전환되며(**이 싱크 저장** 제공), 연결된 영상이 없을 때는 해당 탭에서 음원과 드럼을 맞춰 재생합니다. **파일 · 오디오 → 이 탭에서 MP3 열기** 및 **음원으로 자동 보정**도 함께 사용할 수 있습니다. **탭 음원 지우기**, 새로고침 또는 탭 종료 시 음원을 해제하며, 미리듣기 음원은 프로젝트와 출력 영상에 포함되지 않습니다. [싱크 저장 및 복원](docs/projects.ko.md)

### 내 곡 불러오기

1. 첫 화면에서 **곡 불러오기 → MIDI 파일 열기**를 선택합니다. 스튜디오에서는 **파일 · 오디오 → MIDI 불러오기**를 누릅니다.
2. **MIDI 설정**에서 드럼 트랙과 채널, 음표에 연결된 악기를 확인합니다. 변경한 내용은 **설정 적용**을 눌러 반영합니다.
3. **재생**을 누르고 **피아노 롤**을 펼치면 악기별 음표를 볼 수 있습니다. 특정 구간만 반복하려면 **반복**을 켜고 원하는 위치에서 **시작 설정**과 **끝 설정**을 차례로 누릅니다. 반복은 미리보기에만 적용됩니다.

녹음한 음원에 맞춰 연주하려면 **파일 · 오디오 → 연주 오디오 → WAV 불러오기**를 선택합니다. WAV를 불러오면 기본 드럼 소리 대신 녹음한 음원이 재생됩니다. 시작 위치를 조절한 뒤 **오디오 설정 적용**을 누릅니다. MIDI가 끝난 뒤에도 음원이 이어지면 **MIDI 뒤의 WAV 여운 포함**을 켭니다. [WAV 동기화 방법](docs/export.ko.md)

### 스네어 동작 비교

MIDI를 연 뒤 **파일 · 오디오 → 드럼 음원 분석**에서 참고 음원(12초~7분, 최대 100 MiB)을 선택합니다. 드럼만 분리한 음원을 권장합니다.

1. **동작 검토**나 타임라인 마커를 누르면 양손과 스네어가 보이는 구도로 바뀝니다.
2. **원본**, **플램**(양손 교대), **더블**(같은 손) 중 하나를 선택하면 즉시 반영되고 두 번 재생됩니다. **재생 / 일시정지** 버튼이나 스페이스바로 멈추고 이어 봅니다. 계속 보려면 **미리보기 반복**을 켜세요.
3. 파형을 드래그해 순간 동작을 확인하고 **조절**에서 간격과 반동을 바꿉니다. **원본**은 해당 편집을 해제합니다. **×** 또는 Esc로 닫으면 원래 곡 위치와 카메라로 돌아갑니다.

[선택한 동작](specs/architecture/project-format.ko.md#스네어-동작-비교)은 재생과 영상에 반영되고 프로젝트에 저장됩니다. 다시 들으려면 참고 음원을 다시 첨부하세요. 참고 음원은 영상의 소리에 섞이지 않습니다.

### 캐릭터와 드럼 설정

- **캐릭터**에서 기본 모델 10종 중 하나를 선택하거나 **내 모델 → VRM / ZIP / FBX 불러오기**로 직접 준비한 모델을 엽니다. **추천**에서 [VRoid Hub 모델을 추가](docs/models.ko.md#vroid-hub-모델을-브라우저에-저장하기)할 수도 있습니다.
- **공통 스켈레톤**을 사용하면 캐릭터를 바꿔도 연주와 드럼 배치가 유지됩니다. 체형에 맞춰 좌석과 드럼 배치, 연주 동작을 조정하려면 **동작 적용 → 캐릭터별 맞춤**을 선택합니다.
- **캐릭터**에서 좌석을 조절하고 **드럼**에서 [타격 위치](docs/calibration.ko.md)와 드럼 외형을 바꿀 수 있습니다.
- **분석**에서는 [연주하기 어려운 구간](docs/calibration.ko.md#문제-구간-검수하기)을 확인합니다. 원본 MIDI를 수정하지 않고도 특정 음표를 연주할 손을 바꾸거나 해당 음표를 제외할 수 있습니다.

### 카메라 편집

**자동 연출**은 연주에 맞춰 카메라 시점을 전환합니다. 한 시점에서 계속 보려면 **정면**, **위**, **연주자** 등 원하는 시점을 선택합니다. 휴대폰의 **보기** 모드에서 시점을 바꿔도 저장한 컷과 출력 영상에는 영향을 주지 않습니다.

1. 데스크톱에서는 **피아노 롤 → 카메라**를 펼치고, 휴대폰에서는 **편집 → 컷 편집**을 엽니다.
2. 원하는 컷을 선택하고 화면을 드래그해 구도를 잡습니다. **이 컷에 고정**을 누르면 해당 구도와 구간이 함께 잠깁니다.
3. **자동 생성**을 누르면 잠근 컷만 유지됩니다. 직접 편집한 컷도 잠그지 않았다면 다시 생성됩니다. **실행 취소**와 **다시 실행**으로 결과를 비교할 수 있습니다.

**크래시 초점**은 강한 타격에 맞춰 심벌에서 연주자의 얼굴로 초점을 옮깁니다. 카메라 트랙의 마커를 끌어 전환 시점을 조절하거나 **구도 → 크래시 초점**으로 직접 추가할 수 있습니다.

[초점 편집, 컷 분할과 경계 조절, 시점 저장 방법](docs/projects.ko.md#카메라-트랙-편집)

### 프로젝트 저장과 영상 내보내기

**파일 · 오디오 → 프로젝트 저장**을 누르면 음표와 편집 내용, 설정을 `.drumvrm.json` 파일로 저장합니다. [프로젝트를 다시 열려면](docs/projects.ko.md) 저장할 때와 같은 엔진이 필요합니다. 원본 MIDI와 사용한 음원, 모델 파일도 함께 보관하세요. 엔진이 달라지면 원본 MIDI를 다시 불러와 편집해야 합니다.

**내보내기**에서 **자동 연출 적용**을 선택하면 편집한 카메라 구도가 영상에 반영됩니다. 처음부터 끝까지 같은 구도를 사용하려면 고정 시점을 선택합니다. **공간 → 스튜디오**를 선택하면 조명과 그림자가 적용됩니다. **모션 블러**는 별도로 켤 수 있습니다.

**영상 추출**을 누르면 선택한 오디오와 함께 1280 × 720, 초당 30프레임으로 저장합니다. 무음 영상이 필요하면 **오디오 없이 내보내기**를 선택합니다.

## 지원 파일과 사용 환경

불러온 MIDI, WAV, 모델 파일은 브라우저에서 처리하며 서버로 전송하지 않습니다.

| 파일 | 지원 형식과 제한 |
| --- | --- |
| MIDI | `.mid`, `.midi` (SMF 0 또는 1, PPQ 기준). 최대 10 MiB, 트랙 512개, 이벤트 20만 개. 선택한 트랙 기준 최대 7분, 지원하는 드럼 음표 5만 개 |
| [WAV](docs/export.ko.md) | 모노 또는 스테레오 오디오(PCM 또는 부동소수점). 최대 100 MiB, 5분. 시작 위치는 앞뒤로 최대 300초 조절 가능 |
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

빌드 후 `npm run preview -- --port 5503`으로 정적 사이트를 확인하세요. 선택 기능인 공유 싱크는 `npm run sync:server`를 실행하고 개발 환경에 `VITE_SYNC_ORIGIN=http://localhost:5420`을 지정해 확인할 수 있습니다.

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

## 동작 구조

Rust가 MIDI를 해석해 `PerformancePlan`을 만듭니다. WebAssembly(WASM)는 재생 위치를 기준으로 자세를 계산합니다. 같은 시점이라면 재생, 탐색, 영상 내보내기에서 같은 동작을 볼 수 있습니다. Three.js에서는 `RigAdapter`가 기본 스켈레톤이나 VRM·FBX 캐릭터의 체형에 맞춰 자세를 적용합니다. WAV 음원이나 합성 드럼 소리도 같은 시간축을 따릅니다.

[전체 구조도](specs/architecture/overview.ko.md), [MIDI 해석](specs/architecture/midi-interpretation.ko.md), [체형과 키트 보정](specs/architecture/calibration.ko.md), [리그 호환성](specs/architecture/rig-compatibility.ko.md), [의존성 선택 근거](specs/architecture/dependencies.ko.md)를 참고하세요.

## 연구와 라이선스

**Keiichi Nagata의 [Yamaha DTX402 Series — Drum Score / Instruction](https://data.yamaha.com/files/download/other_assets/7/1224887/DTX_DrumScore_Instruction_eng.pdf)** (© 2018 Yamaha Corporation), 그립 교육 자료와 애니메이션 연구를 참고해 독자적인 동작 규칙을 개발합니다. [연주 원칙과 출처](docs/performance-foundations.ko.md), [연구 자료와 이용 조건](docs/research/references.md), [실제 드러머의 MIDI 연구](docs/research/drummer-midi.md)를 참고하세요. 출처 표기가 공식 보증을 뜻하지는 않습니다.

- 프로젝트 자체 코드는 [MIT](LICENSE)입니다. [배포 고지](public/licenses.txt)에는 의존성, 버전, 출처, 라이선스와 Mediabunny 및 `@coderline/alphatab` MPL-2.0의 해당 소스 링크, 그리고 `src/songsterr-converter/`의 MIT 고지가 있습니다.
- [드럼 에셋](public/models/README.ko.md)은 Innerscene CC0와 Batoski·smoj CC BY 3.0의 출처·저자·변형 정보를 유지합니다.
- [`투명소녀1.mid`](public/demos/transparent-girl-1-provenance.json)는 이 프로젝트와 함께 배포하도록 별도 허락을 받았습니다. 곡에 MIT가 적용되지는 않습니다.
- 첫 화면의 [정글 포켓 모델](public/characters/jungle-pocket-provenance.json)은 비상업적 용도로만 사용할 수 있습니다. [아몬드 아이의 투명소녀1 연주 영상](public/demos/transparent-girl-1-excerpt-provenance.json)과 음원에는 MIT 라이선스가 적용되지 않습니다.
- [포함된 VRM 샘플](docs/models.ko.md#포함된-캐릭터-프리셋)마다 이용 조건이 다릅니다. Seed-san, Low-Poly Godette, Unity-chan · Sporty 영상을 공개할 때는 크레딧을 직접 표기하세요.
- [Unity-chan · Sporty](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270) 제작 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL · [Unity-Chan 라이선스](https://unity3d.jp/unity-chan_contents/license.php?lang=ja).
- 외부 사운드 샘플·모션 데이터셋·ML 가중치는 포함하지 않습니다. 데이터와 가중치의 이용 조건은 논문 라이선스와 별도로 확인하세요.
