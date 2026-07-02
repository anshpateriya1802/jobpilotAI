"use client";
import { useState } from "react";
import { toast } from "sonner";
import {
  useHRContacts,
  useScrapeHRContacts,
  useSendInvite,
  useDeleteHRContact,
  useUpdateHRContact,
  useBulkInvite,
  useBulkDelete,
} from "@/hooks/useHRContacts";
import { HRContact, ConnectionStatus } from "@/types";

// ── Status badge ──────────────────────────────────────────────────────────────

const STATUS_STYLES: Record<ConnectionStatus, string> = {
  not_sent: "bg-white/5 text-white/40 border-white/10",
  pending: "bg-yellow-500/10 text-yellow-300 border-yellow-500/20",
  connected: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
  declined: "bg-red-500/10 text-red-300 border-red-500/20",
};
const STATUS_LABEL: Record<ConnectionStatus, string> = {
  not_sent: "Not sent",
  pending: "Pending",
  connected: "Connected",
  declined: "Declined",
};

function StatusBadge({ status }: { status: ConnectionStatus }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${STATUS_STYLES[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

// ── Contact card ──────────────────────────────────────────────────────────────

function ContactCard({
  contact,
  selected,
  onSelect,
  onInvite,
  onDelete,
  onEdit,
  sending,
}: {
  contact: HRContact;
  selected: boolean;
  onSelect: () => void;
  onInvite: () => void;
  onDelete: () => void;
  onEdit: () => void;
  sending: boolean;
}) {
  return (
    <div className={`relative rounded-xl border transition-all duration-200 p-4 ${
      selected ? "border-violet-500/40 bg-violet-500/5" : "border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04]"
    }`}>
      <div className="flex items-start gap-3">
        {/* Checkbox */}
        <button
          onClick={onSelect}
          className={`mt-0.5 shrink-0 w-4 h-4 rounded border transition-colors ${
            selected ? "bg-violet-500 border-violet-500" : "border-white/20 hover:border-violet-400"
          } flex items-center justify-center`}
        >
          {selected && (
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
              <path d="M2 6l3 3 5-5" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>

        {/* Avatar */}
        <div className="shrink-0 w-10 h-10 rounded-full bg-gradient-to-br from-violet-500/30 to-pink-500/30 border border-white/10 flex items-center justify-center text-white/70 text-sm font-bold">
          {contact.name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2)}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-white/90 truncate">{contact.name}</span>
            <StatusBadge status={contact.connection_status} />
          </div>
          {contact.title && (
            <p className="text-xs text-white/50 mt-0.5 truncate">{contact.title}</p>
          )}
          <p className="text-xs text-violet-300/70 mt-0.5 font-medium">{contact.company}</p>

          {/* Contact details row */}
          <div className="flex items-center gap-3 mt-2 flex-wrap">
            {contact.email && (
              <a href={`mailto:${contact.email}`} className="flex items-center gap-1 text-[11px] text-white/40 hover:text-white/70 transition-colors">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 7L2 7"/></svg>
                {contact.email}
              </a>
            )}
            {contact.phone && (
              <a href={`tel:${contact.phone}`} className="flex items-center gap-1 text-[11px] text-white/40 hover:text-white/70 transition-colors">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.19 6.18 19.79 19.79 0 0 1 7.12 2.2 2 2 0 0 1 9.12 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L13.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 27 16.92z"/></svg>
                {contact.phone}
              </a>
            )}
            {contact.location && (
              <span className="flex items-center gap-1 text-[11px] text-white/30">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                {contact.location}
              </span>
            )}
          </div>

          {contact.about && (
            <p className="text-[11px] text-white/30 mt-2 line-clamp-2">{contact.about}</p>
          )}
        </div>

        {/* Actions */}
        <div className="shrink-0 flex items-center gap-1.5 ml-2">
          {contact.profile_url && (
            <a
              href={contact.profile_url}
              target="_blank"
              rel="noopener noreferrer"
              className="w-7 h-7 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] flex items-center justify-center text-white/40 hover:text-[#0A66C2] transition-all"
              title="View LinkedIn profile"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/></svg>
            </a>
          )}
          <button
            onClick={onEdit}
            className="w-7 h-7 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] flex items-center justify-center text-white/40 hover:text-white/70 transition-all"
            title="Edit notes"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          {contact.connection_status === "not_sent" && (
            <button
              onClick={onInvite}
              disabled={sending}
              className="px-2.5 py-1.5 rounded-lg bg-violet-600/80 hover:bg-violet-600 text-white text-[11px] font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {sending ? "Sending…" : "Connect"}
            </button>
          )}
          <button
            onClick={onDelete}
            className="w-7 h-7 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-red-500/10 flex items-center justify-center text-white/30 hover:text-red-400 transition-all"
            title="Delete"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Edit modal ────────────────────────────────────────────────────────────────

function EditModal({
  contact,
  onClose,
}: {
  contact: HRContact;
  onClose: () => void;
}) {
  const update = useUpdateHRContact();
  const [notes, setNotes] = useState(contact.notes || "");
  const [email, setEmail] = useState(contact.email || "");
  const [phone, setPhone] = useState(contact.phone || "");
  const [status, setStatus] = useState<ConnectionStatus>(contact.connection_status);

  const save = async () => {
    await update.mutateAsync({
      id: contact.id,
      data: { notes, email: email || null, phone: phone || null, connection_status: status },
    });
    toast.success("Contact updated");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#0e0c1e] border border-white/[0.08] rounded-2xl p-6 shadow-2xl">
        <h3 className="text-base font-semibold text-white mb-4">{contact.name}</h3>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-white/40 mb-1 block">Email</label>
            <input
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white/80 focus:outline-none focus:border-violet-500/50"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@company.com"
            />
          </div>
          <div>
            <label className="text-xs text-white/40 mb-1 block">Phone</label>
            <input
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white/80 focus:outline-none focus:border-violet-500/50"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 555 000 0000"
            />
          </div>
          <div>
            <label className="text-xs text-white/40 mb-1 block">Connection status</label>
            <select
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white/80 focus:outline-none focus:border-violet-500/50"
              value={status}
              onChange={(e) => setStatus(e.target.value as ConnectionStatus)}
            >
              <option value="not_sent">Not sent</option>
              <option value="pending">Pending</option>
              <option value="connected">Connected</option>
              <option value="declined">Declined</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-white/40 mb-1 block">Notes</label>
            <textarea
              rows={3}
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white/80 focus:outline-none focus:border-violet-500/50 resize-none"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Personal notes…"
            />
          </div>
        </div>
        <div className="flex gap-2 mt-5">
          <button
            onClick={onClose}
            className="flex-1 py-2 rounded-lg border border-white/10 text-white/50 text-sm hover:border-white/20 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={save}
            disabled={update.isPending}
            className="flex-1 py-2 rounded-lg bg-violet-600 text-white text-sm font-semibold hover:bg-violet-500 transition-colors disabled:opacity-50"
          >
            {update.isPending ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function HRContactsPage() {
  const [companyFilter, setCompanyFilter] = useState("");
  const [scrapeCompany, setScrapeCompany] = useState("");
  const [scrapeKeywords, setScrapeKeywords] = useState("HR recruiter talent acquisition hiring manager");
  const [fetchDetails, setFetchDetails] = useState(false);
  const [role, setRole] = useState("software engineer");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editContact, setEditContact] = useState<HRContact | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [showScrapePanel, setShowScrapePanel] = useState(false);

  const { data, isLoading } = useHRContacts(companyFilter || undefined);
  const scrape = useScrapeHRContacts();
  const sendInvite = useSendInvite();
  const deleteContact = useDeleteHRContact();
  const bulkInvite = useBulkInvite();
  const bulkDelete = useBulkDelete();

  const contacts = data?.items ?? [];
  const total = data?.total ?? 0;

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleScrape = async () => {
    if (!scrapeCompany.trim()) { toast.error("Enter a company name"); return; }
    const t = toast.loading(`Scanning ${scrapeCompany} people tab…`);
    try {
      const res = await scrape.mutateAsync({
        company: scrapeCompany.trim(),
        keywords: scrapeKeywords,
        max_results: 20,
        fetch_profile_details: fetchDetails,
      });
      toast.success(`Found ${res.total} HR contacts`, { id: t });
      setShowScrapePanel(false);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.response?.data?.message || err?.message || "Scrape failed";
      toast.error(typeof msg === "string" ? msg : JSON.stringify(msg), { id: t });
    }
  };

  const handleInvite = async (contact: HRContact) => {
    setSendingId(contact.id);
    try {
      await sendInvite.mutateAsync({ id: contact.id, role });
      toast.success(`Invite sent to ${contact.name}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || err?.response?.data?.message || "Failed to send invite");
    } finally {
      setSendingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteContact.mutateAsync(id);
    toast.success("Deleted");
  };

  const handleBulkInvite = async () => {
    if (selected.size === 0) { toast.error("Select contacts first"); return; }
    const t = toast.loading(`Sending ${selected.size} invites…`);
    try {
      const res = await bulkInvite.mutateAsync({ contact_ids: Array.from(selected), role });
      toast.success(`Sent: ${res.sent}, Failed: ${res.failed}`, { id: t });
      setSelected(new Set());
    } catch (err: any) {
      toast.error("Bulk invite failed", { id: t });
    }
  };

  const handleDeleteSelected = async () => {
    if (selected.size === 0) { toast.error("Select contacts first"); return; }
    if (!confirm(`Delete ${selected.size} selected contact(s)?`)) return;
    const t = toast.loading("Deleting…");
    try {
      const res = await bulkDelete.mutateAsync(Array.from(selected));
      toast.success(`Deleted ${res.deleted} contacts`, { id: t });
      setSelected(new Set());
    } catch {
      toast.error("Delete failed", { id: t });
    }
  };

  const handleDeleteAll = async () => {
    if (!confirm(`Delete ALL ${total} HR contacts? This cannot be undone.`)) return;
    const t = toast.loading("Deleting all…");
    try {
      const res = await bulkDelete.mutateAsync(null);
      toast.success(`Deleted ${res.deleted} contacts`, { id: t });
      setSelected(new Set());
    } catch {
      toast.error("Delete failed", { id: t });
    }
  };

  // Stats
  const stats = {
    total,
    pending: contacts.filter((c) => c.connection_status === "pending").length,
    connected: contacts.filter((c) => c.connection_status === "connected").length,
    withEmail: contacts.filter((c) => c.email).length,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-white">HR Contacts</h1>
          <p className="text-sm text-white/40 mt-0.5">LinkedIn HR people scraped from company pages</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {selected.size > 0 && (
            <>
              <button
                onClick={handleBulkInvite}
                disabled={bulkInvite.isPending}
                className="px-3 py-1.5 rounded-lg bg-violet-600/80 hover:bg-violet-600 text-white text-sm font-semibold transition-all disabled:opacity-50"
              >
                Connect {selected.size}
              </button>
              <button
                onClick={handleDeleteSelected}
                disabled={bulkDelete.isPending}
                className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-400 text-sm font-semibold border border-red-500/20 transition-all disabled:opacity-50"
              >
                Delete {selected.size}
              </button>
            </>
          )}
          {total > 0 && selected.size === 0 && (
            <button
              onClick={handleDeleteAll}
              disabled={bulkDelete.isPending}
              className="px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-red-500/10 text-white/30 hover:text-red-400 text-sm border border-white/[0.06] hover:border-red-500/20 transition-all"
            >
              Delete all
            </button>
          )}
          <button
            onClick={() => setShowScrapePanel((v) => !v)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 hover:opacity-90 text-white text-sm font-semibold transition-all shadow-lg shadow-violet-500/25"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            Scan LinkedIn
          </button>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Total", value: total, color: "text-white/80" },
          { label: "Pending", value: stats.pending, color: "text-yellow-300" },
          { label: "Connected", value: stats.connected, color: "text-emerald-300" },
          { label: "Have email", value: stats.withEmail, color: "text-violet-300" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
            <p className="text-xs text-white/30">{s.label}</p>
            <p className={`text-2xl font-bold mt-1 ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Scrape panel */}
      {showScrapePanel && (
        <div className="rounded-xl border border-violet-500/20 bg-violet-500/5 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white/80">Scan LinkedIn company for HR people</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-white/40 mb-1 block">Company name *</label>
              <input
                className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white/80 focus:outline-none focus:border-violet-500/50"
                value={scrapeCompany}
                onChange={(e) => setScrapeCompany(e.target.value)}
                placeholder="e.g. Google"
              />
            </div>
            <div>
              <label className="text-xs text-white/40 mb-1 block">Target role</label>
              <input
                className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white/80 focus:outline-none focus:border-violet-500/50"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="software engineer"
              />
            </div>
          </div>
          <div>
            <label className="text-xs text-white/40 mb-1 block">Search keywords (people filter)</label>
            <input
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white/80 focus:outline-none focus:border-violet-500/50"
              value={scrapeKeywords}
              onChange={(e) => setScrapeKeywords(e.target.value)}
              placeholder="HR recruiter talent acquisition"
            />
          </div>
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={fetchDetails}
              onChange={(e) => setFetchDetails(e.target.checked)}
              className="w-4 h-4 accent-violet-500"
            />
            <span className="text-xs text-white/50">
              Fetch profile details (email, phone) — slower, visits each profile
            </span>
          </label>
          <div className="flex gap-2">
            <button
              onClick={() => setShowScrapePanel(false)}
              className="px-4 py-2 rounded-lg border border-white/10 text-white/40 text-sm hover:border-white/20 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleScrape}
              disabled={scrape.isPending}
              className="px-5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-all disabled:opacity-50 flex items-center gap-2"
            >
              {scrape.isPending && (
                <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
              )}
              {scrape.isPending ? "Scanning…" : "Scan now"}
            </button>
          </div>
        </div>
      )}

      {/* Filter */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-sm text-white/70 placeholder-white/25 focus:outline-none focus:border-violet-500/40"
            placeholder="Filter by company…"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
          />
        </div>
        {contacts.length > 0 && (
          <button
            onClick={() => setSelected(selected.size === contacts.length ? new Set() : new Set(contacts.map((c) => c.id)))}
            className="text-xs text-white/40 hover:text-white/60 transition-colors"
          >
            {selected.size === contacts.length ? "Deselect all" : "Select all"}
          </button>
        )}
      </div>

      {/* Contact list */}
      {isLoading ? (
        <div className="flex justify-center py-16">
          <div className="w-6 h-6 border-2 border-violet-500/30 border-t-violet-500 rounded-full animate-spin" />
        </div>
      ) : contacts.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-14 h-14 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center mx-auto mb-4">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-white/20">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
          </div>
          <p className="text-white/30 text-sm">No HR contacts yet.</p>
          <p className="text-white/20 text-xs mt-1">Click "Scan LinkedIn" to find HR people at a company.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {contacts.map((c) => (
            <ContactCard
              key={c.id}
              contact={c}
              selected={selected.has(c.id)}
              onSelect={() => toggleSelect(c.id)}
              onInvite={() => handleInvite(c)}
              onDelete={() => handleDelete(c.id)}
              onEdit={() => setEditContact(c)}
              sending={sendingId === c.id}
            />
          ))}
        </div>
      )}

      {editContact && (
        <EditModal contact={editContact} onClose={() => setEditContact(null)} />
      )}
    </div>
  );
}
