# 내 컴퓨터에서 밴드 스튜디오 사용하기

[English](band.md) · **한국어** · [사용 안내](README.ko.md) · [로컬 환경 준비](development.ko.md#도구-설치하기) · [작동 원리](../specs/architecture/overview.ko.md)

Guitar Pro 악보와 같은 편곡의 음원으로 공연을 만드세요. 악보에 따라 각 연주자가 움직이고, 녹음한 음원에 맞춰 합주가 진행됩니다. 먼저 전체 연주를 보고 필요한 파트만 다듬은 뒤 영상에 담을 장면을 고르세요.

1. [첫 공연 만들기](#첫-공연-만들기)
2. [연주자와 보컬 정하기](#연주자와-보컬-정하기)
3. [악기와 무대 배치 고르기](#악기와-무대-배치-고르기)
4. [파트별로 편집하기](#파트별로-편집하기)
5. [관객 추가하기](#관객-추가하기)
6. [카메라 연출과 영상 저장](#카메라-연출과-영상-저장)

## 첫 공연 만들기

**테이크**는 공연 하나를 준비한 로컬 폴더입니다. 다른 편곡이나 배역으로 공연을 만들 때는 새 이름을 붙이면 이전 결과와 비교할 수 있습니다.

- [도구를 설치하고 WASM을 빌드](development.ko.md#도구-설치하기)하세요. Band Studio에는 FFmpeg, ffprobe와 데스크톱 Chrome도 필요합니다.
- Guitar Pro 악보에는 드럼 파트와 피크로 연주할 기타·베이스 파트가 필요합니다. 기타와 베이스는 합해서 1~3파트까지 사용할 수 있습니다. 음원은 같은 편곡의 MP3 또는 WAV를 준비합니다.
- 악보와 일치하는 MIDI가 있으면 함께 지정하세요. `--midi score.mid`를 생략하면 악보 자체의 재생 이벤트를 사용합니다.

저장소 최상위 폴더에서 예시 파일명을 내 파일명으로 바꿔 실행하세요. 이 안내에서는 테이크 이름으로 `take`를 사용합니다.

```sh
npm run band:prepare -- --tab score.gp --audio mix.mp3 --midi score.mid --name take
npm run band:studio -- take
```

Chrome에서 `.local/band.noindex/take/Band Studio.html`을 여세요. **스페이스바**로 재생하거나 일시정지합니다. 도입부의 뚜렷한 타격과 복잡한 구간, 마지막 부분이 음원에 잘 맞는지 확인하세요. 바로 영상을 만들려면 **영상 저장**을 누르세요.

**테이크와 HTML은 비공개로 보관하세요.** 녹음과 모델이 들어 있습니다. 편집한 파트와 컷은 따로 저장하세요. 브라우저 탭에서 바꾼 내용은 디스크의 HTML에 반영되지 않습니다. [명령줄에서 영상을 만들 때](#카메라-연출과-영상-저장)는 저장된 HTML을 사용합니다.

## 연주자와 보컬 정하기

기본 제공 모델을 쓰거나 테이크를 준비할 때 내 [VRM 모델](models.ko.md)을 지정하세요. 기타·베이스 파트는 타브 순서대로 1부터 번호를 매깁니다. 없는 파트는 생략하세요. 한 모델이 여러 역할을 맡을 수도 있습니다. 배역별로 테이크를 따로 만들면 연주자의 운지와 피크 그립, 스트랩 위치를 비교하기 좋습니다.

드러머와 현악기 연주자 세 명을 지정하려면 `band:prepare`에 다음 옵션을 추가하세요.

`--drummer drums.vrm --player-vrm 1=lead.vrm --player-vrm 2=rhythm.vrm --player-vrm 3=bass.vrm`

악보에 보컬 파트가 있으면 첫 기타 연주자가 붐 마이크 앞에서 노래합니다. 기타가 없으면 별도 보컬이 맡습니다. 별도 보컬을 지정하려면 `--vocalist solo`를, 다른 연주자가 노래하려면 `--vocalist 2`처럼 파트 번호를 추가하세요.

## 악기와 무대 배치 고르기

**악기·배치**에서 기타, 베이스와 드럼 세트를 바꾸세요. 호환되는 파트에는 TL62B, Jazzmaster, 4001, Ludwig Classic Maple을 기본으로 사용합니다. 곡을 준비하기 전에 [악기만 살펴볼 수도 있습니다](#곡-없이-악기-살펴보기).

**무대 배치**는 객석에서 본 왼쪽부터 표시합니다. 자리를 바꿀 때도 원래 타브 번호를 사용합니다. 예를 들어 기타 1이 보컬을 맡고 기타 2와 베이스가 함께 연주하면 기본 위치는 왼쪽 베이스, 오른쪽 기타 2입니다. 반대 순서를 고르고 **적용**을 누르면 보컬 양옆의 두 연주자가 자리를 바꿉니다. 브라우저에서 바꾼 값은 URL에 남습니다.

시작 조합을 저장하려면 `npm run --silent band:studio -- --list-instruments`로 ID와 기본값을 확인하세요. 기타 두 대와 베이스 순서라면 `band:studio`에 `--instruments jazzmaster,tl62b,4001 --kit tama`를 추가합니다. [접촉 검사](development.ko.md#합주-동작-검사하기)와 영상 렌더링에도 별도로 지정한 항목 외에는 이 설정을 사용합니다.

### 곡 없이 악기 살펴보기

`npm run band:instruments`를 실행하고 Chrome에서 `.local/band.noindex/Instruments.html`을 여세요. 악기를 돌려 보고 지판 마감을 비교하거나 헤드머신을 확대하고 정적 GLB를 저장할 수 있습니다. [여섯 가지 드럼 세트](../specs/architecture/band-stage.ko.md#악기)를 바꿔 가며 같은 시점에서 스네어와 스내피, 심벌, 페달을 비교해 보세요.

## 파트별로 편집하기

### 보정한 드럼 연주 불러오기

1. Drum Studio에서 테이크에 사용한 MIDI를 여세요. MIDI 파일 없이 테이크를 준비했다면 `.local/band.noindex/take/score.mid`를 사용합니다.
2. 연주를 보정한 뒤 **파일 · 오디오 → 드럼 파트 내보내기**를 누르세요.
3. Band Studio에서 **드럼 파트 → 파트 또는 프로젝트 열기…**를 선택하고 [드럼 파트](../specs/architecture/drum-part.ko.md)나 저장한 `.drumvrm.json` 프로젝트를 여세요. **기본 연주 복원**을 누르면 악보와 함께 준비한 드럼으로 돌아갑니다. 합주 음원과 컷은 유지됩니다.

보정한 드럼을 HTML에 포함하려면 검사나 렌더링 전에 `npm run band:studio -- take --drum-part "take.drumpart.json"`을 실행하세요.

### 기타와 베이스 다듬기

첫 번째 현악기 파트를 편집하려면 `npm run string:studio -- take --player 1`을 실행하고 Chrome에서 `.local/band.noindex/take/String Studio.html`을 여세요. [String Studio](../specs/architecture/band-strings.ko.md)에서는 합주 음원 전체를 들을 수 있습니다.

- **피크 그립**으로 엄지와 검지를 확인하세요. **G** 키로 팜 뮤트나 파워코드를 찾습니다.
- 타브에서 왼손 운지나 피킹 방향을 바꾸고 트랙마다 **파트 저장**을 누르세요.
- 같은 테이크의 Band Studio에서 **기타·베이스 → 파트 열기…**를 누르면 여러 `.stringpart.json`을 한 번에 불러옵니다.

두 스튜디오를 함께 만들려면 `--with-strings`를 사용하세요. 영상에 반영할 파트 파일을 모두 지정합니다. **기타·베이스**에서 파트 옆의 **String Studio ↗**를 누르면 같은 시각과 무대 배치로 피크 그립을 볼 수 있습니다.

```sh
npm run band:studio -- take --with-strings --drum-part take.drumpart.json --string-part lead.stringpart.json --string-part bass.stringpart.json
```

### 피킹 동작 읽기

**타브**를 열고 **0.25배속**으로 재생하세요. 음표 아래 화살표는 현재와 다음 음의 피킹 방향을 보여 줍니다. 기타가 같은 방향으로 연속해서 칠 때 피크가 현 위로 돌아오는 빈 스트로크를 살펴보세요. 빠른 베이스 라인은 번갈아 피킹하고 손목이 아래팔과 나란해지도록 손과 피크를 함께 돌립니다.

**PM**은 팜 뮤트로 연주하는 다운스트로크입니다. 뮤트 전후의 일반 피킹도 브리지 가까이에서 합니다. 두 음 파워코드는 곡을 준비할 때 연주자의 손 벌림과 눌러야 하는 두 위치 사이의 거리를 비교해 운지를 고릅니다. 악기와 지판은 실제 치수를 유지합니다.

## 관객 추가하기

`npm run band:studio -- take --audience`를 실행하면 관객 228명이 등장합니다. 다시 만들 때마다 유지할 파트와 악기 옵션을 함께 지정하세요. `--audience`를 빼고 다시 만들면 빈 객석으로 돌아갑니다.

음원과 악보의 강약에 맞춰 관객이 모시핏에 들어오고 서로 부딪힌 뒤 균형을 잡고 빠져나갑니다. **카메라**에서 **모시핏 전경**, **충돌 따라가기**, **동작 따라가기**, **양손 받기 따라가기**를 써 보세요. 자동 연출은 기존 컷 경계를 유지합니다. 개별 장면을 살펴보려면 [느린 화면과 관객 검사 도구](development.ko.md#관객-살펴보기)를 참고하세요.

## 카메라 연출과 영상 저장

**카메라 → 지판 모아보기**로 파트를 비교하거나 **타브**에서 **지판 따라가기**를 선택해 한 연주자의 손을 가까이 보세요. **컷 편집**에서 장면을 바꾸고 반복 재생할 수 있습니다. 페이지를 새로고침하기 전에 **컷 저장**을 누르세요. 컷 파일에는 카메라 선택이 기록되므로 파트 파일과 악기 설정도 함께 보관하세요.

**영상 저장**은 현재 시점으로 컷 하나나 공연 전체를 1280 × 720, 30fps로 저장합니다. 1920 × 1080, 60fps MP4를 만들려면 로컬 렌더러를 실행하세요. 영상마다 새 이름을 지정합니다.

| 시점 | 명령 |
| --- | --- |
| 자동 연출 | `npm run band:render -- take --label Live` |
| 저장한 컷 | `npm run band:render -- take --cuts path/to/cuts.json --label Edit` |
| 지판 모아보기 | `npm run band:render -- take --view boards --label Fretboards` |
| 첫 번째 연주자의 피크 그립 | `npm run band:render -- take --view grip --player 1 --label Pick` |
| [세 연주자 예시](#악기와-무대-배치-고르기)에서 좌우 자리 바꾸기 | `npm run band:render -- take --stage-order 2,1,3 --label Reverse` |

`--pipe`를 추가하면 중간 H.264 파일 생성을 생략합니다. [입력 형식과 단축키, 한계](../specs/architecture/band-stage.ko.md)도 참고하세요.
