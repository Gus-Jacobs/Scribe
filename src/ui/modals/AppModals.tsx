import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { AppInfo, RecoveryEntry } from '../../global';
import { RELEASE_NOTES } from '../../data/tutorials';
import Modal, { inputClass, primaryButton, secondaryButton } from '../Modal';
import { toast } from '../toast';

export const FORMSPREE_ENDPOINT = 'https://formspree.io/f/xbdevyeo';

export const AboutModal = ({ onClose, onWhatsNew }: { onClose: () => void; onWhatsNew: () => void }) => {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [pandoc, setPandoc] = useState<boolean | null>(null);

  useEffect(() => {
    window.api.getAppInfo().then(setInfo).catch(() => undefined);
    window.api.getCapabilities().then(c => setPandoc(c.pandoc)).catch(() => undefined);
  }, []);

  const checkUpdates = async () => {
    setChecking(true);
    try {
      const result = await window.api.checkForUpdates();
      if (!result.supported) {
        toast(result.reason === 'dev' ? 'Updates apply to installed builds only.' : 'Automatic updates aren’t set up for this build.', { type: 'info' });
      } else {
        toast('Checking for updates…', { type: 'info' });
      }
    } catch {
      toast('Could not check for updates.', { type: 'error' });
    } finally {
      setChecking(false);
    }
  };

  return (
    <Modal onClose={onClose}>
      <div className="flex items-center gap-2">
        <span className="text-2xl">✒️</span>
        <h2 className="text-xl font-bold">Scribe</h2>
      </div>
      <p className="my-2 text-sm opacity-70">A free word processor that works offline.</p>
      <div className="text-sm space-y-1 mt-3">
        <p>
          <span className="font-medium">Version:</span> {info?.version ?? '…'}
        </p>
        {info && (
          <p className="opacity-60">
            {info.platform}/{info.arch} · Electron {info.electron}
          </p>
        )}
        {pandoc !== null && (
          <p className="opacity-60">
            OpenDocument / RTF support: {pandoc ? 'available (Pandoc found)' : 'not installed'}
            {!pandoc && (
              <>
                {' · '}
                <button className="text-blue-600 dark:text-blue-400 hover:underline" onClick={() => window.api.openExternal('https://pandoc.org/installing.html')}>
                  get Pandoc
                </button>
              </>
            )}
          </p>
        )}
      </div>
      <div className="flex flex-wrap justify-between items-center gap-2 mt-5">
        <div className="flex gap-2">
          <button onClick={checkUpdates} disabled={checking} className={`${secondaryButton} flex items-center gap-2 text-sm`}>
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} /> {checking ? 'Checking…' : 'Check for updates'}
          </button>
          <button onClick={onWhatsNew} className={`${secondaryButton} text-sm`}>
            What’s new
          </button>
        </div>
        <button onClick={onClose} className={primaryButton}>
          Close
        </button>
      </div>
    </Modal>
  );
};

const CONTACT_TYPES = ['Bug report', 'Feature request', 'Question', 'Other'];

export const FeedbackModal = ({ onClose, initialType }: { onClose: () => void; initialType?: string }) => {
  const [type, setType] = useState(initialType ?? CONTACT_TYPES[0]);
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!message.trim() || sending) return;
    setSending(true);
    try {
      const info = await window.api.getAppInfo().catch(() => null);
      const res = await fetch(FORMSPREE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          email: email.trim() || undefined,
          _subject: `Scribe — ${type}`,
          type,
          message: message.trim(),
          appVersion: info?.version,
          platform: info ? `${info.platform}/${info.arch}` : undefined,
        }),
      });
      if (res.ok) {
        toast('Message sent — thank you!', { type: 'success' });
        onClose();
      } else {
        const data = await res.json().catch(() => null);
        toast(data?.errors?.[0]?.message ?? 'Could not send. Please try again.', { type: 'error' });
      }
    } catch {
      toast('Couldn’t send — check your internet connection.', { type: 'error' });
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal onClose={onClose} title="Send feedback">
      <p className="text-sm opacity-70 -mt-2">Found a bug or want a feature? It goes straight to the team.</p>
      <div className="mt-4 space-y-3">
        <div>
          <label className="block text-sm font-medium mb-1" htmlFor="fb-type">Type</label>
          <select id="fb-type" value={type} onChange={e => setType(e.target.value)} className={inputClass}>
            {CONTACT_TYPES.map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1" htmlFor="fb-email">
            Your email <span className="opacity-50 font-normal">(optional, so we can reply)</span>
          </label>
          <input id="fb-email" type="email" value={email} placeholder="you@example.com" onChange={e => setEmail(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1" htmlFor="fb-msg">Message</label>
          <textarea
            id="fb-msg"
            value={message}
            placeholder="What happened, or what would you like to see?"
            rows={5}
            onChange={e => setMessage(e.target.value)}
            className={`${inputClass} resize-none`}
          />
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className={secondaryButton}>Cancel</button>
        <button onClick={submit} disabled={!message.trim() || sending} className={primaryButton}>
          {sending ? 'Sending…' : 'Send'}
        </button>
      </div>
    </Modal>
  );
};

export const WhatsNewModal = ({
  version,
  onClose,
  onShowTutorial,
}: {
  version: string;
  onClose: () => void;
  onShowTutorial: (id: string) => void;
}) => {
  const release = RELEASE_NOTES.find(r => r.version === version) ?? RELEASE_NOTES[0];
  return (
    <Modal onClose={onClose} size="lg">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-2xl">🎉</span>
        <h2 className="text-xl font-bold">What’s new in Scribe {release.version}</h2>
      </div>
      <p className="text-sm opacity-70 mb-4">Tips will point out new features as you come across them. Click “Show me” to see one now.</p>
      <ul className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
        {release.notes.map(note => (
          <li key={note.title} className="flex gap-3">
            <span className="mt-1.5 w-2 h-2 rounded-full bg-blue-600 shrink-0" />
            <div className="flex-1">
              <div className="font-semibold text-sm">{note.title}</div>
              <div className="text-sm opacity-75">{note.body}</div>
            </div>
            {note.tutorial && (
              <button
                className="self-start text-xs px-2 py-1 rounded-md border border-blue-500 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 whitespace-nowrap"
                onClick={() => {
                  onClose();
                  onShowTutorial(note.tutorial!);
                }}
              >
                Show me
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex justify-end mt-5">
        <button className={primaryButton} onClick={onClose} autoFocus>
          Start writing
        </button>
      </div>
    </Modal>
  );
};

export const WelcomeModal = ({ onClose, onTemplates }: { onClose: () => void; onTemplates: () => void }) => (
  <Modal onClose={onClose} size="lg">
    <div className="text-center">
      <div className="text-4xl mb-2">✒️</div>
      <h2 className="text-2xl font-bold">Welcome to Scribe</h2>
      <p className="opacity-70 mt-1">A free word processor that works offline and opens Word files.</p>
    </div>
    <div className="grid sm:grid-cols-3 gap-3 mt-6 text-sm">
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
        <div className="font-semibold mb-1">Just start typing</div>
        <div className="opacity-70">Select text to format it. Tab indents, Ctrl+B bolds, Ctrl+/ lists every shortcut.</div>
      </div>
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
        <div className="font-semibold mb-1">Your work is safe</div>
        <div className="opacity-70">Scribe backs up as you go, and brings your document back if anything goes wrong.</div>
      </div>
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
        <div className="font-semibold mb-1">Works with Word</div>
        <div className="opacity-70">Open and save .docx, export PDF, Markdown and more from the File tab.</div>
      </div>
    </div>
    <p className="text-xs opacity-60 text-center mt-4">Look for the blue tips: they show up once to explain each feature. The 💡 button replays them.</p>
    <div className="flex justify-center gap-2 mt-5">
      <button
        className={secondaryButton}
        onClick={() => {
          onClose();
          onTemplates();
        }}
      >
        Browse templates
      </button>
      <button className={primaryButton} onClick={onClose} autoFocus>
        Start with a blank page
      </button>
    </div>
  </Modal>
);

const timeAgo = (ms: number): string => {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ms).toLocaleString();
};

/**
 * Asked before a file is opened or a new document started over unsaved changes.
 * (An empty or already-saved document is simply replaced, with no question.)
 */
export const SaveChangesModal = ({
  fileName,
  next,
  onSave,
  onDiscard,
  onNewWindow,
  onCancel,
}: {
  fileName: string;
  next: 'open' | 'new';
  onSave: () => void;
  onDiscard: () => void;
  onNewWindow: () => void;
  onCancel: () => void;
}) => (
  <Modal onClose={onCancel} title="Save changes?">
    <p className="text-sm opacity-80 mb-5">
      Do you want to save your changes to <span className="font-semibold">{fileName}</span> before{' '}
      {next === 'open' ? 'opening the other file' : 'starting a new document'}? You can also keep this document and{' '}
      {next === 'open' ? 'open the file' : 'start the new one'} in a new window.
    </p>
    <div className="flex flex-wrap items-center gap-2">
      <button className={secondaryButton} onClick={onNewWindow}>
        Open in new window
      </button>
      <div className="flex-1" />
      <button className="px-4 py-2 rounded-lg text-red-600 hover:bg-red-500/10 font-medium" onClick={onDiscard}>
        Delete changes
      </button>
      <button className={primaryButton} onClick={onSave} autoFocus>
        Save
      </button>
    </div>
  </Modal>
);

export const RecoveryModal = ({
  entries,
  onRestore,
  onDiscard,
  onClose,
}: {
  entries: RecoveryEntry[];
  onRestore: (entry: RecoveryEntry) => void;
  onDiscard: (entry: RecoveryEntry) => void;
  onClose: () => void;
}) => (
  <Modal onClose={onClose} size="lg">
    <div className="flex items-center gap-2 mb-1">
      <span className="text-2xl">🛟</span>
      <h2 className="text-xl font-bold">Recover unsaved work</h2>
    </div>
    <p className="text-sm opacity-70 mb-4">
      Scribe closed before {entries.length === 1 ? 'this document was' : 'these documents were'} saved. Restore to keep working, or discard {entries.length === 1 ? 'it' : 'them'}.
    </p>
    <ul className="space-y-2 max-h-[55vh] overflow-y-auto">
      {entries.map(entry => (
        <li key={entry.id} className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 flex gap-3 items-start">
          <div className="flex-1 min-w-0">
            <div className="font-medium truncate">{entry.fileName}</div>
            <div className="text-xs opacity-60">
              Backed up {timeAgo(entry.savedAt)} · {entry.words.toLocaleString()} words
            </div>
            {entry.preview && <div className="text-sm opacity-75 mt-1 line-clamp-2">{entry.preview}</div>}
          </div>
          <div className="flex flex-col gap-1.5 shrink-0">
            <button className={`${primaryButton} text-sm !py-1.5`} onClick={() => onRestore(entry)}>
              Restore
            </button>
            <button className="text-xs px-2 py-1 rounded text-red-600 hover:bg-red-500/10" onClick={() => onDiscard(entry)}>
              Discard
            </button>
          </div>
        </li>
      ))}
    </ul>
    <div className="flex justify-end mt-5">
      <button className={secondaryButton} onClick={onClose}>
        Decide later
      </button>
    </div>
  </Modal>
);
