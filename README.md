# 막차 대합실 마일스톤 (노션 DB 연동 간트)

노션 "팀별 업무분장 (DB) › 마일스톤" DB를 10분마다 읽어서, 밤 승강장 톤의 간트 차트로 GitHub Pages에 올린다.
노션 페이지에는 그 주소를 `/임베드`로 넣는다. **DB를 고치면 최대 10분 안에 차트가 바뀐다.**

```
노션 DB ──(10분마다, GitHub Actions + sync.mjs)──▶ site/milestone.json ──▶ site/index.html (GitHub Pages) ──▶ 노션 /임베드
```

## 차트에서 되는 것
- 팀 / 담당자 필터, 막대에 마우스를 올리면 기간·담당·상태
- 막대를 누르면 해당 노션 카드가 열림 (수정은 노션에서)
- 아이디어·제안함의 **반영**·**검토 중** 카드도 묶어서 표시 (카드에 기간이 없으면 "일정 미정")
- **태스크 보드** 카드는 같은 일의 마일스톤 아래에 얇은 막대로 표시. 카드에 마감일이 없으면 마일스톤 기간을 따른다. 어느 마일스톤에 넣을지는 `task-map.json`(HUB-TASK 번호)에서 정하고, 없는 번호는 "태스크 보드" 묶음에 따로 나온다
- 주말 포함, 오늘(빨간 선), 12/11 기능 동결(금색 점선), 🏁로 시작하는 하루짜리 작업은 ◆
- 상태 점: 진행 중(주황) · 완료(초록, 막대 흐리게) · 막힘(빨강 테두리)
- 페이지를 열어 둔 상태에서도 2분마다 새 데이터 확인

## 설정 (한 번만)

### 1. 노션 통합 만들기 — 팀 워크스페이스 소유자(인경)
1. https://www.notion.so/profile/integrations → **새 통합** → 이름 `마일스톤 동기화`, 워크스페이스는 팀 워크스페이스, 유형 **내부**
2. 기능(Capabilities)은 **콘텐츠 읽기만** 체크 (쓰기·사용자 이메일 끔)
3. **내부 통합 시크릿**(`ntn_…`)을 복사 → 준혁에게 **개인 DM**으로 (채널·노션·깃허브 파일에 붙이지 않기)
4. 노션 "팀별 업무분장 (DB)" 페이지 → 오른쪽 위 `···` → **연결** → `마일스톤 동기화` 추가
5. 마일스톤 DB의 `···` → **보기 링크 복사** → 준혁에게 전달

### 2. GitHub 저장소 — 준혁
1. 새 저장소(예: `makcha-milestone`, Public)에 이 폴더 내용을 올린다
2. Settings → Secrets and variables → Actions
   - Secrets: `NOTION_TOKEN` = 1-3의 시크릿, `NOTION_DB_ID` = 1-5의 링크 그대로
   - 담당자 이름: 통합에 사용자 정보 권한이 없어서 노션은 사용자 ID만 준다. `sync.mjs`의 `DEFAULT_NAMES`에 `"사용자 ID": "짧은 이름"`을 추가한다 (Variables `NAME_MAP`으로 덮어쓸 수도 있음).
3. Settings → Pages → Source: **GitHub Actions**
4. Actions 탭 → `sync-milestone` → **Run workflow** → 끝나면 `https://<아이디>.github.io/makcha-milestone/` 확인

### 3. 노션에 넣기
팀 페이지 📊 마일스톤 아래에서 `/임베드` → 위 주소 붙여넣기 → 높이를 늘려 맞춘다.

## 주의
- Pages 주소는 공개라서 **작업 제목·담당자 이름이 공개**된다. 민감한 내용은 DB 제목에 쓰지 않기.
- 노션 DB 속성 이름은 `작업`(제목) `기간`(날짜) `팀` `담당` `상태`를 기준으로 찾는다. 이름을 바꾸면 `sync.mjs`의 후보 목록에 추가.
- 기능 동결일은 `site/index.html` 맨 위 `FREEZE` 값.
- 바로 갱신하고 싶으면 Actions에서 Run workflow.

## 로컬 미리보기
`site/milestone.json`에 예시 데이터가 들어 있다.
```bash
python3 -m http.server 8791 --directory site
```
