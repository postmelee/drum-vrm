# 실제 도입 의존성 잠금과 라이선스

이 파일과 배포 고지는 `npm run licenses`로 생성한다. 네트워크 조회에 의존하지 않고 설치된 파일·lockfile·`cargo metadata --locked --offline`을 대조한다. 버전이나 체크섬이 맞지 않거나 원본 라이선스 파일이 없으면 실패한다. 절대 로컬 경로는 배포 문서에 포함하지 않는다.

## 브라우저 패키지

production 의존성의 전이 폐쇄를 기록한다. `@types/` 두 패키지는 타입 선언이며 브라우저 실행 코드가 아니다. 개발·검사 도구(Vite, TypeScript, Vitest, @types/three 등)는 `package-lock.json`의 별도 dev 의존성으로 고정하며 아래 런타임 목록과 구분한다.

| 패키지 | 버전 | 라이선스 | 정확한 소스 | lock integrity |
|---|---|---|---|---|
| @coderline/alphatab | 1.8.1 | MPL-2.0 | [archive](https://registry.npmjs.org/@coderline/alphatab/-/alphatab-1.8.1.tgz) | `sha512-sbhSUnuMew3k7I2ulNNunyaqOFIeELOtPAZCQkZo7tPaK/dnWzVk7XSx+nNlakbMqd5zpJZwUnOv5KexkEgz2Q==` |
| @pixiv/three-vrm | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/three-vrm/-/three-vrm-3.5.5.tgz) | `sha512-RPXy7jYAXs704NIpZlosB0U2ENu21G9DrqGWdQgRe8dShaCo1ugpj+6BVPRCy91nt+MPMA96j5rbsSzEl0HlQA==` |
| @pixiv/three-vrm-core | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/three-vrm-core/-/three-vrm-core-3.5.5.tgz) | `sha512-jjaXZbMVRsk2HAGVxqDLmSJyGOJqbMcJpuTHR1TY/TN1FxiKdAzSqdr/ZUcczYipNf8IL9vDT9NX2XmWj+ybRQ==` |
| @pixiv/three-vrm-materials-hdr-emissive-multiplier | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/three-vrm-materials-hdr-emissive-multiplier/-/three-vrm-materials-hdr-emissive-multiplier-3.5.5.tgz) | `sha512-XnHEqpY4ctYMucpeRcptdphOe0RrW7V5fUvojasD8Ja4MTjjrjCNFxsAvp3+HBkPZbkTM2sDCjJBJNzxN1scrA==` |
| @pixiv/three-vrm-materials-mtoon | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/three-vrm-materials-mtoon/-/three-vrm-materials-mtoon-3.5.5.tgz) | `sha512-7lThHf4OKBOsVenD+R6L6HffNUlKO3Twnhr3+z77MnUsSzsOanjVKJtjSIly9QJ6hgl8YJmI6RnxCKqXcpplog==` |
| @pixiv/three-vrm-materials-v0compat | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/three-vrm-materials-v0compat/-/three-vrm-materials-v0compat-3.5.5.tgz) | `sha512-NjsTK4P4qdcr+RoL2gEUNgF2CY/aplNvyHHxI99N7D6CxDZ2H93FQ9aIuLCABj5b+4CIvldWMCcnS7YuLIr3Lw==` |
| @pixiv/three-vrm-node-constraint | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/three-vrm-node-constraint/-/three-vrm-node-constraint-3.5.5.tgz) | `sha512-+ShEXioZ5Ctf0EZ5ZViZ4n0jhV/qtJRH0Juw8nRnMNODZXDSr+B3An2lrfRoMhowCzG63GiUG4lXWV9noMXosA==` |
| @pixiv/three-vrm-springbone | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/three-vrm-springbone/-/three-vrm-springbone-3.5.5.tgz) | `sha512-GWAWrIegGH/u1ZA+Es03Qzc2yafrQOrhtal9jzUIAgU8Wm2DYuqAABOY+du/9RpBRK8D4T8DBPvRGQqvfrQ/uA==` |
| @pixiv/types-vrm-0.0 | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/types-vrm-0.0/-/types-vrm-0.0-3.5.5.tgz) | `sha512-2S/0jswMjJTwL9ky8YzDR0CIaP6ZmE+HFuyW/0h+SA+awELf+J7WGgC8lTLM1MXzokO7Z2YVljU2F0fEhlKDIQ==` |
| @pixiv/types-vrmc-materials-hdr-emissive-multiplier-1.0 | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/types-vrmc-materials-hdr-emissive-multiplier-1.0/-/types-vrmc-materials-hdr-emissive-multiplier-1.0-3.5.5.tgz) | `sha512-IuHw9ehXt2bymqfdFV+f2cCXo8kvJUfh0Zuut8qmKXoEb7HVyLGIQyS4TcQHG5yY22UTWHI1Axo5tQv35lPTgQ==` |
| @pixiv/types-vrmc-materials-mtoon-1.0 | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/types-vrmc-materials-mtoon-1.0/-/types-vrmc-materials-mtoon-1.0-3.5.5.tgz) | `sha512-GFVuksAJVhrWTXYmI/ucNsE611/d8N6BoZrzhUAAINndt98loyzapW2+DJu+GsUBO5yxd+vLsL0FB16XD9+TGg==` |
| @pixiv/types-vrmc-node-constraint-1.0 | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/types-vrmc-node-constraint-1.0/-/types-vrmc-node-constraint-1.0-3.5.5.tgz) | `sha512-8EbJ1uzkn9yJQarCChmpG12+mc2c7PimHvQ8H6/tMh/hqp5NtJND0z2lR2KeVxw9A3M+TpF+xgImhLBxGjqwzQ==` |
| @pixiv/types-vrmc-springbone-1.0 | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/types-vrmc-springbone-1.0/-/types-vrmc-springbone-1.0-3.5.5.tgz) | `sha512-gRQ5Y7PaGiMefvOrJ3hvoSPqpA67jiwyhwh8ItjsPi3yri/Hn3CeXplW3Cbx3ZPbfu+C3Q2MCRa2TqAUOjeMRA==` |
| @pixiv/types-vrmc-springbone-extended-collider-1.0 | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/types-vrmc-springbone-extended-collider-1.0/-/types-vrmc-springbone-extended-collider-1.0-3.5.5.tgz) | `sha512-+6RxLaAvVguP7upjS/OT4viNPWvac1HBRQY1nmdvfYNQuCMdrMsCZqvy2af0Fcjnda4V9JbKFIpZDC0lrw1+uQ==` |
| @pixiv/types-vrmc-vrm-1.0 | 3.5.5 | MIT | [archive](https://registry.npmjs.org/@pixiv/types-vrmc-vrm-1.0/-/types-vrmc-vrm-1.0-3.5.5.tgz) | `sha512-WnemHHo2375BcBdumEhvrupZzsMSzTfdWlokmV9sUX2oC+OAQqJFfBjLF8ppkOhzHpl4MAPJqEfuhBJtNPm9ww==` |
| @types/dom-mediacapture-transform | 0.1.12 | MIT | [archive](https://registry.npmjs.org/@types/dom-mediacapture-transform/-/dom-mediacapture-transform-0.1.12.tgz) | `sha512-d7/QsLRwF864A5mgIM/YrfiglHoYn7zgCcAoJgW404r+2DwnNr7EBbLnCWpmOMgH8y0te73L1AV6H1bmauaWFw==` |
| @types/dom-webcodecs | 0.1.13 | MIT | [archive](https://registry.npmjs.org/@types/dom-webcodecs/-/dom-webcodecs-0.1.13.tgz) | `sha512-O5hkiFIcjjszPIYyUSyvScyvrBoV3NOEEZx/pMlsu44TKzWNkLVBBxnxJz42in5n3QIolYOcBYFCPZZ0h8SkwQ==` |
| lucide | 1.61.0 | ISC | [archive](https://registry.npmjs.org/lucide/-/lucide-1.61.0.tgz) | `sha512-RPNMBgej6WjPKuCNEODg83CF8lnraCeDOsZ3HZ7KvUYf0O5hdJBzer/Ax/meBHl3xvrp5NmKX0IDA5myyzlvGw==` |
| mediabunny | 1.62.1 | MPL-2.0 | [archive](https://registry.npmjs.org/mediabunny/-/mediabunny-1.62.1.tgz) | `sha512-lYzeerDwo9QLhBCipqQDXOSV7InvaIFplllZQviPO5rPwH+IUr8M1uvumk1olIUgMRGkPiInRriv25WFErUgMw==` |
| three | 0.186.1 | MIT | [archive](https://registry.npmjs.org/three/-/three-0.186.1.tgz) | `sha512-blFeqb49wRCSGUGj7gtpfnSGHy2lwDk94RhUmS1c/hTby70kvChbWpkJ4Pm1390LqzzvTmzgXKHPEafJwCb8jA==` |

## Rust 패키지

`wasm32-unknown-unknown` 기준 Cargo 해석 그래프의 registry 패키지다. proc-macro/build 구성요소도 보수적으로 포함하며 모두가 WASM에 링크된다는 뜻은 아니다. crate 원본 archive와 Cargo.lock SHA-256을 제공한다. Rust 표준 라이브러리는 고정된 `rust-toolchain.toml`의 툴체인 구성요소로 사용한다.

| crate | 버전 | 라이선스 | 정확한 소스 | Cargo.lock checksum |
|---|---|---|---|---|
| bumpalo | 3.20.3 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/bumpalo/3.20.3/download) | `sha256:72f5acc6cb2ba439de613abc23857ec3d78374d8ed5ac84e9d11336e87da8649` |
| cfg-if | 1.0.5 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/cfg-if/1.0.5/download) | `sha256:4e7648175b45a9a48536d676f68d918270699102aa8dab5496df06904c914600` |
| itoa | 1.0.18 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/itoa/1.0.18/download) | `sha256:8f42a60cbdf9a97f5d2305f08a87dc4e09308d1276d28c869c684d7777685682` |
| memchr | 2.8.3 | Unlicense OR MIT | [archive](https://crates.io/api/v1/crates/memchr/2.8.3/download) | `sha256:cf8baf1c55e62ffcace7a9f06f4bd9cd3f0c4beb022d3b367256b91b87513d98` |
| midly | 0.5.3 | Unlicense | [archive](https://crates.io/api/v1/crates/midly/0.5.3/download) | `sha256:207d755f4cb882d20c4da58d707ca9130a0c9bc5061f657a4f299b8e36362b7a` |
| once_cell | 1.21.4 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/once_cell/1.21.4/download) | `sha256:9f7c3e4beb33f85d45ae3e3a1792185706c8e16d043238c593331cc7cd313b50` |
| proc-macro2 | 1.0.107 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/proc-macro2/1.0.107/download) | `sha256:985e7ec9bb745e6ce6535b544d84d6cd6f7ad8bd711c398938ae983b91a766d9` |
| quote | 1.0.47 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/quote/1.0.47/download) | `sha256:1fbf4db142a473a8d80c26bbf18454ed458bf8d26c8219c331daecfdbd079001` |
| rustversion | 1.0.23 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/rustversion/1.0.23/download) | `sha256:cf54715a573b99ac80df0bc206da022bcd442c974952c7b9720069370852e21f` |
| serde | 1.0.229 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/serde/1.0.229/download) | `sha256:4148590afebada386688f18773da617792bf2ef03ffc1e4cbd2b1d45b023e0ba` |
| serde_core | 1.0.229 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/serde_core/1.0.229/download) | `sha256:67dca2c9c51e58a4791a4b1ed58308b39c64224d349a935ab5039aa360942a48` |
| serde_derive | 1.0.229 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/serde_derive/1.0.229/download) | `sha256:e7a5d71263a5a7d47b41f6b3f06ba276f10cc18b0931f1799f710578e2309348` |
| serde_json | 1.0.154 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/serde_json/1.0.154/download) | `sha256:e7e9cc8b1b85264074fbcc02a88680c4096b1e47df8f739dceb03bf482f04bd6` |
| syn | 2.0.119 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/syn/2.0.119/download) | `sha256:872831b642d1a07999a962a351ed35b955ea2cfc8f3862091e2a240a84f17297` |
| syn | 3.0.9 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/syn/3.0.9/download) | `sha256:d78c8dee4c7bf0e14673097256fed6142ce9d3b85a408189d07482442145823b` |
| unicode-ident | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 | [archive](https://crates.io/api/v1/crates/unicode-ident/1.0.27/download) | `sha256:a2c754d6c33795a1c324727428e5a7dedb5b06195f9890bdbcba760d3e246563` |
| wasm-bindgen | 0.2.127 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/wasm-bindgen/0.2.127/download) | `sha256:1b70935747edd64d89de3efa29d73789b806c15798f8e7dca4d8ac356b50ce70` |
| wasm-bindgen-macro | 0.2.127 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/wasm-bindgen-macro/0.2.127/download) | `sha256:77775f8f3f7217702089053b94958f8f54061a3f663417df76e19cbdcca29bc1` |
| wasm-bindgen-macro-support | 0.2.127 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/wasm-bindgen-macro-support/0.2.127/download) | `sha256:e11d33f857dc2fb11b8bc75aee111aa9cbeb12cd9f25efd3d4c2a3dd4e235284` |
| wasm-bindgen-shared | 0.2.127 | MIT OR Apache-2.0 | [archive](https://crates.io/api/v1/crates/wasm-bindgen-shared/0.2.127/download) | `sha256:7ef64dbcc55df09c7e5a46182d181c2cfa3e925f3da937ea764728b4bbb9dcbf` |
| zmij | 1.0.23 | MIT | [archive](https://crates.io/api/v1/crates/zmij/1.0.23/download) | `sha256:29666d0abbfad1e3dc4dcf6144730dd3a3ab225bbbdac83319345b1b44ccfc1b` |

## 배포 조건과 범위

- 원본 라이선스/저작권 문구는 [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md)와 배포물 `licenses.txt`에 그대로 포함한다. dual-license crate는 원본에 있는 양쪽 라이선스 모두 보존한다.
- Mediabunny와 @coderline/alphatab의 MPL-2.0 covered source는 수정하지 않았다. 정확한 npm archive와 대응 태그 소스 및 원본 LICENSE를 별도 비용 없이 받을 수 있으며, @coderline/alphatab은 북마크 워커의 악보·MIDI 모델 코드만 번들링하고 내장 사운드폰트·악보 글꼴 파일은 배포물에 포함하지 않는다. `src/songsterr-converter/`는 Songsterr Downloader(commit `d74a6d705419391502e4a1ca6c16e38473c77ad0`, Copyright 2026 Ryan Roberts, MIT)에서 드럼 MIDI 변환 모듈만 분리해 1/128·1/256 음표 길이 처리를 보강한 코드다. 자체 앱 파일은 MIT다.
- Innerscene CC0 모델과 Batoski·smoj CC BY 3.0 모델을 도입했다. public/models/*-provenance.json의 원본 파일·라이선스 크기와 SHA-256을 검증하고 라이선스 원문을 고지에 합친다. 제목·저작자·원본 URL·라이선스·앱의 수정 사항을 함께 표기한다. 원본 GLB는 수정하지 않고 런타임에서 부품 분리·좌표 보정·역할별 병합을 수행한다. VRM 캐릭터 샘플은 public/characters/*-provenance.json의 원본 해시·내장 이용 조건·추가 약관을 검증하고 저작자와 고지를 보존한다. Seed-san과 Low-Poly Godette는 저작자 표기가 필요하다. Unity-chan · Sporty는 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL 표기와 UCL 3.0 전체 파일을 유지한다. AvatarSample_A·B·C에는 VRoid 샘플 조건이 적용되며 Vita와 Victoria Rubin은 CC0이다. 배포 파일 변환 내역은 해당 고지에 기록한다. 외부 음원 샘플·모션·데이터·ML 가중치는 도입하지 않았다. 글꼴 파일은 배포하지 않고 운영체제의 시스템 글꼴을 사용한다. 참고 조사 링크는 실행 코드 도입과 별개다.
- 이 고지는 실제 설치 패키지와 잠금 체크섬을 근거로 한다. 확인하지 않은 Git tag/commit은 기재하지 않는다. 버전 변경 시 설치·잠금·고지를 함께 갱신한다.

## 원본 고지 예외와 툴체인

midly 0.5.3 crate의 include 목록은 LICENSE를 누락한다. crate 내부 `.cargo_vcs_info.json`의 commit `816cb2a585b4d5d1fd7aeb0cb35668f21dc00869`를 확인한 뒤 [그 commit의 LICENSE](https://raw.githubusercontent.com/negamartin/midly/816cb2a585b4d5d1fd7aeb0cb35668f21dc00869/LICENSE) 원문을 생성기에 보관했다. 버전·commit·license 표현식이 모두 같을 때만 이 예외를 적용한다.

Rust 1.94.1의 표준 라이브러리 고지도 설치 툴체인의 `COPYRIGHT-library.html`에서 추출하여 함께 배포한다. 소스 commit은 `rustc --version --verbose`에서 확인한 `e408947bfd200af42db322daf0fadfe7e26d3bd1`다. rust-docs가 없는 최소 CI 환경에서는 이 릴리스와 commit이 정확히 같은 기존 배포 고지만 재사용한다. 새로운 툴체인은 rust-docs를 설치해 다시 생성해야 한다.
