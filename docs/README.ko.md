# 문서 안내

[English](README.md) · **한국어** · [Drum VRM](../README.ko.md)

[데모 체험하기](https://postmelee.github.io/drum-vrm/?demo=1&lang=ko) · [MIDI 열기](https://postmelee.github.io/drum-vrm/?lang=ko#import) · [MIDI에서 영상까지](../README.ko.md#사용-방법)

[한국어 앱 열기](https://postmelee.github.io/drum-vrm/?lang=ko). 첫 화면과 스튜디오의 지구본 메뉴에서 새로고침 없이 영어·한국어·[일본어](https://postmelee.github.io/drum-vrm/?lang=ja) 중 하나를 선택할 수 있습니다.

## 연주 만들기

| 작업 | 사용 안내 |
| --- | --- |
| 링크나 드럼 악보로 시작하기 | [북마크 설치와 미리듣기 음원](projects.ko.md#링크나-북마크로-시작하기) |
| 캐릭터를 구하고 이용 조건 확인하기 | [캐릭터 모델](models.ko.md) |
| 같은 파트로 여러 연주자 비교하기 | [모델 바꾸기](models.ko.md#같은-연주로-모델-비교하기) · [데모 악보](calibration.ko.md#데모-악보-사용하기) |
| 좌석과 페달, 타격 위치 조절하기 | [키트 맞추기](calibration.ko.md#캐릭터를-키트에-맞추기) · [드럼 몸체 교체](calibration.ko.md#받침대페달을-유지하며-드럼-몸체-교체하기) |
| 손 배정이나 닿지 않는 타격 확인하기 | [문제 구간 검수](calibration.ko.md#문제-구간-검수하기) |
| 녹음에 맞춰 연주하기 | [WAV 싱크 맞추기](export.ko.md#wav-싱크-맞추기) · [타격과 싱크 보정](export.ko.md#연주-보정하기) |
| 연주를 저장하고 원본 파일 다시 연결하기 | [로컬 프로젝트](projects.ko.md) · [저장되는 보정 내용](projects.ko.md#저장되는-보정-내용) |
| 구도를 잡고 결과물 저장하기 | [카메라 트랙 편집](projects.ko.md#카메라-트랙-편집) · [영상 내보내기](export.ko.md#영상-내보내기) |
| 내 컴퓨터에서 합주하기 | [공연 준비와 출력](../README.ko.md#내-컴퓨터에서-밴드-스튜디오-사용하기) · [드럼 가져오기](../specs/architecture/drum-part.ko.md) · [기타·베이스 편집](../specs/architecture/band-strings.ko.md) |

## 개발과 검증

[로컬 개발 환경](../README.ko.md#로컬-개발)과 [작업 안내](handoff.md)에서 시작하세요. [기술 설계](../specs/README.ko.md)에서 구현을, [개발 방향](plan.md)에서 다음 목표를 정하는 기준을 설명합니다. 진행 중인 작업은 [이슈](https://github.com/postmelee/drum-vrm/issues)에서 확인하세요.

| 확인할 내용 | 참고 자료 |
| --- | --- |
| 입력이 달라도 지켜야 할 동작 | [제품 요구사항](../specs/requirements.ko.md)과 [구성 요소별 책임](../specs/architecture/overview.ko.md) |
| 특정 환경과 리비전에서 실제로 검사한 내용 | [연주 검증 사례](verification/performance-cases.md)와 [검증 기록](verification/) |
| 실제로 공개된 버전 | [릴리스](https://github.com/postmelee/drum-vrm/releases)와 [배포 기록](approval.md) |

## 출처와 저작자

[연주 표현의 원칙](performance-foundations.ko.md)에서 그립과 주법을, [설계 결정](decisions/README.md)에서 구현 근거를 확인하세요. 자료별 출처와 이용 조건은 [연구·재사용 대장](research/references.md), [VRM 모델](research/vrm-models.md), [드럼 에셋](research/drum-assets.md), [후속 조사](research/drum-assets-followup.md)에 있습니다.

[30초 연주 영상](../public/demos/transparent-girl-1-excerpt-provenance.json)과 [34초 ‘No mocap’ 데모](demo-credits.ko.md)는 각각 별도의 저작자 표시가 있습니다. 에셋 조건은 [포함 모델 출처](../public/models/README.ko.md)와 [배포 고지](../public/licenses.txt)를 참고하세요. 앱 자체 코드는 [MIT 라이선스](../LICENSE)를 사용합니다.
