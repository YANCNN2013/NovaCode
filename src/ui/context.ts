import type { Session, TabId } from '../types';

export interface ConfirmOptions {
  overline?: string;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface UiContext {
  openHome(): void;
  openSettings(): void;
  openSession(id: string, tab?: TabId): void;
  openTab(tab: TabId): void;
  openRace(raceId?: string): void;
  newRace(repoId?: string): void;
  newSession(repoId?: string): void;
  addRepo(thenNew?: boolean): Promise<void>;
  openMerge(session: Session): void;
  confirm(opts: ConfirmOptions): Promise<boolean>;
  refreshSidebar(): void;
  refreshCurrentSession(): void;
  copy(text: string, label?: string): Promise<void>;
}