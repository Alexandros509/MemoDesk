import type { VaultWriteResult } from '@/domain/models/types';
import type { DailyLinkOutcome, VaultExportPort } from '@/domain/ports';

function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Infrastructure adapter bridging pure Domain VaultExportPort to Tauri Rust filesystem commands (PC)
 * and standard Web Share / Blob Download APIs (Web & Android).
 */
export class CrossPlatformVaultExportAdapter implements VaultExportPort {
  get supportsDirectVault(): boolean {
    return isTauriDesktop();
  }

  async pickVaultFolder(): Promise<string | null> {
    if (!this.supportsDirectVault) return null;
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<string | null>('pick_obsidian_vault_folder');
  }

  async writeVaultNote(params: {
    vaultPath: string;
    relativePath: string;
    content: string;
    expectedHash?: string | null;
    forceOverwrite?: boolean;
  }): Promise<VaultWriteResult> {
    if (!this.supportsDirectVault) {
      throw new Error('로컬 Obsidian 볼트 직접 쓰기는 Windows PC 앱에서 지원됩니다.');
    }
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<VaultWriteResult>('write_obsidian_vault_note', {
      vaultPath: params.vaultPath,
      relativePath: params.relativePath,
      content: params.content,
      expectedHash: params.expectedHash ?? null,
      forceOverwrite: params.forceOverwrite ?? false,
    });
  }

  async appendDailySeedLink(params: {
    vaultPath: string;
    dailyRelativePath: string;
    sectionHeading: string;
    wikilinkTarget: string;
  }): Promise<DailyLinkOutcome> {
    if (!this.supportsDirectVault) {
      return 'missing_daily';
    }
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<DailyLinkOutcome>('append_obsidian_daily_link', {
      vaultPath: params.vaultPath,
      dailyRelativePath: params.dailyRelativePath,
      sectionHeading: params.sectionHeading,
      wikilinkTarget: params.wikilinkTarget,
    });
  }

  async openInObsidian(params: { vaultPath: string; relativePath: string }): Promise<void> {
    if (!this.supportsDirectVault) {
      throw new Error('Obsidian 바로 열기는 Windows PC 앱에서 지원됩니다.');
    }
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke<void>('open_obsidian_vault_note', {
      vaultPath: params.vaultPath,
      relativePath: params.relativePath,
    });
  }

  async exportSingleMarkdown(filename: string, content: string): Promise<'shared' | 'downloaded'> {
    const safeName = filename.endsWith('.md') ? filename : `${filename}.md`;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });

    // Prefer native share sheet on mobile touch devices when file sharing is supported
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof File !== 'undefined'
    ) {
      try {
        const file = new File([blob], safeName, { type: 'text/markdown' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: safeName.replace(/\.md$/i, ''), files: [file] });
          return 'shared';
        }
      } catch (err) {
        // If user cancelled share sheet, treat gracefully without fallback download
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'shared';
        }
      }
    }

    triggerBlobDownload(safeName, blob);
    return 'downloaded';
  }

  async exportZipArchive(filename: string, data: Uint8Array): Promise<void> {
    const safeName = filename.endsWith('.zip') ? filename : `${filename}.zip`;
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    const blob = new Blob([copy], { type: 'application/zip' });
    triggerBlobDownload(safeName, blob);
  }
}
