import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(resolve(process.cwd(), 'ios-native/TheSFM', file), 'utf8');

describe('native iOS session boundary', () => {
  const gate = read('Core/Auth/SessionGate.swift');
  const session = read('Core/Auth/AuthSessionStore.swift');

  it('protects all three scene roots, including Investor analysis', () => {
    for (const file of ['App/TheSFMApp.swift', 'Features/Investor/TheSFMInvestorApp.swift', 'Features/Business/TheSFMBusinessApp.swift']) {
      expect(read(file)).toMatch(/WindowGroup\s*\{\s*SessionGate/);
    }
    expect(gate).toContain('auth.enterBackground()');
    expect(gate).toContain('auth.lock()');
    expect(gate).toContain('WindowPrivacyCover()');
    expect(gate).toContain('.accessibilityHidden(blocked)');
    expect(gate).toContain('.allowsHitTesting(!blocked)');
    expect(gate).toContain('.disabled(blocked)');
    expect(gate).toContain('.opacity(blocked ? 0 : 1)');
  });

  it('preserves local Business drafts only within the same identity', () => {
    const app = read('Features/Business/TheSFMBusinessApp.swift');
    expect(app).toContain('SessionGate(keepDrafts: true)');
    expect(gate).toContain('.id(auth.isAuthenticated ? auth.identityRevision : nil)');
    expect(gate).toContain('if auth.pendingMfaMethod != nil');
    // Figures leave the screen on a lock and belong to one identity. Paths start again for the next one.
    expect(read('Core/Pages/SFMPageView.swift')).toContain('guard !auth.isDeviceLocked else { screen = nil');
    expect(read('Features/Business/BusinessHomeView.swift')).toMatch(/onChange\(of: authSession\.identityRevision\)[^}]*homePath = \[\]\s+sectionsPath = \[\]/);
    for (const tab of ['Teams', 'Decisions']) {
      const source = read('Core/Networking/Mobile' + tab + 'View.swift');
      expect(source).toContain('.task(id: auth.isDeviceLocked)');
      expect(source).toContain('guard token.isCurrent');
    }
    expect(read('Core/Networking/MobileRecordsView.swift')).toContain('businessDocumentUploading = false');
  });

  it('rechecks protected requests at dispatch and after each response', () => {
    const client = read('Core/Networking/APIClient.swift');
    expect(session).toContain('protection.permits(ticket)');
    expect(session).toContain('protection.finishUnlock(attempt');
    expect(client).toMatch(/guard credential\.isCurrent[\s\S]*URLSession\.shared\.data[\s\S]*!credential\.isCurrent/);
    expect(client.match(/try await perform\(request\)/g)).toHaveLength(5);
    expect(read('Core/Pages/SFMPageView.swift')).toContain('guard !Task.isCancelled, identity == auth.identityRevision');
  });

  it('keeps the lock off until the person asks for it, and always hides the app switcher picture', () => {
    expect(session).toContain('UserDefaults.standard.bool(forKey: Self.lockKey)');
    expect(session).toContain('resetAccess(locked: lockEnabled)');
    expect(session).toContain('guard lockEnabled, isAuthenticated, pendingMfaMethod == nil else { return }');
    expect(read('Core/Account/AccountView.swift')).toContain('@AppStorage(AuthSessionStore.lockKey) private var usesLock = false');
    expect(gate).toContain('if phase != .active {');
  });

  it('includes Face ID purpose strings and the shared formatter in every phone target', () => {
    const project = read('../TheSFM.xcodeproj/project.pbxproj');
    expect(project.match(/INFOPLIST_KEY_NSFaceIDUsageDescription/g)).toHaveLength(6);
    expect(project.match(/MoneyFormatter\.swift in Sources \*\/,/g)).toHaveLength(3);
  });
});
