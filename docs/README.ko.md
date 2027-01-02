# 문서 안내

[English](README.md) · **한국어** · [Drum VRM](../README.ko.md)

[데모 체험하기](https://postmelee.github.io/drum-vrm/?demo=1&lang=ko) · [MIDI 열기](https://postmelee.github.io/drum-vrm/?lang=ko#import) · [MIDI에서 영상까지](projects.ko.md#midi에서-영상까지)

[한국어 앱 열기](https://postmelee.github.io/drum-vrm/?lang=ko). 첫 화면과 Drum Studio의 지구본 메뉴에서 새로고침 없이 영어·한국어·[일본어](https://postmelee.github.io/drum-vrm/?lang=ja) 중 하나를 선택할 수 있습니다.

[기능별 사용법](#연주-만들기) · [작동 원리](../specs/architecture/overview.ko.md) · [개발과 검증](#개발과-검증) · [이용 조건](#연구와-라이선스)

## 연주 만들기

| 작업 | 사용 안내 |
| --- | --- |
| 내 파일로 시작하기 | [지원 파일과 사용 환경](projects.ko.md#지원-파일과-사용-환경) · [MIDI 불러오기](projects.ko.md#midi에서-영상까지) |
| 링크나 드럼 악보로 시작하기 | [북마크 설치와 미리듣기 음원](projects.ko.md#링크나-북마크로-시작하기) |
| 캐릭터를 구하고 이용 조건 확인하기 | [캐릭터 모델](models.ko.md) |
| 같은 파트로 여러 연주자 비교하기 | [모델 바꾸기](models.ko.md#같은-연주로-모델-비교하기) · [데모 악보](calibration.ko.md#데모-악보-사용하기) |
| 좌석과 페달, 타격 위치 조절하기 | [키트 맞추기](calibration.ko.md#캐릭터를-키트에-맞추기) · [드럼 몸체 교체](calibration.ko.md#받침대페달을-유지하며-드럼-몸체-교체하기) |
| 손 배정이나 닿지 않는 타격 확인하기 | [문제 구간 검수](calibration.ko.md#문제-구간-검수하기) |
| 녹음에 맞춰 연주하기 | [WAV 싱크 맞추기](export.ko.md#wav-싱크-맞추기) · [타격과 싱크 보정](export.ko.md#연주-보정하기) |
| 연주를 저장하고 원본 파일 다시 연결하기 | [로컬 프로젝트](projects.ko.md) · [저장되는 보정 내용](projects.ko.md#저장되는-보정-내용) |
| 구도를 잡고 결과물 저장하기 | [카메라 트랙 편집](projects.ko.md#카메라-트랙-편집) · [영상 내보내기](export.ko.md#영상-내보내기) |
| 설치 없이 합주 체험하기 | [예제곡 편집과 악기 갤러리](band.ko.md#웹에서-체험하기) |
| 내 컴퓨터에서 합주하기 | [공연 준비](band.ko.md#첫-공연-만들기) · [파트 편집](band.ko.md#파트별로-편집하기) · [카메라와 영상](band.ko.md#카메라-연출과-영상-저장) |

## 개발과 검증

[로컬 개발 환경](development.ko.md)과 [작업 안내](handoff.md)에서 시작하세요. [기술 설계](../specs/README.ko.md)에서 구현을, [개발 방향](plan.md)에서 다음 목표를 정하는 기준을 설명합니다. 진행 중인 작업은 [이슈](https://github.com/postmelee/drum-vrm/issues)에서 확인하세요.

| 확인할 내용 | 참고 자료 |
| --- | --- |
| 입력이 달라도 지켜야 할 동작 | [제품 요구사항](../specs/requirements.ko.md)과 [구성 요소별 책임](../specs/architecture/studio-runtime.ko.md) |
| 특정 환경과 리비전에서 실제로 검사한 내용 | [연주 검증 사례](verification/performance-cases.md)와 [검증 기록](verification/) |
| 실제로 공개된 버전 | [릴리스](https://github.com/postmelee/drum-vrm/releases)와 [배포 기록](approval.md) |

## 연구와 라이선스

**Keiichi Nagata의 [Yamaha DTX402 Series — Drum Score / Instruction](https://data.yamaha.com/files/download/other_assets/7/1224887/DTX_DrumScore_Instruction_eng.pdf)** (© 2018 Yamaha Corporation), 그립 교육 자료와 애니메이션 연구를 참고해 독자적인 동작 규칙을 개발합니다. [연주 원칙과 출처](performance-foundations.ko.md), [연구 자료와 이용 조건](research/references.md), [실제 드러머의 MIDI 연구](research/drummer-midi.md)를 참고하세요. 출처 표기가 공식 보증을 뜻하지는 않습니다.

- 프로젝트 자체 코드는 [MIT](../LICENSE)입니다. [배포 고지](../public/licenses.txt)에는 의존성, 버전, 출처, 라이선스와 Mediabunny 및 `@coderline/alphatab` MPL-2.0의 해당 소스 링크, 그리고 `src/songsterr-converter/`의 MIT 고지가 있습니다.
- [드럼 에셋](../public/models/README.ko.md)은 Innerscene CC0와 Batoski·smoj CC BY 3.0의 출처·저자·변형 정보를 유지합니다.
- [`투명소녀1.mid`](../public/demos/transparent-girl-1-provenance.json)는 이 프로젝트와 함께 배포하도록 별도 허락을 받았습니다. 곡에 MIT가 적용되지는 않습니다.
- 첫 화면의 [정글 포켓 모델](../public/characters/jungle-pocket-provenance.json)은 비상업적 용도로만 사용할 수 있습니다. [아몬드 아이의 투명소녀1 연주 영상](../public/demos/transparent-girl-1-excerpt-provenance.json)과 음원에는 MIT 라이선스가 적용되지 않습니다.
- [포함된 VRM 샘플](models.ko.md#포함된-캐릭터-프리셋)마다 이용 조건이 다릅니다. Seed-san, Low-Poly Godette, Unity-chan · Sporty 영상을 공개할 때는 크레딧을 직접 표기하세요.
- [Unity-chan · Sporty](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270) 제작 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL · [Unity-Chan 라이선스](https://unity3d.jp/unity-chan_contents/license.php?lang=ja).
- 외부 사운드 샘플·모션 데이터셋·ML 가중치는 포함하지 않습니다. 데이터와 가중치의 이용 조건은 논문 라이선스와 별도로 확인하세요.

[데모 크레딧](demo-credits.ko.md) · [모델 출처](research/vrm-models.md) · [드럼 에셋](research/drum-assets.md) · [후속 조사](research/drum-assets-followup.md) · [설계 결정](decisions/README.md)
