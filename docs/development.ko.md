# 로컬 개발

[English](development.md) · **한국어** · [사용 안내](README.ko.md) · [작업 안내](handoff.md) · [작동 원리](../specs/architecture/overview.ko.md)

저장소 최상위 폴더에서 명령을 실행하세요. Drum Studio와 Band Studio는 같은 WebAssembly 엔진을 사용합니다. 엔진을 빌드한 뒤 웹 앱을 실행하거나 [로컬 밴드 공연을 준비](band.ko.md#첫-공연-만들기)할 수 있습니다.

1. [도구 설치하기](#도구-설치하기)
2. [Drum Studio 실행하기](#drum-studio-실행하기)
3. [코드 검사와 사이트 빌드](#코드-검사와-사이트-빌드)
4. [합주 동작 검사하기](#합주-동작-검사하기)
5. [관객 살펴보기](#관객-살펴보기)
6. [반복 동작 만들고 검사하기](#반복-동작-만들고-검사하기)

## 도구 설치하기

Node.js 24 이상, Rust 1.94.1과 `wasm32-unknown-unknown` 타깃을 사용합니다. Rust 도구 버전은 [rust-toolchain.toml](../rust-toolchain.toml)에, 의존성 버전은 [package-lock.json](../package-lock.json)과 [Cargo.lock](../Cargo.lock)에 고정합니다.

```sh
npm ci
cargo install wasm-pack --version 0.15.0 --locked
npm run build:wasm
```

빌드하면 `src/wasm/`이 생성됩니다. Rust 코드를 바꾼 뒤에는 `npm run build:wasm`을 다시 실행하세요. 로컬 합주 작업에는 FFmpeg, ffprobe와 데스크톱 Chrome도 필요합니다. 독립 실행형 HTML을 만들려면 [Band Studio 안내](band.ko.md#첫-공연-만들기)를 따라가세요.

## Drum Studio 실행하기

`npm run dev`를 실행하고 Vite가 표시한 주소에서 `/drum-vrm/`을 여세요. 첫 화면이나 Drum Studio에서 영어·한국어·일본어를 선택할 수 있습니다. 한국어는 `?lang=ko`, 일본어는 `?lang=ja`를 붙이세요. 빈 스튜디오로 바로 들어가려면 `/drum-vrm/?studio=1`을 여세요.

설치 없이 체험하는 페이지는 같은 주소 아래의 `band/`, `strings/`, `instruments/`입니다. 세 페이지는 한국어와 영어를 지원합니다. [웹 예제](band.ko.md#웹에서-체험하기)는 빌드할 때 생성합니다. 개발 서버는 첫 요청에 생성하므로 엔진이나 악보를 바꾸면 서버를 다시 시작하세요.

선택 기능인 공유 싱크를 사용하려면 별도 터미널에서 `npm run sync:server`를 실행하세요. Vite를 시작하기 전에 개발 환경의 `VITE_SYNC_ORIGIN`에 해당 서버의 주소를 지정합니다.

## 코드 검사와 사이트 빌드

```sh
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
npm run typecheck
npm test
npm run docs:check
```

### 라이선스 고지문 만들기

먼저 Rust 코드를 빌드하거나 `cargo fetch --locked`를 실행하세요. 그다음 `npm run licenses`를 실행하면 설치한 npm 패키지, `Cargo.lock`에 기록된 Rust 패키지와 원본 라이선스를 바탕으로 [배포 고지문](../public/licenses.txt)을 만듭니다.

### 배포용 빌드 미리 보기

```sh
npm run build
npm run preview
```

Vite는 `dist/`에 생성한 파일을 `/drum-vrm/` 경로로 제공합니다. 터미널에 표시된 주소에서 이 경로를 여세요. 첫 방문과 다시 열었을 때의 동작을 따로 확인하려면 새 브라우저 프로필을 사용하세요.

## 합주 동작 검사하기

[테이크를 준비하고 Band Studio를 만든 뒤](band.ko.md#첫-공연-만들기) 실행하세요. `take`는 사용한 폴더 이름으로 바꿉니다. Rust를 변경했다면 WASM을 다시 빌드하고 새 테이크를 준비하세요. 검사할 파트와 악기, 관객 설정을 HTML에 포함하세요. 테이크, 생성한 페이지, 보고서와 영상은 비공개로 보관합니다.

```sh
npm run band:audit -- take
npm run band:audit -- take --frames
```

첫 번째 명령은 Chrome에서 연주 자세의 손가락과 현 사이 간격을 측정하고 접촉 결과와 드럼 진단을 비공개 JSON 파일에 기록합니다. 두 번째 명령은 60fps로 모든 프레임을 추가 검사합니다. 쉼표를 포함해 양손의 이웃한 손가락이 가장 많이 겹친 시각, 엄지와 검지가 피크 양면에 닿는 정도, 피킹하는 손의 손목이 가장 많이 꺾인 각도를 확인하세요. [지판 접촉 검사](../specs/architecture/band-stage.ko.md#지판-접촉-검사)에서 측정 범위를 설명합니다.

## 관객 살펴보기

`npm run band:studio -- take --audience`로 관객이 있는 공연을 만드세요. [관객 안내](../specs/architecture/audience.ko.md)에서 움직임과 충돌, 균형 회복, 모시핏에 들어온 관객과 개인 동작을 따로 내보내는 방법을 확인할 수 있습니다.

### 충돌과 동선을 느린 화면으로 보기

| 명령 | 확인할 내용 |
| --- | --- |
| `npm run band:render -- take --replay auto` | 무음 `Replay.mp4`에서 최대 여섯 번의 충돌을 ⅓배속으로 보여 줍니다. 공연 장면과 두 사람만 분리한 화면을 나란히 놓고 발마다 디딘 시간을 표시합니다. |
| `npm run band:render -- take --visits auto` | `Visits.mp4`에서 민트색 상의를 입은 관객이 들어오고 나가는 과정을 한 명씩 ½배속으로 따라갑니다. |

자막은 기본으로 한국어입니다. 영어 자막을 쓰려면 `--replay-lang en`을 추가하세요.

### 양손으로 받아내는 장면 확인하기

`npm run audience:rim -- take`를 실행하고 `.local/band.noindex/take/Hands.html`을 여세요. **1**, **2**, **3** 키로 손바닥, 옆모습, 뒤로 이어지는 관객을 번갈아 볼 수 있습니다. **주변 관객**을 켜면 손을 뗀 뒤 누가 팔꿈치를 가로막는지 확인할 수 있습니다. **GLB**로 일행이 균형을 되찾는 과정까지 원래 속도로 저장하세요. 조용한 곡에는 받기 장면이 없을 수 있습니다.

`npm run audience:sleeves:check -- take --fps 240 --group`을 실행하면 처음 손을 뻗을 때부터 뒷줄이 균형을 되찾을 때까지 양쪽 소매의 겹침을 검사합니다. [받기 동작과 검사](../specs/architecture/rim-support.ko.md)를 참고하세요.

### 관객 한 사람 따라가기

`npm run audience:focus -- take`를 실행하고 `.local/band.noindex/take/Focus.html`을 여세요. [춤이나 받기 구간을 고르고](../specs/architecture/rim-support.ko.md#관객-한-사람-보기) 상체를 확대해 같은 녹음 시각에서 팔 보정과 뼈대 표시를 켜거나 끄며 비교하세요.

## 반복 동작 만들고 검사하기

```sh
npm run audience:live
npm run audience:live:check
```

`.local/audience.noindex/Live/Pit Room.html`에서 무음 반복 동작을 확인하거나 3D 장면에서 `Club.glb`를 반복 재생하세요. 기존 6인용 `Pit.glb`는 `npm run audience:build`로 만들고 `npm run audience:check`로 검사합니다.

### 동작 다시 사용하기

[로컬 영상에서 동작을 추출](../specs/architecture/audience.ko.md#로컬-영상에서-동작-추출)한 뒤 `--motion`으로 여러 관객에게 동작을 나눠 줄 수 있습니다. 생성과 검사에 같은 동작 파일을 사용하세요. 전신 동작은 `Loops/`에, 상체 관절 회전은 `Layers/`에 저장합니다. 상체 동작만 입히면 기존 발걸음을 유지합니다.

[스텝과 상체 동작을 조합](../specs/architecture/rim-support.ko.md#스텝과-상체-조합)하려면 두 명령에 조합마다 `--mix StepName+UpperName`을 추가하세요. 예시 이름은 동작 파일에 있는 이름으로 바꿉니다. `Pairs.html`을 열어 결과를 비교하세요.
