import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from './firebase';

export type AdminAuditSeverity = 'info' | 'warning' | 'critical';

export interface AdminAuditEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  target: string;
  details: string;
  severity: AdminAuditSeverity;
  createdAt?: unknown;
}

export async function logAdminAction(
  user: User | null | undefined,
  entry: {
    action: string;
    target: string;
    details?: string;
    severity?: AdminAuditSeverity;
  },
): Promise<void> {
  if (!user || !user.emailVerified) return;
  try {
    await addDoc(collection(db, 'adminAuditLogs'), {
      actorUid: user.uid,
      actorEmail: (user.email || 'admin').toLowerCase().slice(0, 120),
      action: entry.action.trim().slice(0, 80),
      target: entry.target.trim().slice(0, 140),
      details: (entry.details || '').trim().slice(0, 400),
      severity: entry.severity || 'info',
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit log write failure
  }
}
