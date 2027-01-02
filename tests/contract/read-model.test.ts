// Kontraktstest: de riktiga läsmodellerna i en migreringsbyggd engångsdatabas
// ska svara i det format som appen och e2e-testernas låtsasbackend använder.
// Beteendet prövas av pgTAP och e2e; här prövas bara formatet vid gränsen.
//
// Kräver en lokal databas från `supabase db start` och körs i CI-jobbet
// Supabase type drift. Lokalt: `bun run test:contract`.
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { z } from "zod";
import {
  personalJourneyPlaceSchema,
  personalJourneyVisitSchema,
} from "../../src/lib/matrundan/personal-journey";
import { practicalInfoSchema } from "../../src/lib/matrundan/practical-info";
import {
  groupStatePayloadSchema,
  userGroupRowSchema,
} from "../../src/lib/matrundan/read-model-schema";
import {
  CURRENT_GROUP_STATE_RPC,
  PREVIOUS_GROUP_STATE_RPC,
} from "../../src/lib/matrundan/read-model-version";

// Bara porten kan väljas; värden är alltid loopback.
const port = process.env.MATRUNDAN_CONTRACT_DB_PORT ?? "54322";
if (!/^[0-9]{2,5}$/.test(port)) throw new Error("Ange bara ett portnummer för engångsdatabasen.");

function readResponses() {
  const result = spawnSync(
    "psql",
    [
      `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`,
      "-X",
      "--no-psqlrc",
      "--quiet",
      "--set",
      `current_rpc=${CURRENT_GROUP_STATE_RPC}`,
      "--set",
      `previous_rpc=${PREVIOUS_GROUP_STATE_RPC}`,
      "-f",
      resolve(import.meta.dir, "read-model.sql"),
    ],
    { encoding: "utf8" },
  );
  if (result.status !== 0) {
    throw new Error(`Testdatan kunde inte läggas in: ${result.stderr || result.error?.message}`);
  }
  return JSON.parse(result.stdout) as Record<string, unknown[]>;
}

const responses = readResponses();

type Shape = {
  /** Fält i svaret som schemat inte känner till. */
  unknown: Set<string>;
  /** Fält i schemat som förekom med ett annat värde än null. */
  present: Set<string>;
};

function unwrap(schema: z.ZodTypeAny): z.ZodTypeAny {
  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    return unwrap(schema.unwrap());
  }
  if (schema instanceof z.ZodDefault) return unwrap(schema._def.innerType);
  if (schema instanceof z.ZodEffects) return unwrap(schema.innerType());
  return schema;
}

/** Alla fältvägar som schemat beskriver, till exempel `visits[].photo.width`. */
function schemaPaths(schema: z.ZodTypeAny, path = "", paths = new Set<string>()): Set<string> {
  const inner = unwrap(schema);
  if (inner instanceof z.ZodObject) {
    for (const [key, child] of Object.entries(inner.shape as z.ZodRawShape)) {
      const childPath = path ? `${path}.${key}` : key;
      paths.add(childPath);
      schemaPaths(child, childPath, paths);
    }
  } else if (inner instanceof z.ZodArray) {
    schemaPaths(inner.element, `${path}[]`, paths);
  } else if (inner instanceof z.ZodUnion) {
    for (const option of inner.options as z.ZodTypeAny[]) schemaPaths(option, path, paths);
  }
  return paths;
}

function walk(schema: z.ZodTypeAny, value: unknown, path: string, shape: Shape) {
  if (value === null || value === undefined) return;
  const inner = unwrap(schema);
  if (inner instanceof z.ZodUnion) {
    const option = (inner.options as z.ZodTypeAny[]).find(
      (candidate) => candidate.safeParse(value).success,
    );
    if (option) walk(option, value, path, shape);
  } else if (inner instanceof z.ZodArray && Array.isArray(value)) {
    for (const item of value) walk(inner.element, item, `${path}[]`, shape);
  } else if (inner instanceof z.ZodObject && typeof value === "object") {
    const fields = inner.shape as z.ZodRawShape;
    for (const [key, child] of Object.entries(value)) {
      const childPath = path ? `${path}.${key}` : key;
      if (!(key in fields)) {
        shape.unknown.add(childPath);
      } else if (child !== null && child !== undefined) {
        shape.present.add(childPath);
        walk(fields[key], child, childPath, shape);
      }
    }
  }
}

interface Contract {
  /** Nyckel i testdatans svar, se read-model.sql. */
  response: string;
  schema: z.ZodTypeAny;
  /** Fält som databasen skickar men som appen inte läser, med motivering. */
  unread: Record<string, string>;
  /** Fält i schemat som testdatan inte kan ge ett värde, med motivering. */
  alwaysEmpty: Record<string, string>;
}

const groupStateUnread = {
  "places[].openingHoursOverride": "Öppettiderna läses via get_group_place_practical_info_v3.",
  "places[].practicalInfoSourceUrl": "Källan läses via get_group_place_practical_info_v3.",
  "places[].practicalInfoSourceNote": "Källan läses via get_group_place_practical_info_v3.",
  "places[].practicalInfoUpdatedAt": "Ändringstiden läses via get_group_place_practical_info_v3.",
  "places[].practicalInfoUpdatedBy": "Ändringen läses via get_group_place_practical_info_v3.",
  "places[].practicalInfoUpdatedByName": "Ändringen läses via get_group_place_practical_info_v3.",
};
const groupStateAlwaysEmpty = {
  "nextStop.plannedTime": "next_stop_plans_no_time tillåter ingen tid för nästa ställe.",
};

const contracts: Contract[] = [
  {
    response: "currentGroupState",
    schema: groupStatePayloadSchema,
    unread: groupStateUnread,
    alwaysEmpty: groupStateAlwaysEmpty,
  },
  {
    response: "previousGroupState",
    schema: groupStatePayloadSchema,
    unread: groupStateUnread,
    alwaysEmpty: {
      ...groupStateAlwaysEmpty,
      "places[].symbolOverride": "Kom till i den aktuella versionen av läsmodellen.",
    },
  },
  {
    response: "userGroups",
    schema: userGroupRowSchema,
    unread: {},
    alwaysEmpty: {},
  },
  {
    response: "practicalInfo",
    schema: practicalInfoSchema,
    unread: {
      sourceUrl: "Appen visar inte källan för gruppens egna uppgifter.",
      sourceNote: "Appen visar inte källan för gruppens egna uppgifter.",
    },
    alwaysEmpty: {
      answeredQuestionIds: "Fylls i av appen efter ett svar och skickas inte av databasen.",
    },
  },
  {
    response: "personalJourneyPlaces",
    schema: personalJourneyPlaceSchema,
    unread: {},
    alwaysEmpty: {},
  },
  {
    response: "personalJourneyVisits",
    schema: personalJourneyVisitSchema,
    unread: {},
    alwaysEmpty: {
      "groups[].isFavorite": "Favoriter gäller ställen och skickas inte med besök.",
    },
  },
];

describe.each(contracts)("$response", ({ response, schema, unread, alwaysEmpty }) => {
  const items = responses[response];
  const shape: Shape = { unknown: new Set(), present: new Set() };
  for (const item of items ?? []) walk(schema, item, "", shape);

  test("testdatan ger minst ett svar", () => {
    expect(items?.length ?? 0).toBeGreaterThan(0);
  });

  test("svarar i det format som appen och låtsasbackenden använder", () => {
    const issues = (items ?? []).flatMap((item, index) => {
      const parsed = schema.safeParse(item);
      return parsed.success
        ? []
        : parsed.error.issues.map((issue) => `${index}: ${issue.path.join(".")} ${issue.message}`);
    });
    expect(issues).toEqual([]);
  });

  test("skickar inga fält som schemat inte känner till", () => {
    expect([...shape.unknown].filter((path) => !(path in unread)).sort()).toEqual([]);
  });

  test("varje fält i schemat förekommer med ett värde", () => {
    const missing = [...schemaPaths(schema)].filter(
      (path) => !shape.present.has(path) && !(path in alwaysEmpty),
    );
    expect(missing.sort()).toEqual([]);
  });

  test("undantagen gäller fortfarande", () => {
    expect(Object.keys(unread).filter((path) => !shape.unknown.has(path))).toEqual([]);
    expect(Object.keys(alwaysEmpty).filter((path) => shape.present.has(path))).toEqual([]);
  });
});
