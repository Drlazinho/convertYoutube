export interface HistoryItem {
  id: string;
  title: string;
  thumbnail: string;
  url: string;
  timestamp: number;
  format: string;
  duration?: string;
  filePath?: string;
  mediaType?: 'audio' | 'video';
}

export interface VideoInfo {
  id: string;
  title: string;
  channel?: string;
  thumbnail: string;
  duration?: string;
  url?: string;
}

export interface ElectronSettings {
  defaultDirectory: string;
  autoSave: boolean;
  searchLimit: number;
}

export interface ProgressUpdate {
  status: 'starting' | 'downloading' | 'processing' | 'done' | 'error';
  percent?: number;
  totalSize?: string;
  speed?: string;
  eta?: string;
  filePath?: string;
  error?: string;
}

export interface DownloadRecord {
  id: string | number;
  user_id: string;
  media_type: string;
  quality: string;
  title: string;
  created_at: string;
}

export interface ElectronAPI {
  getInfo: (url: string) => Promise<{ success: boolean; info?: VideoInfo; error?: string }>;
  openPreviewWindow: (url: string) => Promise<{ success: boolean; error?: string }>;
  showInFolder: (filePath: string) => Promise<{ success: boolean; error?: string }>;
  getStreamUrl: (url: string) => Promise<{ success: boolean; url?: string; error?: string }>;
  convert: (options: {
    url: string;
    title: string;
    quality: string;
    type: 'audio' | 'video';
  }) => Promise<{ success: boolean; jobId?: string; error?: string }>;
  searchYoutube: (query: string) => Promise<{ success: boolean; results?: VideoInfo[]; error?: string }>;
  getSettings: () => Promise<ElectronSettings>;
  saveSettings: (config: ElectronSettings) => Promise<{ success: boolean }>;
  chooseDirectory: () => Promise<string | null>;
  openExternal: (url: string) => Promise<unknown>;
  onAuthCallback: (callback: (url: string) => void) => void;
  onProgress: (jobId: string, callback: (data: ProgressUpdate) => void) => () => void;
}

declare global {
  interface Window {
    electron?: ElectronAPI;
  }
}
