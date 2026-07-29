import React, { useState, useMemo } from 'react';
import {
  Landmark, Search, Edit, Trash2, X, CheckCircle2, ChevronLeft, ChevronRight,
  Calendar, List, Check, AlertTriangle, CheckCheck, RotateCcw
} from 'lucide-react';
import ShopAutocomplete from './ShopAutocomplete';
import BankAutocomplete from './BankAutocomplete';
import { Cheque, ChequeStatus } from '../types';
import { formatLKR, formatFriendlyDate, formatDate } from '../lib/api';

interface ChequesViewProps {
  cheques: Cheque[];
  onUpdateCheque: (id: string, updates: Partial<Cheque>) => Promise<any>;
  onDeleteCheque: (id: string) => Promise<boolean>;
}

const STATUS_BADGE: Record<ChequeStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  BANKED: 'bg-green-50 text-green-700 border-green-200',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
};

const ITEMS_PER_PAGE = 40; // cheques per page in See All

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}
function getFirstDayOfMonth(year: number, month: number) {
  return new Date(year, month, 1).getDay(); // 0 = Sunday
}
function toYMD(date: Date) {
  return date.toISOString().split('T')[0];
}
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ChequesView({ cheques, onUpdateCheque, onDeleteCheque }: ChequesViewProps) {
  const todayStr = toYMD(new Date());

  // ── Tab state ────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<'calendar' | 'seeAll'>('calendar');

  // ── Calendar state ───────────────────────────────────────────────────────
  const today = new Date();
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // ── See All state ────────────────────────────────────────────────────────
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  // ── Editing state ────────────────────────────────────────────────────────
  const [editingCheque, setEditingCheque] = useState<Cheque | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // ── Bulk date action state ────────────────────────────────────────────────
  const [bulkPending, setBulkPending] = useState<Record<string, boolean>>({}); // dateKey -> loading

  // ─── Actions ──────────────────────────────────────────────────────────────

  const handleQuickStatus = async (chequeId: string, status: ChequeStatus) => {
    try { await onUpdateCheque(chequeId, { status }); }
    catch (err) { console.error(err); }
  };

  const handleDelete = async (chequeId: string) => {
    if (window.confirm('Delete this cheque record? This cannot be undone.')) {
      try { await onDeleteCheque(chequeId); }
      catch (err) { console.error(err); }
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCheque) return;
    setIsSaving(true);
    try {
      await onUpdateCheque(editingCheque.id, {
        shop: editingCheque.shop,
        bank: editingCheque.bank,
        chequeNumber: editingCheque.chequeNumber,
        amount: Number(editingCheque.amount),
        receivedDate: editingCheque.receivedDate,
        dueDate: editingCheque.dueDate,
        status: editingCheque.status,
        remarks: editingCheque.remarks
      });
      setEditingCheque(null);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSaving(false);
    }
  };

  // Bulk status update: set all cheques for a receivedDate to a given status
  const handleBulkStatus = async (dateKey: string, status: ChequeStatus, ids: string[]) => {
    setBulkPending(p => ({ ...p, [dateKey]: true }));
    try {
      await Promise.all(ids.map(id => onUpdateCheque(id, { status })));
    } catch (err) {
      console.error(err);
    } finally {
      setBulkPending(p => ({ ...p, [dateKey]: false }));
    }
  };

  // ─── Calendar data ────────────────────────────────────────────────────────

  // Group cheques by dueDate for calendar dots
  const chequesByDueDate = useMemo(() => {
    const map: Record<string, Cheque[]> = {};
    cheques.forEach(c => {
      if (!map[c.dueDate]) map[c.dueDate] = [];
      map[c.dueDate].push(c);
    });
    return map;
  }, [cheques]);

  // Group cheques by receivedDate for calendar received dots
  const chequesByReceivedDate = useMemo(() => {
    const map: Record<string, Cheque[]> = {};
    cheques.forEach(c => {
      const d = c.receivedDate || '';
      if (!d) return;
      if (!map[d]) map[d] = [];
      map[d].push(c);
    });
    return map;
  }, [cheques]);

  const calDaysCount = getDaysInMonth(calYear, calMonth);
  const calFirstDay = getFirstDayOfMonth(calYear, calMonth);

  const prevMonth = () => {
    if (calMonth === 0) { setCalYear(y => y - 1); setCalMonth(11); }
    else setCalMonth(m => m - 1);
    setSelectedDay(null);
  };
  const nextMonth = () => {
    if (calMonth === 11) { setCalYear(y => y + 1); setCalMonth(0); }
    else setCalMonth(m => m + 1);
    setSelectedDay(null);
  };

  // ─── See All data ─────────────────────────────────────────────────────────

  const filteredCheques = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return [...cheques]
      .filter(c =>
        !term ||
        c.shop?.toLowerCase().includes(term) ||
        c.chequeNumber?.toLowerCase().includes(term) ||
        c.bank?.toLowerCase().includes(term)
      )
      // Sort by receivedDate descending (most recently received first)
      .sort((a, b) => (b.receivedDate || '').localeCompare(a.receivedDate || ''));
  }, [cheques, searchTerm]);

  // Group by receivedDate for date-categorized display
  const groupedByDate = useMemo(() => {
    const groups: { date: string; cheques: Cheque[] }[] = [];
    const seen: Record<string, number> = {};
    filteredCheques.forEach(c => {
      const d = c.receivedDate || 'Unknown Date';
      if (seen[d] === undefined) {
        seen[d] = groups.length;
        groups.push({ date: d, cheques: [] });
      }
      groups[seen[d]].cheques.push(c);
    });
    return groups;
  }, [filteredCheques]);

  // Pagination: paginate over individual cheques, but we show full date groups
  // We'll paginate the groups themselves so a date group is never split across pages
  const totalPages = Math.max(1, Math.ceil(groupedByDate.length / 5)); // ~5 date groups per page
  const safePage = Math.min(currentPage, totalPages);
  const pageGroups = groupedByDate.slice((safePage - 1) * 5, safePage * 5);

  // Cheques shown on current page (for count display)
  const pageChequesCount = pageGroups.reduce((s, g) => s + g.cheques.length, 0);

  // ─── Summary stats (top cards) ────────────────────────────────────────────
  const totalPending = cheques.filter(c => c.status === 'PENDING').length;
  const totalBanked = cheques.filter(c => c.status === 'BANKED').length;
  const totalRejected = cheques.filter(c => c.status === 'REJECTED').length;

  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = toYMD(tomorrow);
  const todayCount = (chequesByDueDate[todayStr] || []).length;
  const tomorrowCount = (chequesByDueDate[tomorrowStr] || []).length;

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 animate-fade-in">

      {/* ── SUMMARY CARDS ────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-2xs">
          <p className="text-2xs font-semibold text-gray-500 uppercase tracking-wider">Total</p>
          <p className="mt-1 text-xl font-black text-gray-900 font-mono">{cheques.length}</p>
          <p className="text-2xs text-gray-400">{formatLKR(cheques.reduce((s, c) => s + c.amount, 0))}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-25/40 p-4 shadow-2xs">
          <p className="text-2xs font-semibold text-amber-700 uppercase tracking-wider">Pending</p>
          <p className="mt-1 text-xl font-black text-amber-800 font-mono">{totalPending}</p>
          <p className="text-2xs text-amber-600">{formatLKR(cheques.filter(c => c.status === 'PENDING').reduce((s, c) => s + c.amount, 0))}</p>
        </div>
        <div className="rounded-xl border border-teal-200 bg-teal-25/40 p-4 shadow-2xs">
          <p className="text-2xs font-semibold text-teal-700 uppercase tracking-wider">Due Today</p>
          <p className="mt-1 text-xl font-black text-teal-800 font-mono">{todayCount}</p>
          <p className="text-2xs text-teal-600">{formatLKR((chequesByDueDate[todayStr] || []).reduce((s, c) => s + c.amount, 0))}</p>
        </div>
        <div className="rounded-xl border border-sky-200 bg-sky-25/40 p-4 shadow-2xs">
          <p className="text-2xs font-semibold text-sky-700 uppercase tracking-wider">Due Tomorrow</p>
          <p className="mt-1 text-xl font-black text-sky-800 font-mono">{tomorrowCount}</p>
          <p className="text-2xs text-sky-600">{formatLKR((chequesByDueDate[tomorrowStr] || []).reduce((s, c) => s + c.amount, 0))}</p>
        </div>
      </div>

      {/* ── TAB BAR ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-1 bg-gray-100 rounded-xl p-1 w-fit">
        <button
          id="tab-calendar-view"
          onClick={() => setActiveTab('calendar')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
            activeTab === 'calendar'
              ? 'bg-white text-teal-700 shadow-sm border border-gray-200'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          <Calendar className="h-4 w-4" />
          Calendar View
        </button>
        <button
          id="tab-see-all"
          onClick={() => { setActiveTab('seeAll'); setCurrentPage(1); }}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
            activeTab === 'seeAll'
              ? 'bg-white text-teal-700 shadow-sm border border-gray-200'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          <List className="h-4 w-4" />
          See All
          <span className="ml-1 inline-flex items-center justify-center rounded-full bg-gray-200 px-1.5 py-0.5 text-2xs font-bold text-gray-700">{cheques.length}</span>
        </button>
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/*  CALENDAR VIEW                                                    */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'calendar' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-gray-200 bg-white shadow-xs overflow-hidden">

            {/* Calendar header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/60">
              <button
                onClick={prevMonth}
                className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <h3 className="text-base font-bold text-gray-900">
                {MONTH_NAMES[calMonth]} {calYear}
              </h3>
              <button
                onClick={nextMonth}
                className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            {/* Day labels */}
            <div className="grid grid-cols-7 border-b border-gray-100 bg-gray-50/40">
              {DAY_LABELS.map(d => (
                <div key={d} className="py-2 text-center text-2xs font-bold text-gray-400 uppercase tracking-wider">
                  {d}
                </div>
              ))}
            </div>

            {/* Calendar grid */}
            <div className="grid grid-cols-7 border-gray-100">
              {/* Empty leading cells */}
              {Array.from({ length: calFirstDay }).map((_, i) => (
                <div key={`empty-${i}`} className="border-r border-b border-gray-100 min-h-[80px] bg-gray-50/20" />
              ))}

              {/* Day cells */}
              {Array.from({ length: calDaysCount }).map((_, idx) => {
                const day = idx + 1;
                const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const dueCheques = chequesByDueDate[dateStr] || [];
                const receivedCheques = chequesByReceivedDate[dateStr] || [];
                const isToday = dateStr === todayStr;
                const isSelected = selectedDay === dateStr;
                const hasDue = dueCheques.length > 0;
                const hasReceived = receivedCheques.length > 0;
                const colIndex = (calFirstDay + idx) % 7; // 0=Sun, 6=Sat
                const isSunday = colIndex === 0;
                const isSaturday = colIndex === 6;

                return (
                  <button
                    key={dateStr}
                    onClick={() => setSelectedDay(isSelected ? null : dateStr)}
                    className={`relative border-r border-b border-gray-100 min-h-[80px] p-2 text-left transition-all cursor-pointer group ${
                      isSelected
                        ? 'bg-teal-50 border-teal-200 shadow-inner'
                        : isToday
                        ? 'bg-teal-25/30'
                        : isSunday
                        ? 'bg-red-25/20'
                        : 'hover:bg-gray-50/80'
                    }`}
                  >
                    {/* Day number */}
                    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                      isToday
                        ? 'bg-teal-600 text-white'
                        : isSelected
                        ? 'bg-teal-200 text-teal-900'
                        : isSunday
                        ? 'text-red-400'
                        : 'text-gray-700'
                    }`}>
                      {day}
                    </span>

                    {/* Indicators */}
                    <div className="mt-1.5 space-y-0.5">
                      {hasDue && (
                        <div className="flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 flex-shrink-0" />
                          <span className="text-3xs font-semibold text-amber-700 leading-none">
                            {dueCheques.length} due
                          </span>
                        </div>
                      )}
                      {hasReceived && (
                        <div className="flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-teal-500 flex-shrink-0" />
                          <span className="text-3xs font-semibold text-teal-700 leading-none">
                            {receivedCheques.length} rcvd
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="flex items-center gap-4 px-6 py-3 border-t border-gray-100 bg-gray-50/40">
              <div className="flex items-center gap-1.5 text-2xs text-gray-500">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                Due on this date
              </div>
              <div className="flex items-center gap-1.5 text-2xs text-gray-500">
                <span className="w-2 h-2 rounded-full bg-teal-500" />
                Received on this date
              </div>
              <div className="flex items-center gap-1.5 text-2xs text-gray-500">
                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-teal-600 text-white text-3xs font-bold">•</span>
                Today
              </div>
            </div>
          </div>

          {/* Selected day detail panel */}
          {selectedDay && (() => {
            const dueCheques = chequesByDueDate[selectedDay] || [];
            const receivedCheques = chequesByReceivedDate[selectedDay] || [];
            const hasBoth = dueCheques.length > 0 && receivedCheques.length > 0;
            return (
              <div className="rounded-xl border border-teal-200 bg-white shadow-xs overflow-hidden">
                <div className="flex items-center justify-between px-5 py-3.5 bg-teal-50/60 border-b border-teal-100">
                  <h4 className="text-sm font-bold text-teal-900">
                    {formatFriendlyDate(selectedDay)}
                  </h4>
                  <button
                    onClick={() => setSelectedDay(null)}
                    className="p-1 rounded-md hover:bg-teal-100 text-teal-500 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className={`grid ${hasBoth ? 'md:grid-cols-2' : 'grid-cols-1'} divide-y md:divide-y-0 md:divide-x divide-gray-100`}>

                  {/* Due on this date */}
                  {dueCheques.length > 0 && (
                    <div className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h5 className="text-2xs font-bold text-amber-700 uppercase tracking-wider flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-500" />
                          Due Cheques ({dueCheques.length})
                        </h5>
                        <span className="text-2xs font-mono font-bold text-amber-800">
                          {formatLKR(dueCheques.reduce((s, c) => s + c.amount, 0))}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {dueCheques.map(c => (
                          <div key={c.id} className="flex items-start justify-between p-2.5 rounded-lg border border-gray-150 bg-gray-50/50 gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-gray-900 truncate">{c.shop || 'Unknown Shop'}</p>
                              <p className="text-3xs text-gray-500 font-mono">{c.bank} · #{c.chequeNumber}</p>
                            </div>
                            <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                              <span className="text-xs font-bold font-mono text-gray-900">{formatLKR(c.amount)}</span>
                              <span className={`inline-flex items-center rounded px-1.5 py-0.25 text-3xs font-semibold border ${STATUS_BADGE[c.status]}`}>
                                {c.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Received on this date */}
                  {receivedCheques.length > 0 && (
                    <div className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h5 className="text-2xs font-bold text-teal-700 uppercase tracking-wider flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-teal-500" />
                          Received Cheques ({receivedCheques.length})
                        </h5>
                        <span className="text-2xs font-mono font-bold text-teal-800">
                          {formatLKR(receivedCheques.reduce((s, c) => s + c.amount, 0))}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {receivedCheques.map(c => (
                          <div key={c.id} className="flex items-start justify-between p-2.5 rounded-lg border border-gray-150 bg-gray-50/50 gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-gray-900 truncate">{c.shop || 'Unknown Shop'}</p>
                              <p className="text-3xs text-gray-500 font-mono">{c.bank} · #{c.chequeNumber}</p>
                              <p className="text-3xs text-teal-600 font-medium mt-0.5">Due: {formatFriendlyDate(c.dueDate)}</p>
                            </div>
                            <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                              <span className="text-xs font-bold font-mono text-gray-900">{formatLKR(c.amount)}</span>
                              <span className={`inline-flex items-center rounded px-1.5 py-0.25 text-3xs font-semibold border ${STATUS_BADGE[c.status]}`}>
                                {c.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* No cheques on this day */}
                  {dueCheques.length === 0 && receivedCheques.length === 0 && (
                    <div className="p-8 text-center text-sm text-gray-400">
                      No cheques on this date.
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/*  SEE ALL TAB                                                      */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'seeAll' && (
        <div className="space-y-4">

          {/* Search bar */}
          <div className="relative w-full sm:max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search shop, cheque no or bank…"
              value={searchTerm}
              onChange={e => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              className="pl-9 pr-3 py-2 w-full rounded-lg border border-gray-300 text-sm shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
            />
          </div>

          {/* Result info */}
          <p className="text-xs text-gray-500">
            Showing <strong>{pageChequesCount}</strong> of <strong>{filteredCheques.length}</strong> cheques
            {searchTerm && <> matching "<em>{searchTerm}</em>"</>}
            {' · '}sorted by received date
          </p>

          {/* Date groups */}
          {pageGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center rounded-xl border border-gray-200 bg-white">
              <Landmark className="h-8 w-8 text-gray-300 mb-3" />
              <p className="text-sm font-medium text-gray-600">No cheques found</p>
              <p className="text-xs text-gray-400 mt-1">Try a different search term.</p>
            </div>
          ) : (
            <div className="space-y-5">
              {pageGroups.map(group => {
                const dateKey = group.date;
                const isLoading = bulkPending[dateKey] ?? false;
                const groupIds = group.cheques.map(c => c.id);
                const pendingCount = group.cheques.filter(c => c.status === 'PENDING').length;
                const groupTotal = group.cheques.reduce((s, c) => s + c.amount, 0);

                return (
                  <div key={dateKey} className="rounded-xl border border-gray-200 bg-white shadow-xs overflow-hidden">

                    {/* Date group header with bulk actions */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-3 bg-gray-50 border-b border-gray-150">
                      <div className="flex items-center gap-3">
                        <Calendar className="h-4 w-4 text-gray-400 flex-shrink-0" />
                        <div>
                          <span className="text-sm font-bold text-gray-800">
                            {dateKey === 'Unknown Date' ? 'Unknown Received Date' : formatFriendlyDate(dateKey)}
                          </span>
                          <span className="ml-2 text-2xs text-gray-400 font-mono">
                            {group.cheques.length} cheque{group.cheques.length !== 1 ? 's' : ''} · {formatLKR(groupTotal)}
                          </span>
                        </div>
                      </div>

                      {/* Bulk status buttons for this date */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-2xs text-gray-400 font-medium">Bulk mark:</span>
                        <button
                          onClick={() => handleBulkStatus(dateKey, 'BANKED', groupIds)}
                          disabled={isLoading}
                          title="Mark all as Banked"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-green-50 border border-green-200 text-green-700 text-2xs font-semibold hover:bg-green-100 disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          <CheckCheck className="h-3 w-3" />
                          All Banked
                        </button>
                        <button
                          onClick={() => handleBulkStatus(dateKey, 'PENDING', groupIds)}
                          disabled={isLoading}
                          title="Reset all to Pending"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-2xs font-semibold hover:bg-amber-100 disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          <RotateCcw className="h-3 w-3" />
                          All Pending
                        </button>
                        <button
                          onClick={() => handleBulkStatus(dateKey, 'REJECTED', groupIds)}
                          disabled={isLoading}
                          title="Mark all as Rejected"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-50 border border-red-200 text-red-700 text-2xs font-semibold hover:bg-red-100 disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          <X className="h-3 w-3" />
                          All Rejected
                        </button>
                        {isLoading && (
                          <span className="text-2xs text-gray-400 italic">Updating…</span>
                        )}
                      </div>
                    </div>

                    {/* Desktop table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="text-2xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-150">
                            <th className="py-2.5 px-4">Shop</th>
                            <th className="py-2.5 px-4">Bank</th>
                            <th className="py-2.5 px-4">Cheque No</th>
                            <th className="py-2.5 px-4 text-right">Amount</th>
                            <th className="py-2.5 px-4">Due Date</th>
                            <th className="py-2.5 px-4 text-center">Status</th>
                            <th className="py-2.5 px-4">Remarks</th>
                            <th className="py-2.5 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 text-xs text-gray-700">
                          {group.cheques.map(cheque => (
                            <tr key={cheque.id} className="hover:bg-gray-50/50 transition-colors">
                              <td className="py-3 px-4 font-semibold text-gray-900">
                                {cheque.shop || <span className="italic text-gray-400">Not set</span>}
                              </td>
                              <td className="py-3 px-4 text-gray-700">{cheque.bank}</td>
                              <td className="py-3 px-4 font-mono font-semibold text-gray-600">#{cheque.chequeNumber}</td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-gray-950">{formatLKR(cheque.amount)}</td>
                              <td className="py-3 px-4 font-mono font-semibold text-teal-700">{formatDate(cheque.dueDate)}</td>
                              <td className="py-3 px-4 text-center">
                                <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-3xs font-semibold border ${STATUS_BADGE[cheque.status]}`}>
                                  {cheque.status}
                                </span>
                              </td>
                              <td className="py-3 px-4 max-w-xs truncate text-3xs text-gray-500" title={cheque.remarks}>
                                {cheque.remarks || <span className="italic text-gray-300">—</span>}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  {cheque.status === 'PENDING' ? (
                                    <>
                                      <button
                                        title="Mark as Banked"
                                        onClick={() => handleQuickStatus(cheque.id, 'BANKED')}
                                        className="p-1 rounded-md bg-green-50 text-green-600 hover:bg-green-100 cursor-pointer"
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        title="Mark as Rejected"
                                        onClick={() => handleQuickStatus(cheque.id, 'REJECTED')}
                                        className="p-1 rounded-md bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      title="Reset to Pending"
                                      onClick={() => handleQuickStatus(cheque.id, 'PENDING')}
                                      className="text-3xs font-semibold text-gray-500 hover:text-gray-700 border border-gray-200 bg-white rounded-md px-1.5 py-0.5 cursor-pointer"
                                    >
                                      Reset
                                    </button>
                                  )}
                                  <div className="w-px h-4 bg-gray-200" />
                                  <button
                                    title="Edit"
                                    onClick={() => setEditingCheque(cheque)}
                                    className="p-1 rounded-md text-gray-500 hover:text-teal-600 hover:bg-gray-100 cursor-pointer"
                                  >
                                    <Edit className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    title="Delete"
                                    onClick={() => handleDelete(cheque.id)}
                                    className="p-1 rounded-md text-gray-500 hover:text-red-600 hover:bg-gray-100 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile stacked cards */}
                    <div className="block md:hidden divide-y divide-gray-100">
                      {group.cheques.map(cheque => (
                        <div key={cheque.id} className="p-4 space-y-3 hover:bg-gray-50/20">
                          <div className="flex justify-between items-start">
                            <div>
                              <h4 className="font-semibold text-gray-900 text-sm">
                                {cheque.shop || <span className="italic text-gray-400">Not set</span>}
                              </h4>
                              <p className="text-2xs text-gray-500">{cheque.bank}</p>
                              <p className="text-3xs text-gray-400 font-mono mt-0.5">#{cheque.chequeNumber}</p>
                            </div>
                            <div className="text-right">
                              <p className="font-mono font-bold text-sm text-gray-950">{formatLKR(cheque.amount)}</p>
                              <span className={`mt-1.5 inline-flex items-center rounded-md px-2 py-0.5 text-3xs font-semibold border ${STATUS_BADGE[cheque.status]}`}>
                                {cheque.status}
                              </span>
                            </div>
                          </div>

                          <div className="flex justify-between items-center bg-gray-50 p-2 rounded-lg text-3xs font-mono text-gray-600">
                            <span>Due: <b className="text-teal-700">{formatDate(cheque.dueDate)}</b></span>
                          </div>

                          {cheque.remarks && (
                            <p className="text-3xs text-gray-500 border-l-2 border-gray-200 pl-2">{cheque.remarks}</p>
                          )}

                          <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                            <div className="flex items-center gap-1.5">
                              {cheque.status === 'PENDING' ? (
                                <>
                                  <button onClick={() => handleQuickStatus(cheque.id, 'BANKED')} className="inline-flex items-center gap-1 rounded-md bg-green-50 border border-green-200 text-green-700 px-2 py-1 text-3xs font-semibold cursor-pointer">
                                    <CheckCircle2 className="h-3 w-3" /> Bank
                                  </button>
                                  <button onClick={() => handleQuickStatus(cheque.id, 'REJECTED')} className="inline-flex items-center gap-1 rounded-md bg-red-50 border border-red-200 text-red-700 px-2 py-1 text-3xs font-semibold cursor-pointer">
                                    <X className="h-3 w-3" /> Reject
                                  </button>
                                </>
                              ) : (
                                <button onClick={() => handleQuickStatus(cheque.id, 'PENDING')} className="text-3xs text-gray-500 hover:underline cursor-pointer">Reset to Pending</button>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <button onClick={() => setEditingCheque(cheque)} className="p-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-teal-600 cursor-pointer">
                                <Edit className="h-3.5 w-3.5" />
                              </button>
                              <button onClick={() => handleDelete(cheque.id)} className="p-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-red-600 cursor-pointer">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="p-2 rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-teal-600 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              {Array.from({ length: totalPages }).map((_, i) => {
                const pg = i + 1;
                const near = Math.abs(pg - safePage) <= 2 || pg === 1 || pg === totalPages;
                if (!near) {
                  if (pg === safePage - 3 || pg === safePage + 3) {
                    return <span key={pg} className="text-gray-400 text-sm px-1">…</span>;
                  }
                  return null;
                }
                return (
                  <button
                    key={pg}
                    onClick={() => setCurrentPage(pg)}
                    className={`min-w-[2rem] h-8 rounded-lg text-sm font-semibold border transition-colors cursor-pointer ${
                      pg === safePage
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {pg}
                  </button>
                );
              })}

              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="p-2 rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-teal-600 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── EDIT CHEQUE MODAL ─────────────────────────────────────────────── */}
      {editingCheque && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/50 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-gray-200 bg-white p-6 shadow-xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-gray-150 pb-3">
              <h3 className="text-base font-semibold text-gray-900 flex items-center gap-1.5">
                <Edit className="h-4 w-4 text-teal-600" />
                Edit Cheque Details
              </h3>
              <button
                onClick={() => setEditingCheque(null)}
                className="p-1 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-2xs font-semibold text-gray-600 uppercase tracking-wider mb-1">Shop / Customer</label>
                  <ShopAutocomplete
                    value={editingCheque.shop || ''}
                    onChange={val => setEditingCheque(prev => prev ? ({ ...prev, shop: val }) : null)}
                    placeholder="Type or select shop..."
                    className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-xs shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-semibold text-gray-600 uppercase tracking-wider mb-1">Bank</label>
                  <BankAutocomplete
                    value={editingCheque.bank}
                    onChange={val => setEditingCheque(prev => prev ? ({ ...prev, bank: val }) : null)}
                    required
                    placeholder="e.g. Commercial Bank"
                    className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-xs shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-2xs font-semibold text-gray-600 uppercase tracking-wider mb-1">Cheque Number</label>
                  <input
                    type="text"
                    required
                    value={editingCheque.chequeNumber}
                    onChange={e => setEditingCheque(prev => prev ? ({ ...prev, chequeNumber: e.target.value }) : null)}
                    className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-xs shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-semibold text-gray-600 uppercase tracking-wider mb-1">Amount (LKR)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={editingCheque.amount}
                    onChange={e => setEditingCheque(prev => prev ? ({ ...prev, amount: Number(e.target.value) }) : null)}
                    className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-xs shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-2xs font-semibold text-gray-600 uppercase tracking-wider mb-1">Received Date</label>
                  <input
                    type="date"
                    required
                    value={formatDate(editingCheque.receivedDate)}
                    onChange={e => setEditingCheque(prev => prev ? ({ ...prev, receivedDate: e.target.value }) : null)}
                    className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-xs shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-semibold text-gray-600 uppercase tracking-wider mb-1">Due Date</label>
                  <input
                    type="date"
                    required
                    value={formatDate(editingCheque.dueDate)}
                    onChange={e => setEditingCheque(prev => prev ? ({ ...prev, dueDate: e.target.value }) : null)}
                    className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-xs shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-2xs font-semibold text-gray-600 uppercase tracking-wider mb-1">Status</label>
                  <select
                    value={editingCheque.status}
                    onChange={e => setEditingCheque(prev => prev ? ({ ...prev, status: e.target.value as ChequeStatus }) : null)}
                    className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-xs shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none bg-white"
                  >
                    <option value="PENDING">PENDING</option>
                    <option value="BANKED">BANKED</option>
                    <option value="REJECTED">REJECTED</option>
                  </select>
                </div>
                <div>
                  <label className="block text-2xs font-semibold text-gray-600 uppercase tracking-wider mb-1">Remarks</label>
                  <input
                    type="text"
                    value={editingCheque.remarks || ''}
                    onChange={e => setEditingCheque(prev => prev ? ({ ...prev, remarks: e.target.value }) : null)}
                    className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-xs shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-gray-150">
                <button
                  type="button"
                  onClick={() => setEditingCheque(null)}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="btn-edit-cheque-submit"
                  type="submit"
                  disabled={isSaving}
                  className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
