// 노션 "마일스톤" DB (+ "태스크" 보드, "아이디어·제안함"의 반영·검토 중 카드) → site/milestone.json
// 필요: NOTION_TOKEN (노션 통합 토큰), NOTION_DB_ID (마일스톤 DB ID 또는 링크)
// 선택: IDEA_DB_ID (아이디어·제안함 DB ID 또는 링크), NAME_MAP (사용자 ID/이름 → 짧은 이름, JSON)
import { readFile, writeFile, mkdir } from "node:fs/promises";

const TOKEN = process.env.NOTION_TOKEN;
const idOf = (s) => (s || "").replace(/-/g, "").match(/[0-9a-f]{32}/i)?.[0];
const DB = idOf(process.env.NOTION_DB_ID);
const IDEA_DB = idOf(process.env.IDEA_DB_ID || "4305d8119742815eb82bf29a02f3db1d");
const TASK_DB = idOf(process.env.TASK_DB_ID || "4305d8119742813489afc8d8e599c8ff");
const IDEA_STATUSES = ["반영", "검토 중"];   // 이 상태인 제안만 차트에 보인다

// 통합에 "사용자 정보 읽기" 권한이 없으면 노션은 이름 없이 사용자 ID만 준다 → ID로 이름을 찾는다
const DEFAULT_NAMES = {
  "7f039627-3674-4271-b355-ddb56f67d3b7": "준혁",
  "17fd872b-594c-81ec-9adc-0002fa597ca4": "민경",
  "836f4ac2-7897-4843-bb18-92639be1310c": "인경",
  "0ea24702-cb6d-4191-838b-acdd089910c5": "현호",
  "0147fb2f-43ee-4157-99b4-2fc6cb612939": "수용",
  "dade230b-6858-449e-a2ea-d78052ed6e23": "주해",
};
const NAME_MAP = { ...DEFAULT_NAMES, ...JSON.parse(process.env.NAME_MAP || "{}") };
const unknownUsers = new Set();

if (!TOKEN || !DB) {
  console.error("NOTION_TOKEN, NOTION_DB_ID 가 필요해요");
  process.exit(1);
}

async function queryAll(db) {
  const rows = [];
  let cursor;
  do {
    const res = await fetch(`https://api.notion.com/v1/databases/${db}/query`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
    });
    if (!res.ok) throw new Error(`Notion API ${res.status}: ${await res.text()}`);
    const page = await res.json();
    rows.push(...page.results);
    cursor = page.has_more ? page.next_cursor : null;
  } while (cursor);
  return rows;
}

// 속성 이름이 바뀌어도 웬만하면 찾도록 후보를 둔다
const pick = (props, names, type) => {
  for (const n of names) if (props[n] && (!type || props[n].type === type)) return props[n];
  if (type) return Object.values(props).find((p) => p.type === type);
};
const text = (p) => {
  if (!p) return "";
  switch (p.type) {
    case "title": return p.title.map((t) => t.plain_text).join("");
    case "rich_text": return p.rich_text.map((t) => t.plain_text).join("");
    case "select": return p.select?.name || "";
    case "status": return p.status?.name || "";
    case "multi_select": return p.multi_select.map((o) => o.name).join(", ");
    default: return "";
  }
};
const person = (u) => {
  const n = NAME_MAP[u.id] || NAME_MAP[u.name] || u.name;
  if (!n) unknownUsers.add(u.id);
  return n || "?";
};
const owners = (p) => {
  if (!p) return [];
  if (p.type === "people") return p.people.map(person);
  return text(p).split(/[,·]/).map((s) => s.trim()).filter(Boolean).map((n) => NAME_MAP[n] || n);
};
const allPeople = (props) => {
  const seen = new Set(), out = [];
  for (const p of Object.values(props)) if (p.type === "people") for (const u of p.people) if (!seen.has(u.id)) { seen.add(u.id); out.push(person(u)); }
  return out;
};
const dateOf = (props) => pick(props, ["기간", "일정", "마감일", "날짜"], "date")?.date;

// 1) 마일스톤
const items = (await queryAll(DB)).map((r) => {
  const p = r.properties, date = dateOf(p);
  return {
    id: r.id,
    url: r.url,
    title: text(pick(p, [], "title")),
    start: date?.start?.slice(0, 10) || null,
    end: date?.end?.slice(0, 10) || null,
    team: text(pick(p, ["팀", "파트"])),
    owners: owners(pick(p, ["담당", "담당자"])),
    status: text(pick(p, ["상태"])),
  };
});

// 2) 아이디어·제안함에서 "반영"·"검토 중"만
const ideaStatus = (props) => Object.values(props)
  .filter((p) => p.type === "status" || p.type === "select")
  .map(text).find((s) => IDEA_STATUSES.includes(s));
let ideas = [];
if (IDEA_DB) {
  try {
    ideas = (await queryAll(IDEA_DB))
      .filter((r) => ideaStatus(r.properties))
      .map((r) => {
        const p = r.properties, date = dateOf(p), status = ideaStatus(p);
        const tags = Object.values(p).filter((x) => x.type === "multi_select" || (x.type === "select" && text(x) !== status)).map(text).join(", ");
        return {
          id: r.id,
          url: r.url,
          title: text(pick(p, [], "title")),
          start: date?.start?.slice(0, 10) || null,
          end: date?.end?.slice(0, 10) || null,
          tags,
          part: text(pick(p, ["대상 파트"])) || null,
          owners: allPeople(p),
          status,
        };
      });
  } catch (e) {
    // 통합이 제안함 페이지에 연결되지 않았으면 404 → 마일스톤만 내보낸다
    console.warn("아이디어·제안함을 못 읽었어요 (통합 연결 확인):", e.message.slice(0, 120));
  }
}

// 3) 태스크 보드. task-map.json 이 HUB-TASK 번호를 상위 마일스톤에 이어 준다.
//    마감일이 없으면 상위 마일스톤의 기간을 물려받고(inherited), 둘 다 없으면 일정 미정.
let tasks = [];
if (TASK_DB) {
  try {
    const map = JSON.parse(await readFile(new URL("./task-map.json", import.meta.url), "utf8"));
    const parentOf = {};
    for (const [id, nums] of Object.entries(map.parents)) for (const n of nums) parentOf[n] = id;
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    tasks = (await queryAll(TASK_DB)).map((r) => {
      const p = r.properties, date = dateOf(p);
      const num = Object.values(p).find((x) => x.type === "unique_id")?.unique_id?.number ?? null;
      const ms = byId[parentOf[num]];
      let start = date?.start?.slice(0, 10) || null, end = date?.end?.slice(0, 10) || null;
      const inherited = !start && !!ms?.start;
      if (inherited) { start = ms.start; end = ms.end; }
      return {
        id: r.id,
        url: r.url,
        num,
        title: text(pick(p, [], "title")),
        start, end, inherited,
        parent: ms?.id || null,
        team: text(pick(p, ["파트", "팀"])),
        owners: owners(pick(p, ["담당자", "담당"])),
        status: text(pick(p, ["상태"])),
      };
    }).filter((t) => t.title && !map.skip.includes(t.num)).sort((a, b) => (a.num ?? 1e9) - (b.num ?? 1e9));
  } catch (e) {
    console.warn("태스크 보드를 못 읽었어요 (통합 연결 확인):", e.message.slice(0, 120));
  }
}

await mkdir("site", { recursive: true });
await writeFile("site/milestone.json", JSON.stringify({ updated: new Date().toISOString(), items, tasks, ideas }, null, 1));
console.log(`작업 ${items.length}개, 태스크 ${tasks.length}개, 제안 ${ideas.length}개 (${IDEA_STATUSES.map((s) => `${s} ${ideas.filter((i) => i.status === s).length}`).join(", ")}) → site/milestone.json`);
if (unknownUsers.size) console.log("이름을 모르는 사용자 ID (DEFAULT_NAMES 에 추가):", [...unknownUsers].join(", "));
