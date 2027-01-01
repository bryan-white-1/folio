갱신: 2027-01-01 21:37 KST (UTC+09:00)

# Folio 0.2.20 업데이트 구현과 검증

[기능 명세 P08–P10](SPEC.md) · [설치 및 서명 절차](INSTALLER.md) · [업데이트 확인 화면](web/src/native-shell.ts) · [Native 처리](src/Folio.Native/updates.inc) · [설치 도우미](src/Folio.Native/update-runner.cpp)

## 확인 결과

- 격리 QA에서 [WiX MajorUpgrade](installer/Folio.wxs)와 문서 보존 확인.
- 0.2.19 온라인 MSI 4,977,099바이트. GitHub 자산 digest·공개 SHA-256·다운로드 파일 일치. Authenticode 미서명. 해시만으로 게시자 확인 불가.
- 0.2.19까지 앱 내 업데이트 기능 없음. 기능이 포함된 첫 버전은 기존 사용자가 MSI로 직접 설치해야 하며 그다음 릴리스부터 앱 내 업데이트 가능.

## 처리 흐름

| 단계 | 동작 |
|---|---|
| 확인 | [더 보기 → 설정 및 도움말](web/src/native-shell.ts)에 **업데이트 확인** 추가. 시작 시 자동 확인은 설정에서 선택, 최대 하루 1회. 오프라인·조회 제한 시 편집 유지. 문서·경로 전송 없음 |
| 비교 | Native에서 [GitHub 최신 릴리스 API](https://docs.github.com/en/rest/releases/releases#get-the-latest-release) 호출. 실행 파일 제품 버전과 정식 태그 `vX.Y.Z`를 정수 3개로 비교. 동일·하위 버전 설치 차단 |
| 안내 | 현재·최신 버전, 변경 사항 링크, 크기, **설치 파일 다운로드**·**나중에** 표시. 실행 경로와 현재 사용자 MSI 등록 경로가 일치할 때만 앱 내 설치. 포터블은 ZIP, 구형 EXE는 [전환 안내](INSTALLER.md) 제공 |
| 검증 | Native에서 공식 저장소의 해당 버전 x64 온라인 MSI만 HTTPS로 임시 저장. 크기·SHA-256·제품명·버전·UpgradeCode 확인. 불일치 시 폐기. 웹 UI에서 임의 URL·실행 경로 전달 금지 |
| 설치 승인 | [서명 정책](docs/WINDOWS_SIGNING.md) 적용 전에는 미서명 안내 후 사용자가 검증된 MSI를 직접 실행. 서명 도입 후 신뢰 체인·예상 게시자 검증에 성공한 패키지만 자동 실행 허용 |
| 문서 보호 | [기존 저장·종료 처리](src/Folio.Native/workspace.inc)의 snapshot·saveAll 재사용. 미저장 문서가 남거나 저장 실패·종료 보류 시 설치 중단. 정상 종료 직전까지 설치 예약을 확정하지 않음 |
| 교체 | 자동 실행 시 설치 폴더 밖의 별도 도우미가 기존 프로세스 종료를 확인하고 MSI를 재검증. 같은 사용자로 [Windows Installer](https://learn.microsoft.com/en-us/windows/win32/msi/command-line-options) 실행. 중복 실행·강제 종료·강제 재부팅 방지 |
| 완료 | [설치 결과](https://learn.microsoft.com/en-us/windows/win32/msi/error-codes) 0이면 설치된 실행 파일 버전 확인 후 재실행. 3010이면 재부팅 필요 안내. 1641은 재부팅 시작, 실패 시 오류 코드·로그 경로 제공. 성공으로 오표시 금지 |

## 검증 범위

- [네이티브 테스트](tests/Folio.Native.Tests/storage.cpp) · 버전 비교, 잘못된 태그·자산·해시·MSI 거부, 24시간 제한, 설정 저장.
- [화면 테스트](web/tests/ui/menu-ux.spec.ts) · 자동 알림, 진행률, 미서명·서명·포터블 분기, 자동 확인 해제. 서명 상태는 모의 응답 사용.
- [격리 MSI 테스트](scripts/Test-Msi.ps1) · `./scripts/Test-Msi.ps1 -AppDirectory artifacts/Folio-0.2.20-native-win-x64 -CheckUpdates -SkipSystemClipboard`. 이전 QA 패키지는 같은 빌드에 MSI 버전 0.2.19 적용. 실 배포본 간 교체는 미검증.
- 서명 배포 전 확인 · 동일 인증서로 서명한 연속 버전 2개로 설치·재시작, 서명 불일치 차단, 재부팅 필요, 실패 복구, 다중 탭 저장 중단 검증.
