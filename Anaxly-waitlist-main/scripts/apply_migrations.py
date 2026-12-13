#!/usr/bin/env python3
"""Apply Supabase migrations once, in order, with a ledger.

Why not `supabase db push`: this project's database is shared with the Anaxly app repo, whose
migrations already fill supabase_migrations.schema_migrations. The CLI refuses to push when the
remote ledger holds versions this repo does not have. This repo therefore keeps its own ledger in
waitlist_deploy.applied_migrations.

Usage (from Anaxly-waitlist-main):
  python3 scripts/apply_migrations.py                     # apply pending files
  python3 scripts/apply_migrations.py --dry-run           # list pending files, change nothing
  python3 scripts/apply_migrations.py --baseline-through 20261205000000
      # one time: record every file up to that version as already applied WITHOUT running it

Env: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF
"""
import argparse
import glob
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request

TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
REF = os.environ.get("SUPABASE_PROJECT_REF", "")
API = "https://api.supabase.com/v1/projects/{ref}/database/query"

LEDGER_SQL = """
create schema if not exists waitlist_deploy;
create table if not exists waitlist_deploy.applied_migrations (
  filename text primary key,
  sha256 text not null,
  baseline boolean not null default false,
  applied_at timestamptz not null default now()
);
revoke all on schema waitlist_deploy from public, anon, authenticated;
revoke all on all tables in schema waitlist_deploy from public, anon, authenticated;
"""


def run(sql):
    req = urllib.request.Request(
        API.format(ref=REF),
        data=json.dumps({"query": sql}).encode(),
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as res:
            body = res.read()
            return json.loads(body) if body else None
    except urllib.error.HTTPError as err:
        sys.exit(f"HTTP {err.code} from Supabase API: {err.read().decode(errors='replace')}")


def sha(text):
    # Normalise line endings so Windows and Linux checkouts hash identically.
    return hashlib.sha256(text.replace("\r\n", "\n").encode()).hexdigest()


def quote(value):
    return "'" + value.replace("'", "''") + "'"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--baseline-through", default="")
    args = parser.parse_args()

    if not TOKEN or not REF:
        sys.exit("SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF are required")

    files = sorted(glob.glob("supabase/migrations/*.sql"))
    if not files:
        sys.exit("No migration files found in supabase/migrations")

    run(LEDGER_SQL)
    rows = run("select filename, sha256 from waitlist_deploy.applied_migrations") or []
    applied = {r["filename"]: r["sha256"] for r in rows}

    if not applied and not args.baseline_through and not args.dry_run:
        exists_row = run("select (to_regclass('public.waitlist_orders') is not null) as exists") or []
        if exists_row and exists_row[0].get("exists"):
            sys.exit(
                "REFUSING BLIND REPLAY: waitlist_deploy.applied_migrations is empty, but public.waitlist_orders "
                "already exists. Run once with --baseline-through 20261205000000 first to mark applied history."
            )

    pending = []
    for path in files:
        name = os.path.basename(path)
        text = open(path, encoding="utf-8").read()
        digest = sha(text)
        if name in applied:
            if applied[name] != digest:
                sys.exit(
                    f"CHECKSUM MISMATCH: {name} was edited after it was applied. "
                    "Never edit an applied migration; add a new forward migration instead."
                )
            continue
        pending.append((name, text, digest))

    unknown = sorted(set(applied) - {os.path.basename(p) for p in files})
    if unknown:
        print(f"WARNING: ledger lists files missing from the repo: {', '.join(unknown)}")

    print(f"{len(files) - len(pending)} applied, {len(pending)} pending")
    for name, _, _ in pending:
        print(f"  pending: {name}")
    if args.dry_run or not pending:
        return

    for name, text, digest in pending:
        version = name.split("_", 1)[0]
        if args.baseline_through and version <= args.baseline_through:
            print(f"Baselining {name} (recorded, not executed)")
            run(
                "insert into waitlist_deploy.applied_migrations(filename, sha256, baseline) "
                f"values ({quote(name)}, {quote(digest)}, true) on conflict do nothing;"
            )
            continue
        print(f"Applying {name}...")
        # One request = one implicit transaction: the file and its ledger row commit together or not at all.
        run(
            text.rstrip().rstrip(";")
            + ";\ninsert into waitlist_deploy.applied_migrations(filename, sha256) values ("
            + f"{quote(name)}, {quote(digest)});"
        )
    print("Done")


if __name__ == "__main__":
    main()
