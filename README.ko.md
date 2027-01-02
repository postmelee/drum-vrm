# <img src="public/icons/headphones.png" width="40" height="40" alt="" align="middle"> Drum VRM

[English](README.md) · **한국어**

브라우저에서 3D 연주 영상을 만드세요. 내 MIDI로 드럼을 연주하거나 예제곡으로 기타와 베이스를 편집하고 밴드 무대를 연출할 수 있습니다. 무료 오픈 소스입니다.

**[스튜디오 선택](https://postmelee.github.io/drum-vrm/?lang=ko) · [드럼 데모](https://postmelee.github.io/drum-vrm/?demo=1&lang=ko) · [내 MIDI 열기](https://postmelee.github.io/drum-vrm/?lang=ko#import)**

[사용 방법](#사용-방법) · [주요 기능](#주요-기능) · [개발 방향](#개발-방향) · [문서 길잡이](#문서-길잡이)

https://github.com/user-attachments/assets/3f3fd9a9-35c7-4031-88a0-d5da38ce787e

*아몬드 아이의 〈투명소녀1〉 연주 예시 · [30초 영상 직접 열기](https://postmelee.github.io/drum-vrm/demos/transparent-girl-1-excerpt.mp4) · [영상과 음원 이용 조건](public/demos/transparent-girl-1-excerpt-provenance.json)*

## 사용 방법

1. **시작** — 데모를 선택하거나 [드럼 MIDI를 끌어 놓으세요](docs/projects.ko.md#midi에서-영상까지).
2. **편집** — [연주자](docs/models.ko.md)와 드럼을 고르고 [카메라 구도](docs/projects.ko.md#카메라-트랙-편집)를 조절하세요.
3. **저장** — 이어서 작업하려면 [프로젝트](docs/projects.ko.md#연주-저장하기)로, 공유하려면 [영상](docs/export.ko.md#영상-내보내기)으로 저장하세요.

불러온 파일은 브라우저에서 처리합니다. [프로젝트를 다시 열 때](docs/projects.ko.md#프로젝트-다시-열기)는 저장 당시의 엔진 버전과 원본 파일이 필요합니다.

## 주요 기능

| 도구 | 할 수 있는 일 | 사용 환경 |
| --- | --- | --- |
| [Drum Studio](docs/projects.ko.md) | 타격할 손과 세기를 바꾸고 [WAV에 연주를 맞춥니다](docs/export.ko.md#wav-싱크-맞추기). | 웹 브라우저 |
| [String Studio](docs/band.ko.md#기타와-베이스-다듬기) | 타브 악보에서 기타·베이스 [운지와 피킹 방향](specs/architecture/band-strings.ko.md#운지와-피킹-계획)을 바꿉니다. | [웹 예제](docs/band.ko.md#웹에서-체험하기) |
| [Band Studio](docs/band.ko.md#웹에서-체험하기) | 악기와 무대 배치를 바꾸고 카메라 컷을 편집해 영상으로 저장합니다. | 웹 예제 |
| [악기 갤러리](docs/band.ko.md#악기와-무대-배치-고르기) | 기타, 베이스, 드럼 세트를 돌려 보고 비교합니다. | 웹 브라우저 |

내 Guitar Pro 악보와 음원으로 공연을 만들거나 [관객을 추가](docs/band.ko.md#관객-추가하기)하려면 [로컬 공연 준비](docs/band.ko.md#첫-공연-만들기)를 참고하세요.

## 개발 방향

**한 파트를 고친 뒤에도 공연 전체를 그대로 이어서 편집할 수 있게 하는 것**이 목표입니다. 지금은 [파트](docs/band.ko.md#파트별로-편집하기)와 [카메라 컷](docs/band.ko.md#카메라-연출과-영상-저장)을 따로 저장합니다. 다음 단계는 연주자, 무대, 편집 내용과 재생 위치를 함께 복원하는 것입니다.

```mermaid
flowchart TB
  P["공통 공연 프로젝트 · 계획"] -.-> T["악보·음원·공통 시간축"]
  P -.-> C["연주자와 악기"]
  P -.-> V["Vocal Studio · 구상"]
  P -.-> D
  P -.-> S
  D["Drum Studio"] -->|드럼 파트| R["연주 시점 맞추기"]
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

점선은 [앞으로 개발하거나 검토할 기능](specs/requirements.ko.md#로컬-합주와-향후-방향)입니다.

## 문서 길잡이

- **사용법** · [기능별 안내](docs/README.ko.md#연주-만들기) · [지원 파일](docs/projects.ko.md#지원-파일과-사용-환경) · [밴드 공연 만들기](docs/band.ko.md)
- **작동 원리** · [아키텍처 개요](specs/architecture/overview.ko.md) · [연주 동작의 원리](docs/performance-foundations.ko.md)
- **개발 자료** · [설치와 실행](docs/development.ko.md) · [기술 명세](specs/README.ko.md)

코드는 [MIT 라이선스](LICENSE)로 공개합니다. 모델·음원·영상에는 별도 조건이 적용됩니다. 공개하기 전에 [이용 조건과 출처](docs/README.ko.md#연구와-라이선스)를 확인하세요.
