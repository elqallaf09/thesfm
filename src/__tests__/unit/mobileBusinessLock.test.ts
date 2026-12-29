import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(resolve(process.cwd(), 'ios-native/TheSFM', file), 'utf8');

describe('native iOS Business lock contract', () => {
  it('locks the whole app and covers tabs that have no lock screen of their own', () => {
    const app = read('Features/Business/TheSFMBusinessApp.swift');
    expect(app).toContain('authSession.lock()');
    expect(app).toContain('BusinessLockGate { MobileTeamsView() }');
    expect(app).toContain('BusinessLockGate { MobileDecisionsView() }');
  });

  it('hides loaded content while locked and discards it when identity changes', () => {
    const home = read('Features/Business/BusinessHomeView.swift');
    const gate = home.slice(home.indexOf('struct BusinessLockGate'), home.indexOf('private struct BusinessUnlockView'));
    expect(gate).toContain('.id(authSession.identityRevision)');
    expect(gate).toContain('.opacity(isLocked ? 0 : 1)');
    expect(gate).toContain('.disabled(isLocked)');
    expect(gate).toContain('.accessibilityHidden(isLocked)');
    expect(home).toContain('.onChange(of: authSession.identityRevision) { _, _ in summaryStore.reset() }');
  });

  it('loads the covered tabs after unlock', () => {
    expect(read('Core/Networking/MobileTeamsView.swift')).toContain('.task(id: auth.isDeviceLocked)');
    expect(read('Core/Networking/MobileDecisionsView.swift')).toContain('.onChange(of: auth.isDeviceLocked)');
  });
});
