import type { BackupPort } from '@/domain/ports';

export class BrowserBackupAdapter implements BackupPort {
  async downloadJson(filename: string, content: string): Promise<void> {
    if (typeof document === 'undefined') return;
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
}
