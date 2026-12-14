import { Building2, Clock, Plus, Search, Trash2, UserCheck, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { isValidEmailAddress } from '../../lib/gmail';
import { Badge, Button } from '../ui/Primitives';

export type RecipientCategory = 'TO' | 'CC' | 'BCC';

export interface SelectedRecipient {
  email: string;
  name: string;
  category: RecipientCategory;
}

export interface ProjectContactItem {
  id: string;
  name: string;
  email: string;
  organization?: string;
}

export interface WorkspaceMemberContact {
  userId: string;
  name: string;
  email: string;
  workspaceRole: string;
}

export interface RecentRecipientItem {
  email: string;
  name: string;
  lastUsedAt: string;
}

interface RecipientPickerProps {
  selected: SelectedRecipient[];
  onChange: (next: SelectedRecipient[]) => void;
  workspaceMembers: WorkspaceMemberContact[];
  projectContacts: ProjectContactItem[];
  recentRecipients: RecentRecipientItem[];
  canManageContacts: boolean;
  onSaveProjectContact: (contact: {
    name: string;
    email: string;
    organization?: string;
  }) => Promise<void>;
  onDeleteProjectContact: (contactId: string) => Promise<void>;
  onRecipientPicked?: (recipient: { email: string; name: string }) => void;
}

const CATEGORIES: RecipientCategory[] = ['TO', 'CC', 'BCC'];

function categoryBadgeVariant(cat: RecipientCategory): 'brand' | 'green' | 'amber' {
  if (cat === 'TO') return 'brand';
  if (cat === 'CC') return 'green';
  return 'amber';
}

export function RecipientPicker({
  selected,
  onChange,
  workspaceMembers,
  projectContacts,
  recentRecipients,
  canManageContacts,
  onSaveProjectContact,
  onDeleteProjectContact,
  onRecipientPicked,
}: RecipientPickerProps) {
  const [activeCategory, setActiveCategory] = useState<RecipientCategory>('TO');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualOrg, setManualOrg] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savingContact, setSavingContact] = useState(false);

  const selectedEmailSet = useMemo(
    () => new Set(selected.map((r) => r.email.toLowerCase())),
    [selected]
  );

  const addRecipient = (email: string, name: string, category = activeCategory) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmailAddress(cleanEmail)) {
      setValidationError('Enter a valid email address.');
      return false;
    }
    if (selectedEmailSet.has(cleanEmail)) {
      setValidationError(`${cleanEmail} is already added.`);
      return false;
    }
    setValidationError(null);
    onChange([...selected, { email: cleanEmail, name: name.trim(), category }]);
    onRecipientPicked?.({ email: cleanEmail, name: name.trim() });
    return true;
  };

  const removeRecipient = (email: string) => {
    const clean = email.toLowerCase();
    onChange(selected.filter((r) => r.email.toLowerCase() !== clean));
  };

  const moveRecipient = (email: string, nextCategory: RecipientCategory) => {
    const clean = email.toLowerCase();
    onChange(
      selected.map((r) =>
        r.email.toLowerCase() === clean ? { ...r, category: nextCategory } : r
      )
    );
  };

  const handleUseOnce = () => {
    if (addRecipient(manualEmail, manualName || manualEmail.split('@')[0], activeCategory)) {
      setManualEmail('');
      setManualName('');
      setManualOrg('');
    }
  };

  const handleSaveAndAdd = async () => {
    const cleanEmail = manualEmail.trim().toLowerCase();
    if (!isValidEmailAddress(cleanEmail)) {
      setValidationError('Enter a valid email address before saving.');
      return;
    }
    const cleanName = manualName.trim() || cleanEmail.split('@')[0];
    setSavingContact(true);
    setValidationError(null);
    try {
      await onSaveProjectContact({
        name: cleanName,
        email: cleanEmail,
        organization: manualOrg.trim(),
      });
      if (!selectedEmailSet.has(cleanEmail)) {
        addRecipient(cleanEmail, cleanName, activeCategory);
      }
      setManualEmail('');
      setManualName('');
      setManualOrg('');
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Failed to save contact');
    } finally {
      setSavingContact(false);
    }
  };

  const query = search.trim().toLowerCase();
  const match = (name: string, email: string, org = '') =>
    !query ||
    name.toLowerCase().includes(query) ||
    email.toLowerCase().includes(query) ||
    org.toLowerCase().includes(query);

  const filteredWs = workspaceMembers.filter((m) => match(m.name, m.email));
  const filteredProject = projectContacts.filter((c) =>
    match(c.name, c.email, c.organization || '')
  );
  const filteredRecent = recentRecipients.filter((r) => match(r.name, r.email));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium text-ink-secondary">Recipients</span>
          <div className="inline-flex rounded-md border border-line bg-surface-subtle p-0.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                  activeCategory === cat
                    ? 'bg-surface-elevated text-ink shadow-sm'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => setPickerOpen((o) => !o)}
        >
          <Plus className="h-3.5 w-3.5" />
          {pickerOpen ? 'Hide Contacts' : 'Add Recipients'}
        </Button>
      </div>

      {/* Selected Recipient Chips */}
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded-lg border border-line bg-surface-subtle/40 p-2">
          {selected.map((r) => (
            <div
              key={r.email}
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1 text-[11px]"
            >
              <Badge variant={categoryBadgeVariant(r.category)}>{r.category}</Badge>
              <span className="font-medium text-ink">{r.name || r.email}</span>
              {r.name && r.name !== r.email && (
                <span className="hidden text-ink-muted sm:inline">&lt;{r.email}&gt;</span>
              )}
              <select
                aria-label={`Category for ${r.email}`}
                value={r.category}
                onChange={(e) => moveRecipient(r.email, e.target.value as RecipientCategory)}
                className="rounded border border-line bg-surface-subtle px-1 py-0.5 text-[10px] text-ink"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label={`Remove ${r.email}`}
                onClick={() => removeRecipient(r.email)}
                className="text-ink-muted hover:text-rose-500"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Expandable Recipient Popup Panel */}
      {pickerOpen && (
        <div
          className="space-y-3 rounded-xl border border-line bg-surface-elevated p-3 shadow-sm"
          role="region"
          aria-label="Recipient selector"
        >
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search contacts to add to ${activeCategory}…`}
              aria-label="Search contacts"
              className="w-full rounded-lg border border-line bg-surface py-1.5 pl-8 pr-3 text-xs text-ink focus:border-brand-500 focus:outline-none"
            />
          </div>

          <div className="max-h-48 space-y-3 overflow-y-auto pr-1 text-xs">
            {/* Project Contacts */}
            {filteredProject.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  <UserCheck className="h-3 w-3" />
                  Project Contacts
                </div>
                {filteredProject.map((c) => {
                  const already = selectedEmailSet.has(c.email.toLowerCase());
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-surface-subtle"
                    >
                      <button
                        type="button"
                        disabled={already}
                        onClick={() => addRecipient(c.email, c.name, activeCategory)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:opacity-50"
                      >
                        <span className="truncate font-medium text-ink">{c.name}</span>
                        <span className="truncate text-[11px] text-ink-muted">{c.email}</span>
                        {c.organization && (
                          <span className="hidden items-center gap-0.5 text-[10px] text-ink-muted sm:inline-flex">
                            <Building2 className="h-2.5 w-2.5" />
                            {c.organization}
                          </span>
                        )}
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        {already && <span className="text-[10px] text-emerald-600">Added</span>}
                        {canManageContacts && (
                          <button
                            type="button"
                            aria-label={`Delete contact ${c.email}`}
                            onClick={() => void onDeleteProjectContact(c.id)}
                            className="p-0.5 text-ink-muted hover:text-rose-500"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Workspace Members */}
            {filteredWs.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  <Users className="h-3 w-3" />
                  Workspace Members
                </div>
                {filteredWs.map((m) => {
                  const already = selectedEmailSet.has(m.email.toLowerCase());
                  return (
                    <button
                      key={m.userId}
                      type="button"
                      disabled={already}
                      onClick={() => addRecipient(m.email, m.name, activeCategory)}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left hover:bg-surface-subtle disabled:opacity-50"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium text-ink">{m.name}</span>
                        <span className="truncate text-[11px] text-ink-muted">{m.email}</span>
                      </div>
                      <span className="text-[10px] text-ink-muted">
                        {already ? 'Added' : activeCategory}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Recent Recipients (Private) */}
            {filteredRecent.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  <Clock className="h-3 w-3" />
                  Your Recent Recipients
                </div>
                {filteredRecent.map((r) => {
                  const already = selectedEmailSet.has(r.email.toLowerCase());
                  return (
                    <button
                      key={r.email}
                      type="button"
                      disabled={already}
                      onClick={() => addRecipient(r.email, r.name || r.email, activeCategory)}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left hover:bg-surface-subtle disabled:opacity-50"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium text-ink">{r.name || r.email}</span>
                        {r.name && r.name !== r.email && (
                          <span className="truncate text-[11px] text-ink-muted">{r.email}</span>
                        )}
                      </div>
                      <span className="text-[10px] text-ink-muted">
                        {already ? 'Added' : activeCategory}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {filteredProject.length === 0 &&
              filteredWs.length === 0 &&
              filteredRecent.length === 0 && (
                <p className="py-2 text-center text-[11px] text-ink-muted">
                  No matching saved contacts. Enter an email manually below.
                </p>
              )}
          </div>

          {/* Manual Email Entry */}
          <div className="space-y-2 border-t border-line pt-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
              Manual Recipient ({activeCategory})
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="email"
                value={manualEmail}
                onChange={(e) => {
                  setManualEmail(e.target.value);
                  setValidationError(null);
                }}
                placeholder="client@company.com"
                aria-label="Manual recipient email"
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
              />
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Name (optional)"
                aria-label="Manual recipient name"
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
              />
              <input
                type="text"
                value={manualOrg}
                onChange={(e) => setManualOrg(e.target.value)}
                placeholder="Company (optional)"
                aria-label="Manual recipient company"
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
              />
            </div>

            {validationError && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400">{validationError}</p>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={handleUseOnce}>
                Use once
              </Button>
              {canManageContacts && (
                <Button
                  type="button"
                  size="sm"
                  loading={savingContact}
                  onClick={() => void handleSaveAndAdd()}
                >
                  Save as project contact
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
