import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bold,
  Check,
  Code,
  Copy,
  Download,
  FileText,
  Folder,
  FolderPlus,
  Italic,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  MoreVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  Plus,
  Quote,
  Redo2,
  RemoveFormatting,
  RotateCcw,
  Search,
  Strikethrough,
  Tag,
  Trash2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { AppSettings, NoteFolder, NoteItem } from '../../types';
import { formatDate } from '../../lib/datetime';
import {
  exportAllNotesBackup,
  exportNoteAsMarkdown,
  exportNoteAsTxt,
  stripHtmlToPlainText,
} from '../../lib/export';
import { generateId } from '../../lib/db';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  BACKDROP_TRANSITION,
  MICRO_TRANSITION,
  SPRING_CONTROL,
  SPRING_NAV,
  SPRING_POPOVER,
  SPRING_SHEET,
  VIEW_EXIT_TRANSITION,
  VIEW_TRANSITION,
} from '../../lib/motion';
import { EASE_OPTIC, POPOVER_OPTIC_VARIANTS, SPRING_MODAL, SPRING_WIDGET } from '../../motion/springs';

interface NotesModuleProps {
  notes: NoteItem[];
  folders: NoteFolder[];
  selectedNoteId: string | null;
  onSelectNote: (id: string | null) => void;
  onSaveNote: (note: NoteItem) => void;
  onDeleteNote: (id: string) => void;
  onSaveFolder: (folder: NoteFolder) => void;
  onDeleteFolder: (id: string) => void;
  settings: AppSettings;
  pendingCreateNote: boolean;
  onConsumeCreateNote: () => void;
}

type NoteFilter =
  | { type: 'all' }
  | { type: 'pinned' }
  | { type: 'recent' }
  | { type: 'trash' }
  | { type: 'folder'; folderId: string }
  | { type: 'tag'; tag: string };

interface NoteMenuState {
  noteId: string;
  top: number;
  left: number;
  openUp: boolean;
}

const AUTOSAVE_DEBOUNCE_MS = 250;
const AUTOSAVE_MAX_WAIT_MS = 1000;

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy textarea copy
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const NotesModule: React.FC<NotesModuleProps> = React.memo(({
  notes,
  folders,
  selectedNoteId,
  onSelectNote,
  onSaveNote,
  onDeleteNote,
  onSaveFolder,
  onDeleteFolder,
  settings,
  pendingCreateNote,
  onConsumeCreateNote,
}) => {
  const prefersReduced = useReducedMotion();
  const [filter, setFilter] = useState<NoteFilter>({ type: 'all' });
  const [searchQuery, setSearchQuery] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [renamingFolder, setRenamingFolder] = useState<{ id: string; name: string } | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const [expandedEditor, setExpandedEditor] = useState(false);
  const [noteMenu, setNoteMenu] = useState<NoteMenuState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'permanent-note' | 'folder';
    id: string;
    label: string;
  } | null>(null);
  const [mobileShowEditor, setMobileShowEditor] = useState(false);
  const [foldersDrawerOpen, setFoldersDrawerOpen] = useState(false);
  const [navRailExpanded, setNavRailExpanded] = useState(false);
  const [isMdUp, setIsMdUp] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsMdUp(e.matches);
    setIsMdUp(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Local editor draft synchronized with selectedNoteId
  const [titleDraft, setTitleDraft] = useState('');
  const [plainTextDraft, setPlainTextDraft] = useState('');
  const titleDraftRef = useRef(titleDraft);
  titleDraftRef.current = titleDraft;
  const editorRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const noteMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const autosaveMaxWaitTimerRef = useRef<number | null>(null);
  const plainTextSyncTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const pendingDraftRef = useRef<{ id: string; title: string; html: string; plainText?: string } | null>(null);
  const lastSavedSnapshotRef = useRef<{ id: string; title: string; html: string } | null>(null);
  const activeNoteRef = useRef<NoteItem | null>(null);
  const onSaveNoteRef = useRef(onSaveNote);
  onSaveNoteRef.current = onSaveNote;

  const autoCorrectEnabled = settings.notesAutoCorrectEnabled !== false;

  const activeNotes = useMemo(() => notes.filter((n) => !n.deletedAt), [notes]);
  const trashedNotes = useMemo(() => notes.filter((n) => Boolean(n.deletedAt)), [notes]);

  const { folderMap, folderCounts, pinnedCount } = useMemo(() => {
    const fMap = new Map<string, string>();
    for (const f of folders) fMap.set(f.id, f.name);
    const fCounts = new Map<string, number>();
    let pinned = 0;
    for (const n of activeNotes) {
      if (n.pinned) pinned++;
      if (n.folderId) fCounts.set(n.folderId, (fCounts.get(n.folderId) || 0) + 1);
    }
    return { folderMap: fMap, folderCounts: fCounts, pinnedCount: pinned };
  }, [folders, activeNotes]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) || null,
    [notes, selectedNoteId]
  );
  const isSelectedTrashed = Boolean(selectedNote?.deletedAt);

  const showToast = useCallback((message: string) => {
    setFeedbackToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setFeedbackToast(null);
    }, 2500);
  }, []);

  const clearAutosaveTimer = useCallback(() => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (autosaveMaxWaitTimerRef.current !== null) {
      window.clearTimeout(autosaveMaxWaitTimerRef.current);
      autosaveMaxWaitTimerRef.current = null;
    }
  }, []);

  const clearPlainTextTimer = useCallback(() => {
    if (plainTextSyncTimerRef.current !== null) {
      window.clearTimeout(plainTextSyncTimerRef.current);
      plainTextSyncTimerRef.current = null;
    }
  }, []);

  const mergeWithPendingDraft = useCallback((note: NoteItem): NoteItem => {
    const pending = pendingDraftRef.current;
    if (!pending || pending.id !== note.id || note.deletedAt) return note;
    clearAutosaveTimer();
    clearPlainTextTimer();
    pendingDraftRef.current = null;
    const plain = pending.plainText !== undefined ? pending.plainText : stripHtmlToPlainText(pending.html);
    const updated: NoteItem = {
      ...note,
      title: pending.title,
      content: pending.html,
      plainText: plain,
    };
    lastSavedSnapshotRef.current = {
      id: updated.id,
      title: updated.title,
      html: updated.content,
    };
    setPlainTextDraft(plain);
    return updated;
  }, [clearAutosaveTimer, clearPlainTextTimer]);

  const flushPendingAutosave = useCallback((): boolean => {
    clearAutosaveTimer();
    clearPlainTextTimer();
    const pending = pendingDraftRef.current;
    const latest = activeNoteRef.current;
    const saved = lastSavedSnapshotRef.current;

    if (!pending || !latest || pending.id !== latest.id || latest.deletedAt) {
      pendingDraftRef.current = null;
      return false;
    }

    // Dirty check: skip unnecessary DB writes when content matches the last saved state
    if (saved && saved.id === pending.id && saved.title === pending.title && saved.html === pending.html) {
      pendingDraftRef.current = null;
      return false;
    }

    pendingDraftRef.current = null;
    const plain = pending.plainText !== undefined ? pending.plainText : stripHtmlToPlainText(pending.html);
    const updatedNote: NoteItem = {
      ...latest,
      title: pending.title,
      content: pending.html,
      plainText: plain,
      updatedAt: new Date().toISOString(),
    };
    lastSavedSnapshotRef.current = {
      id: updatedNote.id,
      title: updatedNote.title,
      html: updatedNote.content,
    };
    setPlainTextDraft(plain);
    onSaveNoteRef.current(updatedNote);
    return true;
  }, [clearAutosaveTimer, clearPlainTextTimer]);

  // Flush any unsaved edits before switching notes, then load the newly selected note
  useEffect(() => {
    flushPendingAutosave();
    activeNoteRef.current = selectedNote;
    if (selectedNote) {
      setTitleDraft(selectedNote.title);
      setPlainTextDraft(selectedNote.plainText || '');
      lastSavedSnapshotRef.current = {
        id: selectedNote.id,
        title: selectedNote.title,
        html: selectedNote.content || '',
      };
      if (editorRef.current && editorRef.current.innerHTML !== (selectedNote.content || '')) {
        editorRef.current.innerHTML = selectedNote.content || '';
      }
    } else {
      setTitleDraft('');
      setPlainTextDraft('');
      lastSavedSnapshotRef.current = null;
      if (editorRef.current) {
        editorRef.current.innerHTML = '';
      }
      setExpandedEditor(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNoteId]);

  // Flush on tab hide, page hide, window close/reload, and Ctrl/Cmd+S
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingAutosave();
      }
    };
    const handlePageHide = () => {
      flushPendingAutosave();
    };
    const handleBeforeUnload = () => {
      flushPendingAutosave();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (activeNoteRef.current && !activeNoteRef.current.deletedAt) {
          e.preventDefault();
          flushPendingAutosave();
        }
      } else if (e.key === 'Escape') {
        if (noteMenu) {
          setNoteMenu(null);
        } else if (showExportMenu) {
          setShowExportMenu(false);
        } else if (expandedEditor && !confirmDelete) {
          setExpandedEditor(false);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [confirmDelete, expandedEditor, flushPendingAutosave, noteMenu, showExportMenu]);

  useEffect(() => {
    return () => {
      flushPendingAutosave();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [flushPendingAutosave]);

  // Keep activeNoteRef fresh for metadata edits (pin, tags, folder, trash)
  useEffect(() => {
    activeNoteRef.current = selectedNote;
  }, [selectedNote]);

  // Close menus on outside click
  useEffect(() => {
    if (!noteMenu && !showExportMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (noteMenu && noteMenuRef.current && !noteMenuRef.current.contains(target)) {
        setNoteMenu(null);
      }
      if (showExportMenu && exportMenuRef.current && !exportMenuRef.current.contains(target)) {
        setShowExportMenu(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [noteMenu, showExportMenu]);

  // Create new note on quick-add trigger
  useEffect(() => {
    if (pendingCreateNote) {
      onConsumeCreateNote();
      handleCreateNote();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCreateNote]);

  const allTags = useMemo(() => {
    const map = new Map<string, number>();
    activeNotes.forEach((n) => {
      n.tags.forEach((t) => map.set(t, (map.get(t) || 0) + 1));
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [activeNotes]);

  const filteredNotes = useMemo(() => {
    let list = filter.type === 'trash' ? [...trashedNotes] : [...activeNotes];
    if (filter.type === 'pinned') {
      list = list.filter((n) => n.pinned);
    } else if (filter.type === 'folder') {
      list = list.filter((n) => n.folderId === filter.folderId);
    } else if (filter.type === 'tag') {
      list = list.filter((n) => n.tags.includes(filter.tag));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((n) =>
        `${n.title} ${n.plainText} ${n.tags.join(' ')}`.toLowerCase().includes(q)
      );
    }

    if (filter.type === 'trash') {
      list.sort(
        (a, b) =>
          new Date(b.deletedAt || b.updatedAt).getTime() -
          new Date(a.deletedAt || a.updatedAt).getTime()
      );
      return list;
    }

    if (filter.type === 'recent') {
      list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      return list.slice(0, 15);
    }

    // Pinned first, then most recently updated
    list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    return list;
  }, [activeNotes, trashedNotes, filter, searchQuery]);

  const scheduleAutosave = (nextTitle: string, nextHtml: string, nextPlainText?: string) => {
    const target = activeNoteRef.current;
    if (!target || target.deletedAt) return;

    const saved = lastSavedSnapshotRef.current;
    const isDirty =
      !saved ||
      saved.id !== target.id ||
      saved.title !== nextTitle ||
      saved.html !== nextHtml;

    if (!isDirty) {
      pendingDraftRef.current = null;
      clearAutosaveTimer();
      return;
    }

    pendingDraftRef.current = {
      id: target.id,
      title: nextTitle,
      html: nextHtml,
      plainText: nextPlainText,
    };

    // Debounce rapid keystrokes so DB writes stay batched while feeling immediate
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      flushPendingAutosave();
    }, AUTOSAVE_DEBOUNCE_MS);

    // Cap maximum wait so continuous rapid typing still persists periodically
    if (autosaveMaxWaitTimerRef.current === null) {
      autosaveMaxWaitTimerRef.current = window.setTimeout(() => {
        flushPendingAutosave();
      }, AUTOSAVE_MAX_WAIT_MS);
    }
  };

  const handleEditorBlur = (e: React.FocusEvent<HTMLInputElement | HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && (next === titleInputRef.current || next === editorRef.current)) {
      return;
    }
    flushPendingAutosave();
  };

  const handleTitleChange = (val: string) => {
    if (isSelectedTrashed) return;
    setTitleDraft(val);
    scheduleAutosave(val, editorRef.current?.innerHTML || '');
  };

  const handleContentInput = () => {
    if (isSelectedTrashed) return;
    const el = editorRef.current;
    const html = el?.innerHTML || '';
    const plain = (el?.innerText || el?.textContent || '').replace(/\s+/g, ' ').trim();
    scheduleAutosave(titleDraftRef.current, html, plain);
    clearPlainTextTimer();
    plainTextSyncTimerRef.current = window.setTimeout(() => {
      plainTextSyncTimerRef.current = null;
      setPlainTextDraft(plain);
    }, 180);
  };

  const handleCreateNote = () => {
    flushPendingAutosave();
    const nowIso = new Date().toISOString();
    const newNote: NoteItem = {
      id: generateId(),
      title: '',
      content: '',
      plainText: '',
      folderId: filter.type === 'folder' ? filter.folderId : null,
      tags: filter.type === 'tag' ? [filter.tag] : [],
      pinned: filter.type === 'pinned',
      deletedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    if (filter.type === 'trash') {
      setFilter({ type: 'all' });
    }
    lastSavedSnapshotRef.current = {
      id: newNote.id,
      title: '',
      html: '',
    };
    onSaveNote(newNote);
    onSelectNote(newNote.id);
    setMobileShowEditor(true);
  };

  const handleDuplicateNote = (note: NoteItem) => {
    const source = note.id === selectedNoteId ? mergeWithPendingDraft(note) : note;
    const nowIso = new Date().toISOString();
    const copy: NoteItem = {
      ...source,
      id: generateId(),
      title: source.title ? `${source.title} (Copy)` : 'Untitled (Copy)',
      pinned: false,
      deletedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    onSaveNote(copy);
    onSelectNote(copy.id);
    showToast('Duplicated note');
  };

  const handleCopyNoteText = async (note: NoteItem) => {
    const isCurrent = note.id === selectedNoteId && !note.deletedAt;
    const effectiveTitle = isCurrent ? titleDraft : note.title;
    const effectivePlain = isCurrent
      ? pendingDraftRef.current?.plainText ?? plainTextDraft
      : note.plainText || stripHtmlToPlainText(note.content);
    const combined = [effectiveTitle.trim(), effectivePlain.trim()].filter(Boolean).join('\n\n');
    const ok = await copyTextToClipboard(combined);
    showToast(ok ? 'Copied to clipboard' : 'Could not copy note');
  };

  const handleMoveToTrash = (note: NoteItem) => {
    const isCurrent = note.id === selectedNoteId;
    const merged = isCurrent ? mergeWithPendingDraft(note) : note;

    const nowIso = new Date().toISOString();
    onSaveNote({
      ...merged,
      deletedAt: nowIso,
      updatedAt: nowIso,
    });

    if (isCurrent) {
      const nextActive = filteredNotes.find((n) => n.id !== note.id && !n.deletedAt);
      onSelectNote(nextActive?.id || null);
      setExpandedEditor(false);
    }
    setNoteMenu(null);
    showToast('Moved to Trash');
  };

  const handleRestoreNote = (note: NoteItem) => {
    onSaveNote({
      ...note,
      deletedAt: null,
      updatedAt: new Date().toISOString(),
    });
    if (filter.type === 'trash' && note.id === selectedNoteId) {
      const nextTrashed = trashedNotes.find((n) => n.id !== note.id);
      onSelectNote(nextTrashed?.id || null);
    }
    setNoteMenu(null);
    showToast('Note restored');
  };

  const handleToggleExpanded = () => {
    const activeEl = document.activeElement;
    const hadEditorFocus = activeEl === editorRef.current;
    const hadTitleFocus = activeEl === titleInputRef.current;
    setExpandedEditor((prev) => !prev);
    if (hadEditorFocus || hadTitleFocus) {
      requestAnimationFrame(() => {
        if (hadEditorFocus) editorRef.current?.focus({ preventScroll: true });
        else if (hadTitleFocus) titleInputRef.current?.focus({ preventScroll: true });
      });
    }
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNote || isSelectedTrashed) return;
    const cleaned = tagInput.trim().toLowerCase();
    if (!cleaned || selectedNote.tags.includes(cleaned)) {
      setTagInput('');
      return;
    }
    onSaveNote({
      ...mergeWithPendingDraft(selectedNote),
      tags: [...selectedNote.tags, cleaned],
      updatedAt: new Date().toISOString(),
    });
    setTagInput('');
  };

  const handleRemoveTag = (tag: string) => {
    if (!selectedNote || isSelectedTrashed) return;
    onSaveNote({
      ...mergeWithPendingDraft(selectedNote),
      tags: selectedNote.tags.filter((t) => t !== tag),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    onSaveFolder({
      id: generateId(),
      name,
      createdAt: new Date().toISOString(),
    });
    setNewFolderName('');
    setShowNewFolderInput(false);
  };

  const handleRenameFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingFolder || !renamingFolder.name.trim()) return;
    const existing = folders.find((f) => f.id === renamingFolder.id);
    if (!existing) return;
    onSaveFolder({ ...existing, name: renamingFolder.name.trim() });
    setRenamingFolder(null);
  };

  const execCommand = (command: string, value?: string) => {
    if (!editorRef.current || isSelectedTrashed) return;
    editorRef.current.focus();
    try {
      document.execCommand(command, false, value);
      handleContentInput();
    } catch {
      // ignore unsupported commands
    }
  };

  const handleBlockFormat = (tag: string) => {
    if (tag === 'pre') {
      execCommand('formatBlock', 'PRE');
    } else if (tag === 'blockquote') {
      execCommand('formatBlock', 'BLOCKQUOTE');
    } else {
      execCommand('formatBlock', tag.toUpperCase());
    }
  };

  const openNoteMenu = (e: React.MouseEvent<HTMLButtonElement>, noteId: string) => {
    e.stopPropagation();
    if (noteMenu?.noteId === noteId) {
      setNoteMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 188;
    const estimatedHeight = filter.type === 'trash' ? 92 : 168;
    const openUp = rect.bottom + estimatedHeight > window.innerHeight - 12;
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
    const top = openUp ? rect.top - 4 : rect.bottom + 4;
    setNoteMenu({ noteId, top, left, openUp });
  };

  const wordCount = useMemo(() => {
    if (!selectedNote) return { words: 0, chars: 0 };
    const text = plainTextDraft;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    return { words, chars: text.length };
  }, [selectedNote, plainTextDraft]);

  const menuTargetNote = noteMenu ? notes.find((n) => n.id === noteMenu.noteId) || null : null;

  const filterTitle =
    filter.type === 'all'
      ? 'All Notes'
      : filter.type === 'pinned'
      ? 'Pinned'
      : filter.type === 'recent'
      ? 'Recently Edited'
      : filter.type === 'trash'
      ? 'Trash'
      : filter.type === 'folder'
      ? folderMap.get(filter.folderId) || 'Folder'
      : `#${filter.tag}`;

  const primaryFilterItems: {
    id: string;
    label: string;
    count: number;
    f: NoteFilter;
    icon?: React.ReactNode;
  }[] = [
    { id: 'all', label: 'All Notes', count: activeNotes.length, f: { type: 'all' } },
    {
      id: 'pinned',
      label: 'Pinned',
      count: pinnedCount,
      f: { type: 'pinned' },
    },
    {
      id: 'recent',
      label: 'Recently Edited',
      count: Math.min(activeNotes.length, 15),
      f: { type: 'recent' },
    },
    {
      id: 'trash',
      label: 'Trash',
      count: trashedNotes.length,
      f: { type: 'trash' },
      icon: <Trash2 className="h-3.5 w-3.5 shrink-0 opacity-80" />,
    },
  ];

  const getEffectiveNoteForExport = (note: NoteItem): NoteItem => {
    if (note.id === selectedNoteId && !note.deletedAt) {
      const html = editorRef.current?.innerHTML ?? note.content;
      return {
        ...note,
        title: titleDraft,
        content: html,
        plainText: stripHtmlToPlainText(html),
      };
    }
    return note;
  };

  return (
    <div className="ld-module-canvas relative flex flex-1 h-full min-h-0 w-full overflow-hidden bg-[var(--surface-card)]">
      {/* Mobile / Tablet Folders & Tags Drawer */}
      <AnimatePresence>
        {foldersDrawerOpen && (
          <motion.div
            key="notes-folders-backdrop"
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0 }}
            transition={prefersReduced ? { duration: 0 } : BACKDROP_TRANSITION}
            className="fixed inset-0 z-50 flex lg:hidden bg-black/50 backdrop-blur-[2px]"
            onClick={() => setFoldersDrawerOpen(false)}
          >
            <motion.aside
              initial={prefersReduced ? { x: 0 } : { x: '-100%' }}
              animate={{ x: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { x: '-100%' }}
              transition={prefersReduced ? { duration: 0 } : SPRING_SHEET}
              className="ld-liquid-drawer ld-frosted-drawer flex h-full w-72 max-w-[82vw] flex-col bg-[var(--surface-card)] border-r border-[var(--border-muted)] p-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between px-2 pb-2 border-b border-[var(--border-muted)]">
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                Folders &amp; Tags
              </span>
              <button
                type="button"
                onClick={() => setFoldersDrawerOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                aria-label="Close folders menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="py-2 space-y-1">
              {primaryFilterItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setFilter(item.f);
                    setFoldersDrawerOpen(false);
                  }}
                  className={`flex min-h-[42px] w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium ${
                    filter.type === item.f.type
                      ? 'bg-[var(--surface-elevated)] text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]'
                      : 'text-[var(--text-strong)]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    {item.icon}
                    {item.label}
                  </span>
                  <span className="font-mono tabular-nums text-xs text-[var(--text-secondary)]">
                    {item.count}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto pt-2 border-t border-[var(--border-muted)]">
              <div className="flex items-center justify-between px-2 mb-1.5">
                <span className="text-xs font-medium text-[var(--text-secondary)]">Folders</span>
                <button
                  type="button"
                  onClick={() => setShowNewFolderInput((v) => !v)}
                  className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                  aria-label="New folder"
                >
                  <FolderPlus className="h-4 w-4" />
                </button>
              </div>
              {showNewFolderInput && (
                <form onSubmit={handleCreateFolder} className="mb-2 px-1">
                  <input
                    type="text"
                    autoFocus
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="Folder name"
                    className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 text-sm focus:border-[var(--focus-ring)] focus:outline-none"
                  />
                </form>
              )}
              {folders.length === 0 ? (
                <p className="px-2 py-1 text-xs text-[var(--text-secondary)]">No folders yet.</p>
              ) : (
                <div className="space-y-0.5">
                  {folders.map((folder) => {
                    const active = filter.type === 'folder' && filter.folderId === folder.id;
                    const count = folderCounts.get(folder.id) || 0;
                    return (
                      <div
                        key={folder.id}
                        className={`flex min-h-[42px] items-center justify-between rounded-lg px-2 py-1.5 ${
                          active ? 'bg-[var(--surface-elevated)]' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setFilter({ type: 'folder', folderId: folder.id });
                            setFoldersDrawerOpen(false);
                          }}
                          className="flex flex-1 min-w-0 items-center gap-2 text-left text-sm text-[var(--text-primary)]"
                        >
                          <Folder className="h-4 w-4 shrink-0 opacity-70" />
                          <span className="truncate">{folder.name}</span>
                          <span className="ml-auto font-mono tabular-nums text-xs text-[var(--text-secondary)]">
                            {count}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({ kind: 'folder', id: folder.id, label: folder.name })
                          }
                          className="ml-1 flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--color-error-text)]"
                          aria-label={`Delete folder ${folder.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              {allTags.length > 0 && (
                <div className="mt-4 pt-3 border-t border-[var(--border-muted)]">
                  <div className="px-2 mb-1.5 text-xs font-medium text-[var(--text-secondary)]">
                    Tags
                  </div>
                  <div className="space-y-0.5">
                    {allTags.map(([tag, count]) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          setFilter({ type: 'tag', tag });
                          setFoldersDrawerOpen(false);
                        }}
                        className={`flex min-h-[40px] w-full items-center justify-between rounded-lg px-2.5 text-sm ${
                          filter.type === 'tag' && filter.tag === tag
                            ? 'bg-[var(--surface-elevated)] text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]'
                            : 'text-[var(--text-strong)]'
                        }`}
                      >
                        <span className="truncate">#{tag}</span>
                        <span className="font-mono tabular-nums text-xs text-[var(--text-secondary)]">
                          {count}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-[var(--border-muted)]">
              <button
                type="button"
                disabled={activeNotes.length === 0}
                onClick={() => {
                  exportAllNotesBackup(activeNotes);
                  setFoldersDrawerOpen(false);
                }}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--input-border)] px-3 py-2 text-xs font-medium text-[var(--text-strong)] disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Backup All Notes
              </button>
            </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Left Rail: Navigation Bar, Folders & Tags (collapsed by default, hidden while expandedEditor) */}
      <AnimatePresence initial={false}>
      {!expandedEditor && navRailExpanded && (
      <motion.aside
        key="notes-left-nav-rail"
        initial={prefersReduced ? { opacity: 0 } : { width: 0, opacity: 0 }}
        animate={prefersReduced ? { opacity: 1 } : { width: 208, opacity: 1 }}
        exit={
          prefersReduced
            ? { opacity: 0 }
            : {
                width: 0,
                opacity: 0,
                transition: { duration: 0.22, ease: EASE_OPTIC },
              }
        }
        transition={prefersReduced ? { duration: 0 } : SPRING_WIDGET}
        aria-label="Notes navigation"
        className="ld-frosted-surface hidden lg:flex shrink-0 min-w-0 flex-col overflow-hidden border-r-0 bg-[var(--input-background)]/60"
      >
        <div className="flex h-full w-52 shrink-0 flex-col border-r border-[var(--border-muted)]">
        <LayoutGroup id="notes-nav-rail-filters">
        <div className="p-3 space-y-1">
          {primaryFilterItems.map((item) => {
            const active = filter.type === item.f.type;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.f)}
                className={`relative flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="notes-nav-active-pill"
                    transition={prefersReduced ? { duration: 0 } : SPRING_NAV}
                    className="absolute inset-0 rounded-lg bg-[var(--surface-hover)]/90 dark:bg-[var(--surface-elevated)]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="relative z-10 font-mono tabular-nums text-[11px] text-[var(--text-secondary)]">
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
        </LayoutGroup>

        {/* Folders */}
        <div className="flex-1 overflow-y-auto px-3 py-2 border-t border-[var(--border-muted)]">
          <div className="flex items-center justify-between mb-1.5 px-1">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">Folders</span>
            <button
              type="button"
              onClick={() => setShowNewFolderInput((v) => !v)}
              className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              title="New folder"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>

          {showNewFolderInput && (
            <form onSubmit={handleCreateFolder} className="mb-2 flex gap-1">
              <input
                type="text"
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Folder name"
                className="w-full rounded-md border border-[var(--input-border)] bg-[var(--app-background)] px-2 py-1 text-xs focus:border-[var(--focus-ring)] focus:outline-none"
              />
            </form>
          )}

          {folders.length === 0 ? (
            <p className="px-2 py-1 text-[11px] text-[var(--text-secondary)]">No folders yet.</p>
          ) : (
            <div className="space-y-0.5">
              {folders.map((folder) => {
                const active = filter.type === 'folder' && filter.folderId === folder.id;
                const count = folderCounts.get(folder.id) || 0;

                if (renamingFolder?.id === folder.id) {
                  return (
                    <form key={folder.id} onSubmit={handleRenameFolder} className="px-1 py-0.5">
                      <input
                        type="text"
                        autoFocus
                        value={renamingFolder.name}
                        onChange={(e) => setRenamingFolder({ id: folder.id, name: e.target.value })}
                        onBlur={() => setRenamingFolder(null)}
                        className="w-full rounded-md border border-[var(--focus-ring)] bg-[var(--app-background)] px-2 py-1 text-xs focus:outline-none"
                      />
                    </form>
                  );
                }

                return (
                  <div
                    key={folder.id}
                    className={`group flex items-center justify-between rounded-lg px-2 py-1.5 text-xs transition-colors ${
                      active
                        ? 'bg-[var(--surface-hover)]/80 dark:bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setFilter({ type: 'folder', folderId: folder.id })}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                    >
                      <Folder className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      <span className="truncate font-medium">{folder.name}</span>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <span className="group-hover:hidden font-mono tabular-nums text-[11px] text-[var(--text-secondary)]">
                        {count}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRenamingFolder({ id: folder.id, name: folder.name })}
                        className="hidden group-hover:inline-flex rounded p-0.5 hover:bg-[var(--surface-hover)] cursor-pointer"
                        title="Rename folder"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({ kind: 'folder', id: folder.id, label: folder.name })
                        }
                        className="hidden group-hover:inline-flex rounded p-0.5 hover:text-[var(--color-error-text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                        title="Delete folder"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tags */}
          {allTags.length > 0 && (
            <div className="mt-4 pt-3 border-t border-[var(--border-muted)]">
              <div className="px-1 mb-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                Tags
              </div>
              <div className="space-y-0.5">
                {allTags.map(([tag, count]) => {
                  const active = filter.type === 'tag' && filter.tag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setFilter({ type: 'tag', tag })}
                      className={`flex w-full items-center justify-between rounded-lg px-2 py-1 text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--surface-hover)]/80 dark:bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      <span className="truncate">#{tag}</span>
                      <span className="font-mono tabular-nums text-[11px] text-[var(--text-secondary)]">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Backup all notes */}
        <div className="border-t border-[var(--border-muted)] p-3">
          <button
            type="button"
            disabled={activeNotes.length === 0}
            onClick={() => exportAllNotesBackup(activeNotes)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Backup All Notes
          </button>
        </div>
        </div>
      </motion.aside>
      )}
      </AnimatePresence>

      {/* Middle Column: Notes List (smoothly collapsible while expanded) */}
      <AnimatePresence initial={false}>
      {!expandedEditor && (
      <motion.div
        key="notes-list-column"
        initial={
          prefersReduced
            ? { opacity: 0 }
            : isMdUp
            ? { width: 0, opacity: 0 }
            : { width: '100%', opacity: 0 }
        }
        animate={
          prefersReduced
            ? { opacity: 1 }
            : isMdUp
            ? { width: 300, opacity: 1 }
            : { width: '100%', opacity: 1 }
        }
        exit={
          prefersReduced
            ? { opacity: 0 }
            : isMdUp
            ? {
                width: 0,
                opacity: 0,
                transition: { duration: 0.24, ease: EASE_OPTIC },
              }
            : { opacity: 0, transition: { duration: 0.16, ease: EASE_OPTIC } }
        }
        transition={prefersReduced ? { duration: 0 } : SPRING_WIDGET}
        className={`${
          mobileShowEditor ? 'hidden md:flex' : 'flex'
        } shrink-0 min-w-0 flex-col overflow-hidden`}
      >
        <div className="flex h-full w-full md:w-[300px] min-w-0 shrink-0 flex-col border-r border-[var(--border-muted)]">
        <div className="flex min-w-0 items-center justify-between gap-2 px-3 py-2.5 border-b border-[var(--border-muted)]">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setFoldersDrawerOpen(true)}
              className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-strong)] hover:bg-[var(--surface-hover)] shrink-0"
              aria-label="Open folders and tags"
            >
              <Folder className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setNavRailExpanded((prev) => !prev)}
              aria-expanded={navRailExpanded}
              aria-label={navRailExpanded ? 'Collapse notes navigation bar' : 'Expand notes navigation bar'}
              title={navRailExpanded ? 'Hide navigation bar' : 'Show navigation bar'}
              className={`hidden lg:flex h-8 w-8 items-center justify-center rounded-lg transition-colors shrink-0 cursor-pointer ${
                navRailExpanded
                  ? 'bg-[var(--surface-elevated)] text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {navRailExpanded ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>
            <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
              {filterTitle}
            </span>
          </div>
          {filter.type !== 'trash' && (
            <button
              type="button"
              onClick={handleCreateNote}
              className="ld-glass-primary inline-flex min-h-[38px] sm:min-h-0 items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </button>
          )}
        </div>

        <div className="min-w-0 px-3 py-2 border-b border-[var(--border-muted)]">
          <div className="relative min-w-0">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={filter.type === 'trash' ? 'Search trash...' : 'Search notes...'}
              className="w-full min-w-0 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--focus-ring)] focus:outline-none"
            />
          </div>
        </div>

        <div
          className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden"
          onScroll={() => {
            if (noteMenu) setNoteMenu(null);
          }}
        >
            <motion.div
              key={`${filter.type}-${filter.type === 'folder' ? filter.folderId : filter.type === 'tag' ? filter.tag : ''}`}
              initial={prefersReduced ? false : { opacity: 0.9, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={prefersReduced ? { duration: 0 } : MICRO_TRANSITION}
              className="min-w-0 divide-y divide-[var(--border-muted)]/80"
            >
          {filteredNotes.length === 0 ? (
            <div className="px-5 py-12 text-center">
              {filter.type === 'trash' ? (
                <Trash2 className="mx-auto h-7 w-7 text-[var(--text-secondary)] opacity-70" />
              ) : (
                <FileText className="mx-auto h-7 w-7 text-[var(--text-secondary)] opacity-70" />
              )}
              <p className="mt-2.5 text-xs font-medium text-[var(--text-strong)]">
                {searchQuery
                  ? 'No matching notes'
                  : filter.type === 'trash'
                  ? 'Trash is empty'
                  : 'No notes here yet'}
              </p>
              {filter.type !== 'trash' && (
                <button
                  type="button"
                  onClick={handleCreateNote}
                  className="mt-3 text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] hover:underline cursor-pointer"
                >
                  Create a note
                </button>
              )}
            </div>
          ) : (
            filteredNotes.map((note) => {
              const active = note.id === selectedNoteId;
              const folderName = note.folderId ? folderMap.get(note.folderId) : undefined;
              const isMenuOpen = noteMenu?.noteId === note.id;
              return (
                <div
                  key={note.id}
                  onClick={() => {
                    onSelectNote(note.id);
                    setMobileShowEditor(true);
                  }}
                  className={`ld-perf-row group relative min-w-0 pl-3.5 pr-3 py-3 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-primary)]/12 dark:bg-[var(--accent-primary)]/15'
                      : 'hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <div className="flex min-w-0 items-start justify-between gap-1.5">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text-primary)]">
                      {note.title || 'Untitled Note'}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0 -mt-0.5">
                      {note.pinned && !note.deletedAt && (
                        <Pin className="h-3 w-3 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] mr-0.5" />
                      )}
                      <button
                        type="button"
                        onClick={(e) => openNoteMenu(e, note.id)}
                        aria-label={`More actions for ${note.title || 'Untitled Note'}`}
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors cursor-pointer ${
                          isMenuOpen
                            ? 'bg-[var(--surface-hover)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)] pr-6">
                    {note.plainText || 'No content yet'}
                  </p>
                  <div className="mt-1.5 flex min-w-0 items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                    <div className="flex items-center gap-1.5 truncate min-w-0">
                      {note.deletedAt ? (
                        <span>Deleted {formatDate(new Date(note.deletedAt), settings.dateFormat)}</span>
                      ) : (
                        <>
                          <span>{formatDate(new Date(note.updatedAt), settings.dateFormat)}</span>
                          {folderName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{folderName}</span>
                            </>
                          )}
                        </>
                      )}
                    </div>
                    {note.deletedAt ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRestoreNote(note);
                          }}
                          className="rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                          title="Restore note"
                        >
                          Restore
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveToTrash(note);
                        }}
                        aria-label={`Delete ${note.title || 'Untitled Note'}`}
                        title="Move to Trash"
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 rounded p-0.5 text-[var(--text-secondary)] hover:text-[var(--color-error-text)] transition-opacity cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
            </motion.div>
        </div>
        </div>
      </motion.div>
      )}
      </AnimatePresence>

      {/* Right Pane: Rich-Text Editor (expands across full workspace when expandedEditor is true) */}
      <section
        className={`${
          expandedEditor ? 'flex' : mobileShowEditor ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 flex-col`}
      >
        {!selectedNote ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            {filter.type === 'trash' ? (
              <>
                <Trash2 className="h-9 w-9 text-[var(--text-secondary)] opacity-70" />
                <h3 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                  Select a deleted note to inspect, restore, or permanently delete
                </h3>
                <p className="mt-1 text-xs text-[var(--text-secondary)] max-w-xs">
                  Notes moved to Trash stay safe here until you restore them or permanently delete them.
                </p>
              </>
            ) : (
              <>
                <FileText className="h-9 w-9 text-[var(--text-secondary)] opacity-70" />
                <h3 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                  Select a note or create a new one
                </h3>
                <p className="mt-1 text-xs text-[var(--text-secondary)] max-w-xs">
                  Write with rich formatting, organize with folders and tags, and your changes save automatically as you type.
                </p>
                <button
                  type="button"
                  onClick={handleCreateNote}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Note
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            {/* Top actions bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-muted)] px-4 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                {expandedEditor ? (
                  <button
                    type="button"
                    onClick={handleToggleExpanded}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
                    title="Restore normal three-panel layout (Esc)"
                  >
                    <Minimize2 className="h-3.5 w-3.5" />
                    <span>Restore Panels</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setMobileShowEditor(false)}
                    className="md:hidden rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                    aria-label="Back to notes"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                )}

                {!isSelectedTrashed && (
                  <select
                    value={selectedNote.folderId || ''}
                    onChange={(e) =>
                      onSaveNote({
                        ...mergeWithPendingDraft(selectedNote),
                        folderId: e.target.value || null,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="rounded-md border border-[var(--input-border)] bg-[var(--app-background)] px-2 py-1 text-xs text-[var(--text-strong)] focus:border-[var(--focus-ring)] focus:outline-none"
                    aria-label="Move to folder"
                  >
                    <option value="">No folder</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                )}

                <AnimatePresence initial={false}>
                  {feedbackToast ? (
                    <motion.span
                      key={feedbackToast}
                      role="status"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] whitespace-nowrap"
                    >
                      <Check className="h-3 w-3" />
                      {feedbackToast}
                    </motion.span>
                  ) : isSelectedTrashed && selectedNote.deletedAt ? (
                    <motion.span
                      key="trashed"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="text-[11px] text-[var(--text-secondary)] whitespace-nowrap"
                    >
                      {`In Trash · ${formatDate(new Date(selectedNote.deletedAt), settings.dateFormat)}`}
                    </motion.span>
                  ) : null}
                </AnimatePresence>
              </div>

              <div className="flex items-center gap-1 relative">
                {isSelectedTrashed ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleRestoreNote(selectedNote)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          kind: 'permanent-note',
                          id: selectedNote.id,
                          label: selectedNote.title || 'Untitled Note',
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-error)] px-3 py-1.5 text-xs font-medium text-[var(--color-error-fg)] hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Permanently
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleExpanded}
                      title={expandedEditor ? 'Restore normal layout' : 'Expand editor'}
                      aria-label={expandedEditor ? 'Restore normal layout' : 'Expand editor'}
                      className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {expandedEditor ? (
                        <Minimize2 className="h-4 w-4" />
                      ) : (
                        <Maximize2 className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveNote({
                          ...mergeWithPendingDraft(selectedNote),
                          pinned: !selectedNote.pinned,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      title={selectedNote.pinned ? 'Unpin note' : 'Pin note'}
                      className={`rounded-md p-1.5 transition-colors cursor-pointer ${
                        selectedNote.pinned
                          ? 'text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] bg-[var(--accent-primary)]/12'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      <Pin className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateNote(selectedNote)}
                      title="Duplicate note"
                      className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                    >
                      <Copy className="h-4 w-4" />
                    </button>

                    <div ref={exportMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setShowExportMenu((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Export
                      </button>
                      <AnimatePresence>
                        {showExportMenu && (
                          <motion.div
                            key="notes-export-menu"
                            role="menu"
                            aria-label="Export note options"
                            initial={prefersReduced ? { opacity: 0 } : POPOVER_OPTIC_VARIANTS.initial}
                            animate={POPOVER_OPTIC_VARIANTS.animate}
                            exit={prefersReduced ? { opacity: 0 } : POPOVER_OPTIC_VARIANTS.exit}
                            transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
                            className="ld-popover ld-frosted-popover absolute right-0 top-full z-20 mt-1 w-40 origin-top-right rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] py-1 shadow-lg"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                exportNoteAsMarkdown(getEffectiveNoteForExport(selectedNote));
                                setShowExportMenu(false);
                              }}
                              className="block w-full px-3 py-1.5 text-left text-xs text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                            >
                              Markdown (.md)
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                exportNoteAsTxt(getEffectiveNoteForExport(selectedNote));
                                setShowExportMenu(false);
                              }}
                              className="block w-full px-3 py-1.5 text-left text-xs text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                            >
                              Plain text (.txt)
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleMoveToTrash(selectedNote)}
                      title="Move to Trash"
                      aria-label="Move note to Trash"
                      className="rounded-md p-1.5 text-[var(--text-secondary)] hover:text-[var(--color-error-text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {isSelectedTrashed && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-error-border)] bg-[var(--color-error-soft)] px-4 py-2 text-xs text-[var(--color-error-text)]">
                <span>
                  This note is in Trash (read-only). Restore it to continue editing, or delete it permanently.
                </span>
              </div>
            )}

            {/* Formatting Toolbar */}
            {!isSelectedTrashed && (
              <div className="ld-notes-toolbar flex items-center gap-0.5 overflow-x-auto border-b border-[var(--border-muted)] bg-[var(--input-background)]/50 px-3 py-1.5">
                <select
                  onChange={(e) => {
                    handleBlockFormat(e.target.value);
                    e.target.value = 'p';
                  }}
                  defaultValue="p"
                  className="mr-1 rounded-md border border-[var(--input-border)] bg-[var(--surface-card)] px-2 py-1 text-xs text-[var(--text-strong)] focus:outline-none cursor-pointer"
                  aria-label="Text style"
                >
                  <option value="p">Paragraph</option>
                  <option value="h1">Heading 1</option>
                  <option value="h2">Heading 2</option>
                  <option value="h3">Heading 3</option>
                  <option value="blockquote">Quote</option>
                  <option value="pre">Code block</option>
                </select>

                {[
                  { icon: <Bold className="h-3.5 w-3.5" />, label: 'Bold', cmd: 'bold' },
                  { icon: <Italic className="h-3.5 w-3.5" />, label: 'Italic', cmd: 'italic' },
                  { icon: <Underline className="h-3.5 w-3.5" />, label: 'Underline', cmd: 'underline' },
                  { icon: <Strikethrough className="h-3.5 w-3.5" />, label: 'Strikethrough', cmd: 'strikeThrough' },
                ].map((btn) => (
                  <button
                    key={btn.cmd}
                    type="button"
                    title={btn.label}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execCommand(btn.cmd);
                    }}
                    className="rounded-md p-1.5 text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
                  >
                    {btn.icon}
                  </button>
                ))}

                <span className="mx-1 h-4 w-px bg-[var(--border-muted)] shrink-0" />

                {[
                  { icon: <List className="h-3.5 w-3.5" />, label: 'Bullet list', cmd: 'insertUnorderedList' },
                  { icon: <ListOrdered className="h-3.5 w-3.5" />, label: 'Numbered list', cmd: 'insertOrderedList' },
                  { icon: <Quote className="h-3.5 w-3.5" />, label: 'Blockquote', cmd: 'blockquote' },
                  { icon: <Code className="h-3.5 w-3.5" />, label: 'Code block', cmd: 'pre' },
                ].map((btn) => (
                  <button
                    key={btn.cmd}
                    type="button"
                    title={btn.label}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (btn.cmd === 'blockquote' || btn.cmd === 'pre') {
                        handleBlockFormat(btn.cmd);
                      } else {
                        execCommand(btn.cmd);
                      }
                    }}
                    className="rounded-md p-1.5 text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
                  >
                    {btn.icon}
                  </button>
                ))}

                <span className="mx-1 h-4 w-px bg-[var(--border-muted)] shrink-0" />

                {[
                  { icon: <Undo2 className="h-3.5 w-3.5" />, label: 'Undo', cmd: 'undo' },
                  { icon: <Redo2 className="h-3.5 w-3.5" />, label: 'Redo', cmd: 'redo' },
                  { icon: <RemoveFormatting className="h-3.5 w-3.5" />, label: 'Clear formatting', cmd: 'removeFormat' },
                ].map((btn) => (
                  <button
                    key={btn.cmd}
                    type="button"
                    title={btn.label}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execCommand(btn.cmd);
                    }}
                    className="rounded-md p-1.5 text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
                  >
                    {btn.icon}
                  </button>
                ))}
              </div>
            )}

            {/* Editor Surface */}
            <motion.div
              key={selectedNote.id}
              initial={prefersReduced ? false : { opacity: 0.9 }}
              animate={{ opacity: 1 }}
              transition={prefersReduced ? { duration: 0 } : MICRO_TRANSITION}
              className="flex-1 min-h-0 overflow-y-auto px-6 sm:px-10 py-6"
            >
              <div className={`mx-auto transition-[max-width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${expandedEditor ? 'max-w-5xl' : 'max-w-3xl'}`}>
                <input
                  ref={titleInputRef}
                  type="text"
                  readOnly={isSelectedTrashed}
                  value={titleDraft}
                  onChange={(e) => handleTitleChange(e.target.value)}
                  onBlur={handleEditorBlur}
                  spellCheck={autoCorrectEnabled}
                  autoCorrect={autoCorrectEnabled ? 'on' : 'off'}
                  autoCapitalize={autoCorrectEnabled ? 'sentences' : 'off'}
                  placeholder="Untitled Note"
                  className="w-full bg-transparent font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none"
                />

                {/* Tags inline row */}
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                  <Tag className="h-3.5 w-3.5 shrink-0" />
                  {selectedNote.tags.map((tag) => (
                    <span key={tag} className="inline-flex items-center gap-1 text-[var(--text-strong)]">
                      #{tag}
                      {!isSelectedTrashed && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(tag)}
                          className="text-[var(--text-secondary)] hover:text-[var(--color-error-text)] cursor-pointer"
                          aria-label={`Remove tag ${tag}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                  {!isSelectedTrashed && (
                    <form onSubmit={handleAddTag} className="inline-flex items-center">
                      <input
                        type="text"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        placeholder="+ Add tag"
                        className="w-24 bg-transparent text-xs text-[var(--text-strong)] placeholder:text-[var(--text-secondary)] focus:outline-none"
                      />
                    </form>
                  )}
                </div>

                <div
                  ref={editorRef}
                  contentEditable={!isSelectedTrashed}
                  suppressContentEditableWarning
                  onInput={handleContentInput}
                  onBlur={handleEditorBlur}
                  spellCheck={autoCorrectEnabled}
                  autoCorrect={autoCorrectEnabled ? 'on' : 'off'}
                  autoCapitalize={autoCorrectEnabled ? 'sentences' : 'off'}
                  data-placeholder="Start writing your note..."
                  className="lifedesk-editor mt-6 min-h-[300px] text-[var(--text-primary)]"
                />
              </div>
            </motion.div>

            {/* Footer metadata */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-muted)] px-5 py-2 text-[11px] text-[var(--text-secondary)]">
              <div className="flex items-center gap-2">
                <span>Created {formatDate(new Date(selectedNote.createdAt), settings.dateFormat)}</span>
                <span aria-hidden="true">·</span>
                <span>Modified {formatDate(new Date(selectedNote.updatedAt), settings.dateFormat)}</span>
              </div>
              <div className="font-mono tabular-nums">
                {wordCount.words} words · {wordCount.chars} chars
              </div>
            </div>
          </>
        )}
      </section>

      {/* Fixed-position three-dot menu (never clipped by scroll container) */}
      <AnimatePresence>
        {noteMenu && menuTargetNote && (
          <motion.div
            key="note-context-menu"
            ref={noteMenuRef}
            role="menu"
            initial={prefersReduced ? false : { opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            transition={prefersReduced ? { duration: 0 } : SPRING_POPOVER}
            style={{
              position: 'fixed',
              left: `${noteMenu.left}px`,
              top: `${noteMenu.top}px`,
              transform: noteMenu.openUp ? 'translateY(-100%)' : undefined,
              transformOrigin: noteMenu.openUp ? 'bottom right' : 'top right',
            }}
            className="ld-popover z-50 w-48 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-elevated)] p-1 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
          {menuTargetNote.deletedAt ? (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleRestoreNote(menuTargetNote)}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                Restore
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setNoteMenu(null);
                  setConfirmDelete({
                    kind: 'permanent-note',
                    id: menuTargetNote.id,
                    label: menuTargetNote.title || 'Untitled Note',
                  });
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--color-error-text)] hover:bg-[var(--color-error-soft)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Permanently Delete
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  void handleCopyNoteText(menuTargetNote);
                  setNoteMenu(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                Copy Note
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  exportNoteAsMarkdown(getEffectiveNoteForExport(menuTargetNote));
                  setNoteMenu(null);
                  showToast('Exported as .md');
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                Export Note (.md)
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  exportNoteAsTxt(getEffectiveNoteForExport(menuTargetNote));
                  setNoteMenu(null);
                  showToast('Exported as .txt');
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                Export Note (.txt)
              </button>
              <div className="my-1 border-t border-[var(--border-muted)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => handleMoveToTrash(menuTargetNote)}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--color-error-text)] hover:bg-[var(--color-error-soft)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </>
          )}
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={!!confirmDelete}
        title={
          confirmDelete?.kind === 'folder'
            ? 'Delete folder?'
            : 'Permanently delete note?'
        }
        description={
          confirmDelete?.kind === 'folder'
            ? `Folder "${confirmDelete.label}" will be removed. Notes inside will be kept under All Notes.`
            : `"${confirmDelete?.label}" will be permanently deleted from local storage. This action cannot be undone.`
        }
        confirmLabel={confirmDelete?.kind === 'folder' ? 'Delete Folder' : 'Permanently Delete'}
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (!confirmDelete) return;
          if (confirmDelete.kind === 'permanent-note') {
            onDeleteNote(confirmDelete.id);
            showToast('Deleted permanently');
          } else {
            onDeleteFolder(confirmDelete.id);
            if (filter.type === 'folder' && filter.folderId === confirmDelete.id) {
              setFilter({ type: 'all' });
            }
          }
          setConfirmDelete(null);
        }}
      />
    </div>
  );
});
