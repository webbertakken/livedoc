import { describe, expect, it } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import {
  notificationRulesOf,
  readNotificationRules,
  writeNotificationRules,
} from './sheet-notification-rules';

// docs/specs/029-sheets/settings.md "Notification rules" (The rules): per spreadsheet, per person, on the server; none
// by default.

const T0 = 1_700_000_000_000;

function withDocument(id = 'd1') {
  const db = sqliteD1();
  db.sql
    .prepare(
      'INSERT INTO documents (id, owner_id, name, saved_at, created_at, shareable) VALUES (?, ?, ?, ?, ?, 0)',
    )
    .run(id, 'owner', 'Costs', T0, T0);
  return db;
}

describe('sheet notification rules', () => {
  it('reads no rule for a person who set none', async () => {
    const { env } = withDocument();
    expect(await readNotificationRules(env, 'd1', 'u1')).toEqual({
      changes: 'never',
      form: 'never',
    });
  });

  it('keeps a person’s rules, replacing those before them', async () => {
    const { env } = withDocument();
    await writeNotificationRules(env, 'd1', 'u1', { changes: 'daily', form: 'never' }, T0);
    await writeNotificationRules(env, 'd1', 'u1', { changes: 'right-away', form: 'daily' }, T0 + 1);
    expect(await readNotificationRules(env, 'd1', 'u1')).toEqual({
      changes: 'right-away',
      form: 'daily',
    });
    expect(await readNotificationRules(env, 'd1', 'u2')).toEqual({
      changes: 'never',
      form: 'never',
    });
  });

  it('keeps no row for rules that send nothing', async () => {
    const db = withDocument();
    await writeNotificationRules(db.env, 'd1', 'u1', { changes: 'daily', form: 'never' }, T0);
    await writeNotificationRules(db.env, 'd1', 'u1', { changes: 'never', form: 'never' }, T0 + 1);
    expect(db.sql.prepare('SELECT * FROM sheet_notification_rules').all()).toEqual([]);
  });

  it('lists every person’s rules with when each was saved', async () => {
    const { env } = withDocument();
    await writeNotificationRules(env, 'd1', 'u2', { changes: 'never', form: 'daily' }, T0 + 5);
    await writeNotificationRules(env, 'd1', 'u1', { changes: 'right-away', form: 'never' }, T0);
    expect(await notificationRulesOf(env, 'd1')).toEqual([
      { ownerId: 'u1', changes: 'right-away', form: 'never', savedAt: T0 },
      { ownerId: 'u2', changes: 'never', form: 'daily', savedAt: T0 + 5 },
    ]);
  });

  it('reads a row the schema would refuse as no rule', async () => {
    const db = withDocument();
    await writeNotificationRules(db.env, 'd1', 'u1', { changes: 'daily', form: 'never' }, T0);
    db.sql.exec('PRAGMA ignore_check_constraints = 1');
    db.sql.prepare("UPDATE sheet_notification_rules SET changes = 'hourly'").run();
    expect(await readNotificationRules(db.env, 'd1', 'u1')).toEqual({
      changes: 'never',
      form: 'never',
    });
    expect(await notificationRulesOf(db.env, 'd1')).toEqual([]);
  });
});
