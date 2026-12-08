import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const STORE_NAME = "sanguo-deck";
const DECK_KEY = "cards";

type Skill = { name: string; desc: string };
type DeepMode = {
  options?: Skill[];
  selected?: number | "custom";
  custom?: Skill;
  confirmed?: boolean;
  publishedSkill?: Skill;
  justUpdated?: boolean;
  editingOptions?: boolean;
  [key: string]: unknown;
};
type CardRecord = {
  id: string;
  name: string;
  deep?: DeepMode;
  [key: string]: unknown;
};

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return "{" + keys.map(k => JSON.stringify(k) + ":" + stableStringify((value as Record<string, unknown>)[k])).join(",") + "}";
}

function makeEtag(payload: string): string {
  return `"${createHash("sha256").update(payload).digest("hex")}"`;
}

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  const text = JSON.stringify(body);
  return new Response(text, {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function readSeedCards(): CardRecord[] {
  const filePath = resolve(process.cwd(), "data/cards.json");
  return JSON.parse(readFileSync(filePath, "utf8")) as CardRecord[];
}

async function loadDeck(store: ReturnType<typeof getStore>): Promise<CardRecord[]> {
  const existing = (await store.get(DECK_KEY, { type: "json", consistency: "strong" })) as CardRecord[] | null;
  if (Array.isArray(existing) && existing.length > 0) return existing;

  const seed = readSeedCards();
  await store.setJSON(DECK_KEY, seed);
  return seed;
}

function updateSkill(records: CardRecord[], edit: Record<string, unknown>): [number, Record<string, unknown>] {
  const card = records.find(row => row.id === edit.id);
  if (!card || !card.deep) return [404, { error: "角色不存在" }];

  const mode = card.deep;
  if (edit.expected !== undefined && stableStringify(edit.expected) !== stableStringify(mode)) {
    return [409, { card }];
  }

  const selected = edit.selected;
  const custom = edit.custom as Record<string, unknown> | undefined;
  const validChoice = selected === "custom" || (typeof selected === "number" && Number.isInteger(selected) && [0, 1, 2].includes(selected));
  const validCustom =
    Boolean(custom) &&
    typeof custom === "object" &&
    typeof custom?.name === "string" &&
    typeof custom?.desc === "string";

  if (!validChoice || !validCustom) {
    return [400, { error: "无效的技能设置" }];
  }

  const clean: Skill = {
    name: (custom!.name as string).trim(),
    desc: (custom!.desc as string).trim(),
  };
  const skill = selected === "custom" ? clean : (Array.isArray(mode.options) ? mode.options[selected as number] : undefined);
  if (!skill || typeof skill.name !== "string" || typeof skill.desc !== "string" || !skill.name.trim() || !skill.desc.trim()) {
    return [400, { error: "请填写技能名称和说明" }];
  }

  Object.assign(mode, {
    selected,
    custom: clean,
    confirmed: true,
    publishedSkill: { name: skill.name.trim(), desc: skill.desc.trim() },
    justUpdated: false,
    editingOptions: false,
  });

  return [200, { card }];
}

export default async (req: Request, _context: Context): Promise<Response> => {
  const store = getStore({ name: STORE_NAME, consistency: "strong" });

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  if (req.method === "GET") {
    const records = await loadDeck(store);
    const body = JSON.stringify(records);
    const etag = makeEtag(body);
    if (req.headers.get("if-none-match") === etag) {
      return new Response(null, {
        status: 304,
        headers: { ETag: etag, "Cache-Control": "no-store" },
      });
    }
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ETag: etag,
      },
    });
  }

  if (req.method === "POST") {
    const origin = req.headers.get("origin");
    const requestOrigin = new URL(req.url).origin;
    if (origin && origin !== requestOrigin) {
      return jsonResponse({ error: "请从本服务的设置页保存" }, 403);
    }

    const expectedPasscode = Netlify.env.get("ADMIN_PASSCODE") || "131070";
    const providedPasscode = req.headers.get("x-admin-passcode") || "";
    if (providedPasscode !== expectedPasscode) {
      return jsonResponse({ error: "后台密码验证失败，请刷新页面重新登录" }, 403);
    }

    let parsed: unknown;
    try {
      parsed = await req.json();
    } catch {
      return jsonResponse({ error: "无效的 JSON 请求" }, 400);
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonResponse({ error: "无效的牌组数据" }, 400);
    }

    const records = await loadDeck(store);
    const [status, result] = updateSkill(records, parsed as Record<string, unknown>);
    if (status === 200) {
      await store.setJSON(DECK_KEY, records);
      const etag = makeEtag(JSON.stringify(records));
      return jsonResponse(result, 200, { ETag: etag });
    }
    return jsonResponse(result, status);
  }

  return jsonResponse({ error: "Method Not Allowed" }, 405);
};

export const config: Config = {
  path: "/api/cards",
  method: ["GET", "POST", "OPTIONS"],
};
