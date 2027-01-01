# 기술 설계

[English](README.md) · **한국어**

현재 소스에서 지키는 동작과 설계 근거를 설명합니다. 표에서 변경하려는 부분의 명세를 찾으세요. 향후 확장안은 별도로 표시합니다.

[앱 사용법](../README.ko.md) · [개발과 검사](../docs/handoff.md) · [재현 사례](../docs/verification/performance-cases.md) · [배포 기록](../docs/approval.md)

| 주제 | 문서 |
| --- | --- |
| 목적과 불변 조건 | [제품 요구사항](requirements.ko.md) |
| 구성 요소와 데이터 흐름 | [아키텍처 개요](architecture/overview.ko.md) |
| Guitar Pro와 음원으로 로컬 합주 | [밴드 스튜디오](architecture/band-stage.ko.md) |
| 기타와 베이스의 타브 운지, 피크와 파트 보정 | [String Studio](architecture/band-strings.ko.md) |
| 보정한 드럼 연주 가져오기 | [드럼 파트](architecture/drum-part.ko.md) |
| 간결한 메뉴와 통일된 피드백 | [알림 설계](architecture/notifications.ko.md) |
| 원본 이벤트·매핑·연주 의도 | [MIDI 해석](architecture/midi-interpretation.ko.md) |
| 로컬 저장·재열기와 원본 재연결 | [프로젝트 형식](architecture/project-format.ko.md) |
| 시간·손발 배정·포즈 인터페이스 | [엔진 계약](architecture/engine-contract.ko.md) |
| 휴머노이드·좌표·드럼 하드웨어 | [리그 계약](architecture/rig-contract.ko.md) |
| 오디오 시계와 영상 프레임 | [오디오·출력 계약](architecture/audio-export-contract.ko.md) |
| 체형·좌석·그립·타점 맞추기 | [보정](architecture/calibration.ko.md) |
| 악기 본체·하드웨어·주법별 영역 | [장비와 접촉](architecture/equipment-contact.ko.md) |
| 표준 리그 지원과 측정 범위 | [리그 호환성](architecture/rig-compatibility.ko.md) |
| 주법과 향후 동작 표현 | [연주 표현](architecture/performance-expression.ko.md) |
| 복귀 높이, 손목 속도와 스틱 교차 | [하이햇과 라이드 연타](architecture/cymbal-strokes.ko.md) |
| 빠른 이동, 양손 경로와 스틱 간격 | [손 이동 규칙](architecture/hand-transfers.ko.md) |
| 연속 회전과 높은 타점 | [어깨와 몸통 움직임](architecture/shoulder-phrasing.ko.md) |
| 팔과 몸통의 간격, 교차 연주 | [소매 간격과 스틱 교차](architecture/sleeve-clearance.ko.md) |
| 깊은 접힘과 옷깃 | [팔꿈치 주름과 머리카락](architecture/elbow-and-hair.ko.md) |
| 실행 환경 구성과 의존성 선택 | [의존성 설계](architecture/dependencies.ko.md) |

[아키텍처 목차](architecture/README.ko.md)는 계약과 상세 설명을 나누어 안내합니다.
기존 결정은 ID와 당시의 범위를 유지한 채 [docs/decisions](../docs/decisions/)에 있습니다.
[연구 출처](../docs/research/references.md)와 [검증 기록](../docs/verification/)에는
설계 판단의 근거가 보존되어 있습니다.
