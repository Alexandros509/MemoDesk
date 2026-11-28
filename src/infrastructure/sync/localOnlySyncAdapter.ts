import type { ConflictRecord, RemoteChangeEvent, SyncStatus } from '@/domain/models/types';
import type { OutboxPort, SyncPort, SyncStartOptions, TriggerSyncOptions } from '@/domain/ports';
import type { MemoId, Revision } from '@/domain/value-objects/ids';

/**
 * Pure local fallback adapter (used in tests or when cloud sync is disabled).
 */
export class LocalOnlySyncAdapter implements SyncPort {
  readonly mode = 'local-only' as const;
  private status: SyncStatus = 'local';
  private lastSyncedAt: number | null = null;
  private lastError: string | null = null;
  private statusListeners = new Set<(status: SyncStatus, error: string | null) => void>();

  constructor(private readonly outbox: OutboxPort) {}

  getStatus(): SyncStatus {
    return this.status;
  }

  getLastSyncedAt(): number | null {
    return this.lastSyncedAt;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  onStatusChange(listener: (status: SyncStatus, error: string | null) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onRemoteChange(_listener: (event: RemoteChangeEvent) => void): () => void {
    return () => undefined;
  }

  onConflictDetected(_listener: (conflict: ConflictRecord) => void): () => void {
    return () => undefined;
  }

  async startRealtime(_userId: string, _options?: SyncStartOptions): Promise<void> {
    await this.triggerSync();
  }

  stopRealtime(): void {
    this.setStatus('local', null);
  }

  async triggerSync(_options?: TriggerSyncOptions): Promise<SyncStatus> {
    const pending = await this.outbox.listPending();
    const next: SyncStatus = pending.length > 0 ? 'local' : 'synced';
    this.setStatus(next, null);
    return next;
  }

  async acknowledgeRemoteRevision(_memoId: MemoId, _revision: Revision): Promise<void> {
    // No-op in local-only mode
  }

  private setStatus(status: SyncStatus, error: string | null): void {
    this.status = status;
    this.lastError = error;
    for (const cb of this.statusListeners) {
      cb(status, error);
    }
  }
}
