# <img src="public/icons/headphones.png" width="40" height="40" alt="" align="middle"> Drum VRM

[English](README.md) · **한국어**

드럼 MIDI를 열면 브라우저에서 캐릭터가 악보에 맞춰 연주합니다. 녹음한 음원에 연주를 맞추고 카메라 구도를 편집해 영상으로 저장하세요. Drum VRM은 무료 오픈 소스 3D 드럼 스튜디오입니다.

**[데모 직접 체험하기](https://postmelee.github.io/drum-vrm/?demo=1&lang=ko) · [내 MIDI 열기](https://postmelee.github.io/drum-vrm/?lang=ko#import) · [사용 안내](docs/README.ko.md)**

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

## 동작 구조

Rust가 MIDI를 해석해 `PerformancePlan`을 만듭니다. WebAssembly(WASM)는 재생 위치를 기준으로 자세를 계산합니다. 같은 시점이라면 재생, 탐색, 영상 내보내기에서 같은 동작을 볼 수 있습니다. Three.js에서는 `RigAdapter`가 기본 스켈레톤이나 VRM·FBX 캐릭터의 체형에 맞춰 자세를 적용합니다. WAV 음원이나 합성 드럼 소리도 같은 시간축을 따릅니다.

[기술 설계](specs/README.ko.md) · [개발과 검증](docs/handoff.md) · [열린 이슈](https://github.com/postmelee/drum-vrm/issues)

## 연구와 라이선스

**Keiichi Nagata의 [Yamaha DTX402 Series — Drum Score / Instruction](https://data.yamaha.com/files/download/other_assets/7/1224887/DTX_DrumScore_Instruction_eng.pdf)** (© 2018 Yamaha Corporation), 그립 교육 자료와 애니메이션 연구를 참고해 독자적인 동작 규칙을 개발합니다. [연주 원칙과 출처](docs/performance-foundations.ko.md), [연구 자료와 이용 조건](docs/research/references.md), [실제 드러머의 MIDI 연구](docs/research/drummer-midi.md)를 참고하세요. 출처 표기가 공식 보증을 뜻하지는 않습니다.

- 프로젝트 자체 코드는 [MIT](LICENSE)입니다. [배포 고지](public/licenses.txt)에는 의존성, 버전, 출처, 라이선스와 Mediabunny 및 `@coderline/alphatab` MPL-2.0의 해당 소스 링크, 그리고 `src/songsterr-converter/`의 MIT 고지가 있습니다.
- [드럼 에셋](public/models/README.ko.md)은 Innerscene CC0와 Batoski·smoj CC BY 3.0의 출처·저자·변형 정보를 유지합니다.
- [`투명소녀1.mid`](public/demos/transparent-girl-1-provenance.json)는 이 프로젝트와 함께 배포하도록 별도 허락을 받았습니다. 곡에 MIT가 적용되지는 않습니다.
- 첫 화면의 [정글 포켓 모델](public/characters/jungle-pocket-provenance.json)은 비상업적 용도로만 사용할 수 있습니다. [아몬드 아이의 투명소녀1 연주 영상](public/demos/transparent-girl-1-excerpt-provenance.json)과 음원에는 MIT 라이선스가 적용되지 않습니다.
- [포함된 VRM 샘플](docs/models.ko.md#포함된-캐릭터-프리셋)마다 이용 조건이 다릅니다. Seed-san, Low-Poly Godette, Unity-chan · Sporty 영상을 공개할 때는 크레딧을 직접 표기하세요.
- [Unity-chan · Sporty](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270) 제작 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL · [Unity-Chan 라이선스](https://unity3d.jp/unity-chan_contents/license.php?lang=ja).
- 외부 사운드 샘플·모션 데이터셋·ML 가중치는 포함하지 않습니다. 데이터와 가중치의 이용 조건은 논문 라이선스와 별도로 확인하세요.
