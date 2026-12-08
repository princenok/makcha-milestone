// 노션 "마일스톤" DB → site/milestone.json
// 필요: NOTION_TOKEN (노션 통합 토큰), NOTION_DB_ID (DB ID)
// 선택: NAME_MAP (노션 사용자 이름 → 짧은 이름, JSON. 예: {"Jun Hyouk Jang":"준혁"})
import { writeFile, mkdir } from "node:fs/promises";

const TOKEN = process.env.NOTION_TOKEN;
const DB = (process.env.NOTION_DB_ID || "").replace(/-/g, "").match(/[0-9a-f]{32}/i)?.[0];
// 통합에 "사용자 정보 읽기" 권한이 없으면 노션은 이름 없이 사용자 ID만 준다 → ID로 이름을 찾는다
const DEFAULT_NAMES = {
  "7f039627-3674-4271-b355-ddb56f67d3b7": "준혁",
  "17fd872b-594c-81ec-9adc-0002fa597ca4": "민경",
  "836f4ac2-7897-4843-bb18-92639be1310c": "인경",
  "0ea24702-cb6d-4191-838b-acdd089910c5": "현호",
};
const NAME_MAP = { ...DEFAULT_NAMES, ...JSON.parse(process.env.NAME_MAP || "{}") };
if (!TOKEN || !DB) {
  console.error("NOTION_TOKEN, NOTION_DB_ID 가 필요해요");
  process.exit(1);
}

async function query(cursor) {
  const res = await fetch(`https://api.notion.com/v1/databases/${DB}/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Notion-Version": "2022-06-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
  });
  if (!res.ok) throw new Error(`Notion API ${res.status}: ${await res.text()}`);
  return res.json();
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
const owners = (p) => {
  if (!p) return [];
  if (p.type === "people") return p.people.map((u) => NAME_MAP[u.id] || NAME_MAP[u.name] || u.name || "?").filter(Boolean);
  return text(p).split(/[,·]/).map((s) => s.trim()).filter(Boolean).map((n) => NAME_MAP[n] || n);
};

const items = [];
let cursor;
do {
  const page = await query(cursor);
  for (const r of page.results) {
    const p = r.properties;
    const date = pick(p, ["기간", "일정", "마감일"], "date")?.date;
    items.push({
      id: r.id,
      url: r.url,
      title: text(pick(p, [], "title")),
      start: date?.start?.slice(0, 10) || null,
      end: date?.end?.slice(0, 10) || null,
      team: text(pick(p, ["팀", "파트"])),
      owners: owners(pick(p, ["담당", "담당자"])),
      status: text(pick(p, ["상태"])),
    });
  }
  cursor = page.has_more ? page.next_cursor : null;
} while (cursor);

await mkdir("site", { recursive: true });
await writeFile("site/milestone.json", JSON.stringify({ updated: new Date().toISOString(), items }, null, 1));
console.log(`작업 ${items.length}개 → site/milestone.json`);
