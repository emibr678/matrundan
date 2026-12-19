// Disposable local PostgreSQL only. Requires node-postgres (pg) and a clean,
// migrated local template database with pgTAP available and no active sessions.
// PGPORT=... PGUSER=... node place-merge-race.cjs local_template
// Commit fixtures only into a new private copy, never into the template.
const { Client } = require("pg");
const { readFileSync } = require("node:fs");
const { randomUUID } = require("node:crypto");
const { strict: assert } = require("node:assert");

const template = process.argv[2];
assert.match(template ?? "", /^[a-z][a-z0-9_]{0,62}$/);
const copy = "prototype_158_" + randomUUID().replaceAll("-", "");
const connect = (database) => new Client({ host: "127.0.0.1", database, statement_timeout: 8000 });
const oldId = "15820000-0000-4000-8000-000000000001";
const target = "15820000-0000-4000-8000-000000000002";
const actor = "15800000-0000-4000-8000-000000000001";

async function race(merge, writer, isolation, expected) {
  await merge.query("BEGIN");
  await merge.query("INSERT INTO private.prototype_place_redirects VALUES ($1,$2)", [
    oldId,
    target,
  ]);
  await writer.query("BEGIN ISOLATION LEVEL " + isolation);
  const write = writer
    .query(
      "INSERT INTO public.visits(place_id,visited_on,meal_type,created_by) VALUES ($1,current_date,'fika',$2)",
      [oldId, actor],
    )
    .then(
      () => "accepted",
      (error) => (error.code === "P0001" ? error.message : error.code),
    );
  await blockedByMerge(merge, writer);
  await merge.query("COMMIT");
  assert.equal(await write, expected);
  await writer.query("ROLLBACK");
  const { rows } = await merge.query(
    "SELECT place_id FROM public.visits WHERE place_id IN ($1,$2)",
    [oldId, target],
  );
  assert.deepEqual(
    rows.map((row) => row.place_id),
    [target, target, target],
  );
  await merge.query("DELETE FROM private.prototype_place_redirects WHERE from_id=$1", [oldId]);
  console.log(isolation, expected);
}

async function blockedByMerge(merge, writer) {
  // Observe real lock contention. A write issued after commit is not a race.
  const deadline = Date.now() + 4000;
  for (;;) {
    const { rows } = await merge.query(
      "SELECT pg_backend_pid() = ANY(pg_blocking_pids($1)) AS blocked",
      [writer.processID],
    );
    if (rows[0].blocked) break;
    assert(Date.now() < deadline, "writer never blocked behind merge");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

// update_visit_v1 locks the visit before its UPDATE reaches the statement
// guard. The merge must yield instead of waiting for that row in reverse.
async function editFirst(merge, writer) {
  await writer.query("SET ROLE authenticated");
  await writer.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [actor]);
  await merge.query("BEGIN; SELECT private.lock_place_identity_v1()");
  const edit = writer
    .query("SELECT public.update_visit_v1($1,$2,'2026-09-01','fika',$3::uuid[])", [
      "15810000-0000-4000-8000-000000000001",
      "15830000-0000-4000-8000-000000000001",
      [actor, "15800000-0000-4000-8000-000000000002"],
    ])
    .then(
      () => "ok",
      (e) => e.code,
    );
  await blockedByMerge(merge, writer);
  await assert.rejects(
    merge.query("SELECT id FROM public.visits WHERE place_id=$1 ORDER BY id FOR UPDATE NOWAIT", [
      target,
    ]),
    { code: "55P03" },
  );
  await merge.query("ROLLBACK");
  assert.equal(await edit, "ok");
  await writer.query("RESET ROLE");
  console.log("concurrent edit completed, merge yielded");
}

async function compete(merge, writer, from, to, expected) {
  await merge.query("BEGIN");
  const insert = "INSERT INTO private.prototype_place_redirects VALUES ($1,$2)";
  await merge.query(insert, [oldId, target]);
  const attempt = writer.query(insert, [from, to]).then(
    () => "accepted",
    (e) => (e.code === "P0001" ? e.message : e.code),
  );
  await blockedByMerge(merge, writer);
  await merge.query("COMMIT");
  assert.equal(await attempt, expected);
  const { rows } = await merge.query("SELECT from_id,to_id FROM private.prototype_place_redirects");
  assert.deepEqual(rows, [{ from_id: oldId, to_id: target }]);
  await merge.query("DELETE FROM private.prototype_place_redirects WHERE from_id=$1", [oldId]);
  console.log("competing redirect", expected);
}

async function realTransaction(merge, writer) {
  const source = readFileSync(__dirname + "/place-merge-transaction.sql", "utf8");
  const end = source.indexOf("-- End of the real two-session fixture.");
  assert(end > 0);
  const results = await merge.query(source.slice(0, end) + "\nCOMMIT;");
  for (const result of results)
    for (const row of result.rows) assert.doesNotMatch(String(Object.values(row)[0]), /^not ok/);
  const {
    rows: [{ card, verified }],
  } = await merge.query("SELECT card,pg_temp.verified_fixture() verified FROM proposal");
  const run = "SELECT public.complete_place_merge_v1($1,$2,$3,$4,$5) AS result";
  const args = [
    actor,
    "15810000-0000-4000-8000-000000000001",
    card.reviewId,
    card.version,
    verified,
  ];
  const status = async (client) => (await client.query(run, args)).rows[0].result.status;
  await writer.query("BEGIN");
  await writer.query("SELECT id FROM public.visits WHERE place_id=$1 FOR UPDATE", [oldId]);
  assert.equal(await status(merge), "stale");
  await writer.query("ROLLBACK");
  assert.equal((await merge.query("SELECT count(*) FROM private.place_merges")).rows[0].count, "0");
  await merge.query("BEGIN");
  assert.equal(await status(merge), "merged");
  const retry = status(writer).catch((e) => e.code);
  await blockedByMerge(merge, writer);
  await merge.query("COMMIT");
  assert.equal(await retry, "already_merged");
  assert.equal((await merge.query("SELECT count(*) FROM private.place_merges")).rows[0].count, "1");
  assert.equal(
    (await merge.query("SELECT count(*) FROM public.visits WHERE place_id=$1", [target])).rows[0]
      .count,
    "2",
  );
  console.log("real RPC defers to editor and deduplicates concurrent confirmation");
}

async function runCopy(useRealRpc) {
  const sql = readFileSync(__dirname + "/place-merge-integrity.sql", "utf8");
  const end = sql.indexOf("-- End of the two-session fixture.");
  assert(end > 0);
  const admin = connect("postgres");
  await admin.connect();
  try {
    await admin.query("CREATE DATABASE " + copy + ' TEMPLATE "' + template + '"');
    const merge = connect(copy);
    const writer = connect(copy);
    try {
      await merge.connect();
      await writer.connect();
      if (useRealRpc) return await realTransaction(merge, writer);
      const results = await merge.query(sql.slice(0, end) + "\nCOMMIT;");
      for (const result of results) {
        for (const row of result.rows)
          assert.doesNotMatch(String(Object.values(row)[0]), /^not ok/);
      }
      await merge.query("DELETE FROM private.prototype_place_redirects WHERE from_id=$1", [oldId]);
      await editFirst(merge, writer);
      await compete(merge, writer, target, oldId, "PLACE_IDENTITY_CYCLE");
      await writer.query(
        "INSERT INTO public.places(id,name,category,added_by) VALUES ($1,'Other','café',$2)",
        ["15820000-0000-4000-8000-000000000003", actor],
      );
      await compete(merge, writer, oldId, "15820000-0000-4000-8000-000000000003", "23505");
      await race(merge, writer, "READ COMMITTED", "PLACE_IDENTITY_RETIRED");
      await race(merge, writer, "REPEATABLE READ", "40001");
      await race(merge, writer, "SERIALIZABLE", "40001");
    } finally {
      await Promise.all([merge.end(), writer.end()]);
      await admin.query("DROP DATABASE " + copy);
    }
  } finally {
    await admin.end();
  }
}

runCopy(false)
  .then(() => runCopy(true))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
