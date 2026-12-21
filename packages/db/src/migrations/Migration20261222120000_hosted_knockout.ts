import { Migration } from "@mikro-orm/migrations";

/** A hosted table is cash or a Knockout Sit & Go; only a Knockout carries a prize split (STO-1312). */
export class Migration20261222120000_hosted_knockout extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      alter table hosted_table
        add column format text not null default 'cash' check (format in ('cash', 'knockout')),
        add column split smallint[] not null default '{}',
        add constraint hosted_table_split check ((format = 'knockout') = (cardinality(split) > 0));
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`
      alter table hosted_table
        drop constraint if exists hosted_table_split,
        drop column if exists split,
        drop column if exists format;
    `);
  }
}
