/**
 * index.ts — the migration list (STO-379, spec §6).
 *
 * `mikro-orm.config.ts` finds migrations by glob rather than through this barrel, because the
 * Migrator resolves them from `migrations.path`/`pathTs` and that is the form whose ordering
 * (file name, hence timestamp) is visible. This export is the same list in the form
 * `migrations.migrationsList` accepts, so a caller that would rather pass them explicitly
 * (a test, or a build with no readable source tree) does not have to re-type them.
 *
 * The glob is deliberately narrower than the `!(*.d).{js,ts}` default: it matches `Migration*`
 * so that this file is never mistaken for one — the migrator instantiates the first export that
 * is a function, which here would be a migration class run a second time.
 */

import type { Constructor } from "@mikro-orm/core";
import type { Migration } from "@mikro-orm/migrations";
import { Migration20261013140000_friends } from "./Migration20261013140000_friends";
import { Migration20261014120000_referral } from "./Migration20261014120000_referral";
import { Migration20261015120000_presence } from "./Migration20261015120000_presence";
import { Migration20261016120000_notifications } from "./Migration20261016120000_notifications";
import { Migration20261017120000_platform_auth } from "./Migration20261017120000_platform_auth";
import { Migration20261029120000_table_wallet } from "./Migration20261029120000_table_wallet";
import { Migration20261030120000_username } from "./Migration20261030120000_username";
import { Migration20261105120000_tile_sets } from "./Migration20261105120000_tile_sets";
import { Migration20261120120000_friends_social } from "./Migration20261120120000_friends_social";
import { Migration20261125120000_vip } from "./Migration20261125120000_vip";
import { Migration20261221013500_hosted_tables } from "./Migration20261221013500_hosted_tables";
import { Migration20261221032400_hosted_reminder } from "./Migration20261221032400_hosted_reminder";
import { Migration20261222120000_hosted_knockout } from "./Migration20261222120000_hosted_knockout";
export { Migration20261221013500_hosted_tables, Migration20261221032400_hosted_reminder, Migration20261222120000_hosted_knockout };
import { Migration20261223120000_knockout_result } from "./Migration20261223120000_knockout_result";
export { Migration20261223120000_knockout_result };
export { Migration20261029120000_table_wallet } from "./Migration20261029120000_table_wallet";
export { Migration20261030120000_username } from "./Migration20261030120000_username";
export { Migration20261105120000_tile_sets } from "./Migration20261105120000_tile_sets";
export { Migration20261120120000_friends_social } from "./Migration20261120120000_friends_social";
export { Migration20261017120000_platform_auth } from "./Migration20261017120000_platform_auth";
export { Migration20261016120000_notifications } from "./Migration20261016120000_notifications";
export { Migration20261015120000_presence } from "./Migration20261015120000_presence";
export { Migration20261014120000_referral } from "./Migration20261014120000_referral";
export { Migration20261013140000_friends } from "./Migration20261013140000_friends";

import { Migration20260921030429_results_rating } from "./Migration20260921030429_results_rating";
import { Migration20261004120000_wallet_event } from "./Migration20261004120000_wallet_event";
import { Migration20261005120000_quests } from "./Migration20261005120000_quests";
import { Migration20261006120000_xp_levels } from "./Migration20261006120000_xp_levels";
import { Migration20261012120000_game_history } from "./Migration20261012120000_game_history";
import { Migration20261013120000_anonymous_user } from "./Migration20261013120000_anonymous_user";
import { Migration20261013130000_hand_seat_adopted_from } from "./Migration20261013130000_hand_seat_adopted_from";

export { Migration20260921030429_results_rating } from "./Migration20260921030429_results_rating";
export { Migration20261004120000_wallet_event } from "./Migration20261004120000_wallet_event";
export { Migration20261005120000_quests } from "./Migration20261005120000_quests";
export { Migration20261006120000_xp_levels } from "./Migration20261006120000_xp_levels";
export { Migration20261012120000_game_history } from "./Migration20261012120000_game_history";
export { Migration20261013120000_anonymous_user } from "./Migration20261013120000_anonymous_user";
export { Migration20261013130000_hand_seat_adopted_from } from "./Migration20261013130000_hand_seat_adopted_from";

/** Every migration this package has, oldest first. */
export const migrations: Constructor<Migration>[] = [
  Migration20260921030429_results_rating,
  Migration20261004120000_wallet_event,
  Migration20261005120000_quests,
  Migration20261006120000_xp_levels,
  Migration20261012120000_game_history,
  Migration20261013120000_anonymous_user,
  Migration20261013130000_hand_seat_adopted_from,
  Migration20261013140000_friends,
  Migration20261014120000_referral,
  Migration20261015120000_presence,
  Migration20261016120000_notifications,
  Migration20261017120000_platform_auth,
  Migration20261029120000_table_wallet,
  Migration20261030120000_username,
  Migration20261105120000_tile_sets,
  Migration20261120120000_friends_social,
  Migration20261125120000_vip,
  Migration20261221013500_hosted_tables,
  Migration20261221032400_hosted_reminder,
  Migration20261222120000_hosted_knockout,
  Migration20261223120000_knockout_result,
];
