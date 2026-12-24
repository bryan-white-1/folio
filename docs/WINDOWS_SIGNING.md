갱신: 2026-12-24 09:02 KST (UTC+09:00)

# Folio Windows 코드 서명과 배포

한국에서 배포하는 경우를 기준으로 한다. 운영 주체가 개인인지 사업자인지는 미확정이다.

## 목표별 선택

| 목표 | 권장 경로 | 비용·제약 |
|---|---|---|
| 일반 사용자의 설치 시 SmartScreen 다운로드 경고 방지 | [Microsoft Store 개발자 등록](https://storedeveloper.microsoft.com/) → 앱 이름 예약 → MSIX 제출 → 인증 통과 후 Store 설치 링크 배포 | [신규 등록](https://learn.microsoft.com/en-us/windows/apps/publish/partner-center/open-a-developer-account)·[MSIX 서명](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options) 무료. 비사업 목적 개인과 사업용 계정 구분. 기존 GitHub 파일에는 적용되지 않음 |
| GitHub MSI·포터블 배포 유지, 무료 서명 | [SignPath Foundation](https://signpath.org/apply.html) | 승인 시 게시자는 **SignPath Foundation**. 프로젝트 평판·빌드 출처 심사, 릴리스별 수동 승인 |
| 비상업적 개인 프로젝트의 직접 서명 | [Certum Open Source Code Signing in the Cloud](https://shop.certum.eu/open-source-code-signing-on-simplysign.html) | 표시가 €49. 인증서에 Open Source Developer 및 개인 이름 포함. [본인 확인·본인 명의 공과금 고지서·프로젝트 관계 증빙](https://support.certum.eu/en/code-signing-required-documents/) 필요. 구매 전 한국 서류 수용 여부·유효기간 확인 |
| 한국 조직의 검증된 명의로 직접 서명 | [Azure Artifact Signing Public Trust](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) | [Basic 월 US$9.99, 서명 5,000회 포함](https://azure.microsoft.com/en-us/products/artifact-signing/). 한국 조직은 검증 신청 대상. 개인 자격은 미국·캐나다만 지원. 개인사업자 승인 여부는 별도 확인 |

Windows는 신뢰 체인이 유효한 Authenticode 서명으로 게시자를 확인한다. 제품명·MSI 제조사·SHA-256만으로는 게시자가 확인되지 않는다. [SmartScreen](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)은 파일과 게시자 평판도 평가하므로 직접 다운로드에서는 EV 서명도 첫 실행 경고 제거를 보장하지 않는다. Store에 MSI/EXE 형식으로 제출하면 설치 파일과 내부 실행 파일을 게시자가 직접 서명해야 한다.

**유럽 관련 구분** · Windows 코드 서명에 EU 법인 등록은 필요하지 않다. [SignPath 운영사](https://signpath.org/about.html)는 [오스트리아 빈](https://signpath.io/imprint)에 있다. Microsoft Store에서 사업·직업 활동으로 앱을 배포하면 [EU 디지털서비스법 관련 사업자 확인](https://learn.microsoft.com/en-us/windows/apps/publish/store-business-verification-reqs)에 D‑U‑N‑S 번호 또는 인정되는 사업 증빙과 연락처를 제출한다. 이 절차는 Partner Center에서 진행한다.

## Folio 0.2.18 현황

- [공개 릴리스](https://github.com/bryan-white-1/folio/releases/tag/v0.2.18)와 로컬 MSI·ZIP의 SHA-256 일치. Windows 서명 검사 결과 MSI와 ZIP 내부 `Folio.exe`는 `NotSigned`, `WebView2Loader.dll`은 Microsoft Corporation `Valid`.
- [저장소](https://github.com/bryan-white-1/folio)는 Apache-2.0, 공개 릴리스 18건. [GitHub API](https://api.github.com/repos/bryan-white-1/folio/releases?per_page=100) 조회 시 EXE·MSI·ZIP 합계 다운로드 171회, 별 1개. 중복·자동 다운로드가 포함될 수 있어 사용자 수로 환산하지 않는다.
- [WiX 설치 정의](../installer/Folio.wxs)는 현재 사용자용 파일 연결과 탐색기 메뉴를 등록한다. [MSIX 전환](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-prepare) 시 매니페스트의 파일 연결·메뉴, 기존 MSI와의 공존·이전, 설정·복구 경로, [WebView2 미설치 환경](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)을 검증한다.

## SignPath 신청 준비

1. [GitHub Actions 연동](https://docs.signpath.io/trusted-build-systems/github) · 현재 추적된 워크플로 없음. GitHub 호스팅 Windows 러너에서 릴리스 태그의 소스로 빌드·테스트하고 해당 산출물로 서명을 요청한다. 신청서의 빌드 선택지는 GitHub Actions와 GitLab CI/CD다.
2. [심사 조건](https://signpath.org/terms.html) · 외부 사용 후기·커뮤니티 논의·다운로드 근거를 확보한다. 엔드유저용 앱은 평판 심사를 받는다. WebView2 로더·설치 파일의 시스템 라이브러리 예외 적용 여부는 재단에 확인한다. 제3자 파일은 원본 서명을 유지한다.
3. GitHub·SignPath의 팀원 MFA, 작성·검토·승인 담당자, 외부 기여 검토, 릴리스 수동 승인 절차를 정한다. Folio 자체 파일의 제품명·버전 일치 규칙을 설정한다.
4. README와 릴리스 페이지에 **Code signing policy** 항목 또는 링크를 두고 담당자·개인정보 처리·관련 외부 서비스·재단 표기 문구를 포함한다. 심사 중에는 신청 상태와 미서명 버전을 명시하고 실제 서명본부터 제공 사실을 표시한다.

### [신청서](https://signpath.org/apply.html) 영문 초안

| 필드 | 입력안 |
|---|---|
| Project Name / Category | Folio / Productivity |
| Repository / Homepage | https://github.com/bryan-white-1/folio |
| Download | https://github.com/bryan-white-1/folio/releases/latest |
| Tagline | A lightweight Markdown editor for Windows that keeps your files local. |
| Description | Folio is an Apache-2.0 desktop editor for writing and organizing Markdown documents on Windows. Users can edit formatted content or source text, manage project folders, and export documents to Word without an account. |
| Reputation | As of 24 December 2026, GitHub reports 171 downloads across the MSI, EXE and ZIP assets of 18 public releases. This counts downloads, not unique users. Release history and asset counts are available through the GitHub Releases API. |

제출 직전 통계 갱신, 실제 외부 평가 링크 추가, 빌드 성공 이력 확인. 유지관리자 유형·이름·이메일·동의 항목은 신청자가 실제 정보로 작성한다.

## 직접 배포 시 서명 검증

1. [Build-Native.ps1](../scripts/Build-Native.ps1)에서 테스트 완료 후 ZIP 압축·MSI 생성 전에 `Folio.exe`를 SHA-256 및 RFC 3161 타임스탬프로 서명한다.
2. 서명된 실행 파일을 ZIP과 MSI에 공통 사용한다. [Build-Msi.ps1](../scripts/Build-Msi.ps1)에서 WiX 빌드 후 최종 MSI를 별도 서명한 다음 `.sha256` 및 JSON의 크기·해시를 생성한다. ZIP의 SHA-256도 최종본 기준으로 생성한다.
3. [SignTool](https://learn.microsoft.com/en-us/windows/win32/seccrypto/using-signtool-to-sign-a-file)로 MSI·설치된 EXE·압축 해제한 EXE에 각각 `signtool verify /pa /all /v <파일>`을 실행한다. 신뢰 체인·게시자·타임스탬프와 두 EXE의 SHA-256 일치를 확인한다.
4. 새 Windows 환경에서 브라우저로 다운로드해 게시자 표시와 SmartScreen 경고를 별도로 기록한다. 설치·업데이트·복구·제거 및 포터블 실행을 검증하고 새 버전으로 공개한다.
