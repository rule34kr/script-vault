<div align="center">

<img src="assets/banner.png" alt="Script Vault — Personal Userscript Collection" width="100%">

<br>

[![Userscripts](https://img.shields.io/badge/collection-userscripts-2563eb?style=for-the-badge&logo=tampermonkey&logoColor=white)](scripts/)
[![License](https://img.shields.io/badge/license-MIT-64748b?style=for-the-badge)](LICENSE)
[![GitHub](https://img.shields.io/badge/source-GitHub-181717?style=for-the-badge&logo=github)](https://github.com/rule34kr/script-vault)

**개인적으로 제작하고 관리하는 유저스크립트 컬렉션입니다.**  
브라우저에서 반복적인 작업을 개선하고, 자주 사용하는 기능을 확장하는 스크립트를 제공합니다.

[스크립트 목록](#-scripts) · [설치 방법](#-installation) · [업데이트](#-updates) · [요구 사항](#-requirements)

</div>

---

<h2><img src="assets/icons/scripts.svg" width="22" height="22" align="absmiddle" alt=""> Scripts</h2>

<table>
<tr>
<td>

<details>
<summary>
<img src="assets/icons/steam.png" width="32" height="32" alt="Steam" align="absmiddle">
<strong> Steam Bokdol Enhancer</strong>
&nbsp; <img src="https://img.shields.io/badge/v5.64-2563eb?style=flat-square" alt="Version 5.64" align="absmiddle">
</summary>

<p>Steam 상점과 찜 목록에 게임 관리 기능을 추가하는 유저스크립트입니다. 게임을 표시해 별도의 라이브러리에서 관리하고, 게임 정보와 이미지·영상 미리보기를 한곳에서 확인할 수 있습니다.</p>

<div align="center">

[![Install](https://img.shields.io/badge/Install-ScriptCat-16a34a?style=for-the-badge&logo=tampermonkey&logoColor=white)](https://raw.githubusercontent.com/rule34kr/script-vault/main/scripts/steam-bokdol-enhancer.user.js)
[![View source](https://img.shields.io/badge/View-Source-2563eb?style=for-the-badge&logo=github)](scripts/steam-bokdol-enhancer.user.js)
[![Version history](https://img.shields.io/badge/Version-History-64748b?style=for-the-badge&logo=git)](https://github.com/rule34kr/script-vault/commits/main/scripts/steam-bokdol-enhancer.user.js)

</div>

<h3>Features</h3>

<details>
<summary><strong>게임 하이라이트 및 복돌 게임 라이브러리</strong></summary>
<p>Steam 상점의 게임을 직접 표시하거나 해제하고, 표시한 게임을 전용 라이브러리에서 관리합니다. 게임 카드에는 식별하기 쉬운 정보가 표시되며, 각 게임의 사용자 지정 이름과 등록일을 별도로 관리할 수 있습니다.</p>
<ul>
<li>게임을 복돌 게임 목록에 추가하거나 목록에서 해제</li>
<li>카드에 표시되는 게임 이름을 사용자 지정 이름으로 변경</li>
<li>등록일을 수정하고 등록일 기준으로 정렬</li>
<li>카드의 복돌·정돌 상태를 관리</li>
<li>Steam 상점의 게임 페이지와 연결되는 게임 카드 제공</li>
</ul>
</details>

<details>
<summary><strong>검색, 정렬 및 필터</strong></summary>
<p>게임이 많아져도 원하는 항목을 빠르게 찾을 수 있도록 라이브러리 탐색 기능을 제공합니다. 검색어와 여러 필터를 조합해 목록을 좁히고, 선호하는 기준으로 정렬할 수 있습니다.</p>
<ul>
<li>게임 이름을 이용한 검색</li>
<li>가격 및 장르 등 게임 속성에 따른 필터링</li>
<li>정렬 기준과 표시 설정 저장</li>
<li>Steam 태그 선택을 통한 세부 분류</li>
<li>프랜차이즈별 그룹화로 관련 게임을 함께 탐색</li>
</ul>
</details>

<details>
<summary><strong>Steam 게임 정보 및 이미지</strong></summary>
<p>Steam Web API와 상점 정보를 이용해 게임 카드에 필요한 메타데이터를 가져옵니다. 이미지 로딩은 중복 요청을 줄이고, 실패한 이미지에 대한 대체 경로를 처리하도록 구성되어 있습니다.</p>
<ul>
<li>게임 가격과 평가 정보 표시</li>
<li>게임 이미지, 출시일, 개발사 및 지원 플랫폼 정보</li>
<li>Steam 태그와 관련 메타데이터 표시</li>
<li>이미지 로딩 실패 시 대체 이미지 경로 처리</li>
<li>반복되는 메타데이터 요청의 중복 실행 방지</li>
</ul>
</details>

<details>
<summary><strong>Steam 찜 목록 및 영상 미리보기</strong></summary>
<p>Steam 찜 목록을 카드 형태로 표시해 게임 정보를 편리하게 확인할 수 있습니다. 지원되는 게임은 카드에 마우스를 올렸을 때 영상 미리보기를 재생하며, 찜 해제와 목록 갱신도 지원합니다.</p>
<ul>
<li>찜 목록 게임 카드 생성 및 갱신</li>
<li>Steam 기본 검색 결과와 카드 그리드 동기화</li>
<li>Steam 검색으로 숨겨진 항목은 상위 컨테이너의 표시 상태까지 확인해 그리드에서도 제외</li>
<li>검색어 입력 및 한글 IME 조합 중 검색 결과 갱신</li>
<li>검색어 삭제 시 전체 찜 목록 복원</li>
<li>카드에서 찜 해제 동작 및 게임별 영상 호버 미리보기</li>
<li>페이지 변경 및 목록 갱신 감지</li>
</ul>
</details>

<details>
<summary><strong>백업 및 복원</strong></summary>
<p>게임 목록과 설정을 보존할 수 있도록 로컬 및 클라우드 백업 기능을 제공합니다. 수동 백업뿐 아니라 자동 백업도 지원하며, 기존 백업 데이터를 다시 불러올 수 있습니다.</p>
<ul>
<li>로컬 JSON 파일로 데이터 내보내기 및 가져오기</li>
<li>연결된 클라우드 저장소에 백업 업로드</li>
<li>클라우드 백업 목록 확인 및 복원</li>
<li>자동 백업과 마지막 백업 시각 관리</li>
<li>기존 백업 데이터 구조와 호환되는 복원 처리</li>
</ul>
</details>

<details>
<summary><strong>설정 및 데이터 관리</strong></summary>
<p>라이브러리 표시 방식과 데이터 관리에 필요한 설정을 조정할 수 있습니다. 설정과 게임별 정보는 유저스크립트 관리자의 저장 공간에 보관되어 브라우저에서 계속 사용할 수 있습니다.</p>
<ul>
<li>라이브러리 정렬 및 표시 설정</li>
<li>Steam Web API 키 설정</li>
<li>게임 메타데이터 및 사용자 지정 정보 저장</li>
<li>백업·복원 기능과 연동되는 데이터 관리</li>
</ul>
</details>

</details>

</td>
</tr>
</table>

---

<h2><img src="assets/icons/installation.svg" width="22" height="22" align="absmiddle" alt=""> Installation</h2>

1. 브라우저에 [ScriptCat](https://scriptcat.org/) 또는 호환되는 유저스크립트 관리자를 설치합니다.
2. 위 **Install** 버튼을 누릅니다.
3. 유저스크립트 관리자에서 설치를 확인합니다.
4. Steam 상점을 새로고침합니다.

> 다른 유저스크립트 관리자에서도 배포 URL을 직접 열어 설치할 수 있습니다.

<h2><img src="assets/icons/updates.svg" width="22" height="22" align="absmiddle" alt=""> Updates</h2>

스크립트에는 `@updateURL` 및 `@downloadURL`이 설정되어 있습니다. 유저스크립트 관리자의 업데이트 확인 기능을 사용하면 최신 배포본을 받을 수 있습니다.

- [최신 스크립트 다운로드](https://raw.githubusercontent.com/rule34kr/script-vault/main/scripts/steam-bokdol-enhancer.user.js)
- [버전별 변경 이력](https://github.com/rule34kr/script-vault/commits/main/scripts/steam-bokdol-enhancer.user.js)

<h2><img src="assets/icons/requirements.svg" width="22" height="22" align="absmiddle" alt=""> Requirements</h2>

- Chromium 기반 브라우저 또는 유저스크립트 관리자가 지원되는 브라우저
- [ScriptCat](https://scriptcat.org/) 또는 호환되는 유저스크립트 관리자
- Steam Web API 기능을 사용하려면 [Steam Web API Key](https://steamcommunity.com/dev)가 필요합니다.

<h2><img src="assets/icons/privacy.svg" width="22" height="22" align="absmiddle" alt=""> Data &amp; Privacy</h2>

- 설정과 게임 데이터는 유저스크립트 관리자의 저장 공간에 보관됩니다.
- 클라우드 백업 기능을 사용할 때는 사용자가 연결한 저장소로 백업 데이터가 전송됩니다.
- 스크립트 제거 또는 브라우저·관리자 데이터 초기화 전에는 필요한 데이터를 백업하세요.

<h2><img src="assets/icons/license.svg" width="22" height="22" align="absmiddle" alt=""> License</h2>

각 스크립트의 라이선스와 사용 조건은 해당 파일의 UserScript 메타데이터 및 코드에 따릅니다. 별도 명시가 없는 경우 저장소 전체에 동일한 라이선스가 적용된다고 간주하지 마세요.

---

<div align="center">

**Script Vault** · Built for a better browsing experience.

</div>
