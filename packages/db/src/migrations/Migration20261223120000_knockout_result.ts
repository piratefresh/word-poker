import { Migration } from "@mikro-orm/migrations";

/**
 * A Knockout's final place and prize per human (§41, STO-1320/1324), keyed like history: by the
 * room's session. A player who left mid-game has no hand after leaving, so the result can't ride
 * on a hand record; history reads join it in instead.
 */
export class Migration20261223120000_knockout_result extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table knockout_result (
        session_id uuid not null,
        user_id text not null,
        place smallint not null check (place between 1 and 4),
        prize integer not null check (prize >= 0),
        primary key (session_id, user_id)
      );
    `);
  }

  override async down(): Promise<void> {
    this.addSql("drop table if exists knockout_result;");
  }
}
