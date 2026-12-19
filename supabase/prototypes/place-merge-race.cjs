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
const connect = (database) =>
  new Client({ host: "127.0.0.1", database, statement_timeout: 8000 });
const oldId = "15820000-0000-4000-8000-000000000001";
const target = "15820000-0000-4000-8000-000000000002";
const actor = "15800000-0000-4000-8000-000000000001";

async function race(merge, writer, isolation, expected) {
  await merge.query("BEGIN");
  await merge.query(
    "INSERT INTO private.prototype_place_redirects VALUES ($1,$2)",
    [oldId, target],
  );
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
  await merge.query(
    "DELETE FROM private.prototype_place_redirects WHERE from_id=$1",
    [oldId],
  );
  console.log(isolation, expected);
}

async function main() {
  const sql = readFileSync(__dirname + "/place-merge-integrity.sql", "utf8");
  const end = sql.indexOf("-- End of the two-session fixture.");
  assert(end > 0);
  const admin = connect("postgres");
  await admin.connect();
  try {
    await admin.query(
      "CREATE DATABASE " + copy + ' TEMPLATE "' + template + '"',
    );
    const merge = connect(copy);
    const writer = connect(copy);
    try {
      await merge.connect();
      await writer.connect();
      const results = await merge.query(sql.slice(0, end) + "\nCOMMIT;");
      for (const result of results) {
        for (const row of result.rows)
          assert.doesNotMatch(String(Object.values(row)[0]), /^not ok/);
      }
      await merge.query(
        "DELETE FROM private.prototype_place_redirects WHERE from_id=$1",
        [oldId],
      );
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

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
