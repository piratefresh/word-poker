import { Migration } from "@mikro-orm/migrations";

export class Migration20261221032400_hosted_reminder extends Migration {
  override async up(): Promise<void> {
    // NULL follows interest or a paid seat. Existing players keep their automatic reminder.
    this.addSql("alter table hosted_table_signup add column reminder boolean;");
  }

  override async down(): Promise<void> {
    this.addSql("alter table hosted_table_signup drop column reminder;");
  }
}
