import {isSupportedAudioFile} from './audioMetadata';
import {
  deleteFolderHandleRecord,
  getAllFolderHandles,
  saveFolderHandleRecord,
  type SavedFolderHandleRecord,
} from './storage';

export type FolderPermissionState = 'granted' | 'prompt' | 'denied';

export interface LinkedStorageFolder {
  id: string;
  name: string;
  permission: FolderPermissionState;
  lastScannedAt: number | null;
}

export interface ScannedAudioCandidate {
  file: File;
  sourcePath: string;
}

export interface DirectoryScanSummary {
  candidates: ScannedAudioCandidate[];
  foldersScanned: number;
  linkedFolders: LinkedStorageFolder[];
  needsPermissionCount: number;
}

type DirectoryPickerFn = (options?: {
  id?: string;
  mode?: 'read' | 'readwrite';
  startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
}) => Promise<FileSystemDirectoryHandle>;

interface PermissionCapableDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor?: {mode?: 'read' | 'readwrite'}) => Promise<PermissionState>;
  requestPermission?: (descriptor?: {mode?: 'read' | 'readwrite'}) => Promise<PermissionState>;
}

interface NativeMediaStoreTrack {
  name?: string;
  fileName?: string;
  path?: string;
  folderPath?: string;
  mimeType?: string;
  dataUrl?: string;
  base64?: string;
  url?: string;
}

declare global {
  interface Window {
    showDirectoryPicker?: DirectoryPickerFn;
    AndroidMediaStore?: {
      scanAllAudio?: () => Promise<NativeMediaStoreTrack[]> | string;
      hasAudioPermission?: () => boolean;
      requestAudioPermission?: () => void;
    };
  }
}

export function supportsNativeMediaStore(): boolean {
  return typeof window !== 'undefined' && typeof window.AndroidMediaStore?.scanAllAudio === 'function';
}

export function hasNativeAudioPermission(): boolean {
  if (!supportsNativeMediaStore()) return false;
  try {
    return window.AndroidMediaStore?.hasAudioPermission?.() ?? true;
  } catch {
    return false;
  }
}

export function requestNativeAudioPermission(): void {
  try {
    window.AndroidMediaStore?.requestAudioPermission?.();
  } catch {
    // Ignore native bridge call failure
  }
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export async function queryDirectoryPermission(
  handle: FileSystemDirectoryHandle,
): Promise<FolderPermissionState> {
  const permHandle = handle as PermissionCapableDirectoryHandle;
  if (typeof permHandle.queryPermission !== 'function') {
    return 'granted';
  }
  try {
    const state = await permHandle.queryPermission({mode: 'read'});
    return state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function requestDirectoryPermission(
  handle: FileSystemDirectoryHandle,
): Promise<FolderPermissionState> {
  const permHandle = handle as PermissionCapableDirectoryHandle;
  if (typeof permHandle.requestPermission !== 'function') {
    return 'granted';
  }
  try {
    const state = await permHandle.requestPermission({mode: 'read'});
    return state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'denied';
  }
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

async function traverseDirectory(
  handle: FileSystemDirectoryHandle,
  currentPath: string,
  out: ScannedAudioCandidate[],
  seenCounter: {count: number},
): Promise<void> {
  const iterableHandle = handle as PermissionCapableDirectoryHandle;
  const iterator =
    typeof iterableHandle.values === 'function'
      ? iterableHandle.values()
      : typeof iterableHandle.entries === 'function'
        ? (async function* () {
            for await (const [, entry] of iterableHandle.entries!()) {
              yield entry;
            }
          })()
        : null;

  if (!iterator) return;

  for await (const entry of iterator) {
    if (entry.kind === 'file') {
      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        if (isSupportedAudioFile(file)) {
          out.push({
            file,
            sourcePath: currentPath || 'Internal Storage',
          });
        }
      } catch {
        // Skip unreadable or locked file entry
      }
      seenCounter.count += 1;
      if (seenCounter.count % 20 === 0) {
        await yieldToMainThread();
      }
    } else if (entry.kind === 'directory') {
      const folderName = entry.name;
      // Skip system / thumbnail / Android hidden cache directories
      if (
        folderName.startsWith('.') ||
        folderName === 'Android' ||
        folderName === 'LOST.DIR' ||
        folderName === 'thumbnails'
      ) {
        continue;
      }
      const nextPath = currentPath ? `${currentPath}/${folderName}` : folderName;
      try {
        await traverseDirectory(entry as FileSystemDirectoryHandle, nextPath, out, seenCounter);
      } catch {
        // Skip restricted subdirectory while continuing full storage scan
      }
    }
  }
}

export async function pickAndSaveStorageDirectory(): Promise<{
  record: SavedFolderHandleRecord;
  permission: FolderPermissionState;
} | null> {
  if (!supportsDirectoryPicker() || !window.showDirectoryPicker) {
    return null;
  }

  let dirHandle: FileSystemDirectoryHandle;
  try {
    dirHandle = await window.showDirectoryPicker({
      id: 'vaultplay-storage-scan',
      mode: 'read',
      startIn: 'music',
    });
  } catch (err) {
    // Retry without startIn in case device browser doesn't recognize 'music'
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    try {
      dirHandle = await window.showDirectoryPicker({
        id: 'vaultplay-storage-scan',
        mode: 'read',
      });
    } catch {
      return null;
    }
  }

  let permission = await queryDirectoryPermission(dirHandle);
  if (permission === 'prompt') {
    permission = await requestDirectoryPermission(dirHandle);
  }
  if (permission === 'denied') {
    return null;
  }

  const existing = await getAllFolderHandles();
  for (const prev of existing) {
    try {
      const same = await prev.handle.isSameEntry(dirHandle);
      if (same) {
        const updated: SavedFolderHandleRecord = {
          ...prev,
          handle: dirHandle,
          name: dirHandle.name || prev.name,
        };
        await saveFolderHandleRecord(updated);
        return {record: updated, permission};
      }
    } catch {
      // Ignore comparison error
    }
  }

  const id =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `dir-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const record: SavedFolderHandleRecord = {
    id,
    name: dirHandle.name || 'Internal Storage',
    handle: dirHandle,
    addedAt: Date.now(),
    lastScannedAt: null,
  };
  await saveFolderHandleRecord(record);
  return {record, permission};
}

export async function getLinkedStorageFolders(): Promise<LinkedStorageFolder[]> {
  const records = await getAllFolderHandles();
  const list: LinkedStorageFolder[] = [];
  for (const rec of records) {
    const permission = await queryDirectoryPermission(rec.handle);
    list.push({
      id: rec.id,
      name: rec.name,
      permission,
      lastScannedAt: rec.lastScannedAt,
    });
  }
  return list;
}

export async function unlinkStorageFolder(id: string): Promise<void> {
  await deleteFolderHandleRecord(id);
}

async function collectFromNativeMediaStoreBridge(): Promise<ScannedAudioCandidate[]> {
  if (typeof window === 'undefined' || !window.AndroidMediaStore?.scanAllAudio) {
    return [];
  }
  try {
    const raw = await window.AndroidMediaStore.scanAllAudio();
    const parsed: NativeMediaStoreTrack[] =
      typeof raw === 'string' ? (JSON.parse(raw) as NativeMediaStoreTrack[]) : raw;
    if (!Array.isArray(parsed)) return [];
    const results: ScannedAudioCandidate[] = [];
    for (const item of parsed) {
      const fileName = (item.fileName || item.name || '').trim();
      if (!fileName) continue;
      const folderPath = (item.folderPath || 'Internal Storage/Music').trim();
      if (item.dataUrl || item.url) {
        try {
          const resp = await fetch(item.dataUrl || item.url!);
          const blob = await resp.blob();
          const file = new File([blob], fileName, {
            type: item.mimeType || blob.type || 'audio/mpeg',
          });
          if (isSupportedAudioFile(file)) {
            results.push({file, sourcePath: folderPath});
          }
        } catch {
          // Skip unreachable URI
        }
      }
    }
    return results;
  } catch {
    return [];
  }
}

export async function scanSavedStorageFolders(options?: {
  requestPermissionIfNeeded?: boolean;
  targetFolderId?: string;
}): Promise<DirectoryScanSummary> {
  const requestPermissionIfNeeded = Boolean(options?.requestPermissionIfNeeded);
  const records = await getAllFolderHandles();
  const candidates: ScannedAudioCandidate[] = [];
  const linkedFolders: LinkedStorageFolder[] = [];
  let foldersScanned = 0;
  let needsPermissionCount = 0;
  const counter = {count: 0};

  // Also check native Android MediaStore bridge if running inside native wrapper
  const nativeTracks = await collectFromNativeMediaStoreBridge();
  if (nativeTracks.length > 0) {
    candidates.push(...nativeTracks);
    foldersScanned += 1;
  }

  for (const rec of records) {
    let permission = await queryDirectoryPermission(rec.handle);
    if (
      permission === 'prompt' &&
      requestPermissionIfNeeded &&
      (!options?.targetFolderId || options.targetFolderId === rec.id)
    ) {
      permission = await requestDirectoryPermission(rec.handle);
    }

    if (permission === 'granted' && (!options?.targetFolderId || options.targetFolderId === rec.id)) {
      const rootLabel = rec.name || rec.handle.name || 'Internal Storage';
      await traverseDirectory(rec.handle, rootLabel, candidates, counter);
      foldersScanned += 1;
      const updatedRec: SavedFolderHandleRecord = {
        ...rec,
        lastScannedAt: Date.now(),
      };
      await saveFolderHandleRecord(updatedRec).catch(() => {});
      linkedFolders.push({
        id: rec.id,
        name: rec.name,
        permission,
        lastScannedAt: updatedRec.lastScannedAt,
      });
    } else {
      if (permission !== 'granted') {
        needsPermissionCount += 1;
      }
      linkedFolders.push({
        id: rec.id,
        name: rec.name,
        permission,
        lastScannedAt: rec.lastScannedAt,
      });
    }
  }

  return {
    candidates,
    foldersScanned,
    linkedFolders,
    needsPermissionCount,
  };
}
