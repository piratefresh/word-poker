import { Migration } from "@mikro-orm/migrations";

export class Migration20261221013500_hosted_tables extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table hosted_table (
        id uuid primary key default gen_random_uuid(),
        name text not null check (length(trim(name)) between 1 and 32),
        starts_at timestamptz not null,
        buy_in integer not null check (buy_in in (100, 250, 500, 1000, 2500)),
        deal text not null check (deal in ('off', 'choose3')),
        visibility text not null check (visibility in ('public', 'private')),
        house boolean not null default false,
        host_id text references "user"(id) on delete set null,
        invite_code text not null unique,
        status text not null default 'scheduled' check (status in ('scheduled', 'open', 'done', 'cancelled')),
        room_id text unique,
        opening_key uuid unique,
        claimed_at timestamptz,
        last_seen_at timestamptz,
        played boolean not null default false,
        joinable boolean not null default false,
        reminded_at timestamptz,
        check (not house or (host_id is null and visibility = 'public'))
      );
    `);
    this.addSql("create index hosted_table_start on hosted_table (status, starts_at);");
    this.addSql(`
      create table hosted_table_signup (
        table_id uuid not null references hosted_table(id) on delete cascade,
        user_id text not null references "user"(id) on delete cascade,
        interested boolean not null default false,
        version integer not null default 0,
        seat smallint check (seat between 0 and 3),
        buy_in_id uuid unique references wallet_event(id),
        checked_in_at timestamptz,
        primary key (table_id, user_id),
        unique (table_id, seat),
        check ((seat is null) = (buy_in_id is null)),
        check (checked_in_at is null or seat is not null)
      );
    `);
    this.addSql("create index hosted_table_signup_player on hosted_table_signup (user_id);");
    // One row per human payment or original virtual stack. A seat may change hands, a ref never does.
    this.addSql(`
      create table hosted_table_stack (
        table_id uuid not null references hosted_table(id) on delete cascade,
        ref text not null,
        user_id text references "user"(id) on delete cascade,
        seat smallint check (seat between 0 and 3),
        amount integer not null check (amount >= 0),
        released boolean not null default false,
        primary key (table_id, ref),
        check (seat is not null or user_id is not null),
        check ((user_id is null) = (ref like 'cpu:%'))
      );
    `);
    this.addSql("create unique index hosted_active_seat on hosted_table_stack (table_id, seat) where not released;");
    this.addSql("create index hosted_room_heartbeat on hosted_table (last_seen_at) where status = 'open';");
    this.addSql(`alter table "user" add column if not exists "notifyHostedTables" boolean not null default true;`);
  }

  override async down(): Promise<void> {
    this.addSql("drop table if exists hosted_table_stack;");
    this.addSql(`alter table "user" drop column if exists "notifyHostedTables";`);
    this.addSql("drop table if exists hosted_table_signup;");
    this.addSql("drop table if exists hosted_table;");
  }
}
