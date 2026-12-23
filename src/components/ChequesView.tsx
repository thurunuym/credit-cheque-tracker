import React, { useState, useMemo } from 'react';
import {
  Landmark, Search, Edit, Trash2, X, CheckCircle2, ChevronLeft, ChevronRight,
  Calendar, List, Check, AlertTriangle, CheckCheck, RotateCcw, TrendingUp, ChevronDown, ChevronUp, Clock,
  Table2, Download
} from 'lucide-react';
import * as XLSX from 'xlsx';
import ShopAutocomplete from './ShopAutocomplete';
import BankAutocomplete from './BankAutocomplete';
import { Cheque, ChequeStatus } from '../types';
import { formatLKR, formatFriendlyDate, formatDate, toInputDate } from '../lib/api';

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
  const today = new Date();

  // ── Tab state ────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<'calendar' | 'seeAll' | 'schedule'>('calendar');

  // ── Schedule (monthly pivot) state ───────────────────────────────────────
  const [scheduleYear, setScheduleYear] = useState(today.getFullYear());
  const [scheduleMonth, setScheduleMonth] = useState(today.getMonth());

  // ── Calendar state ───────────────────────────────────────────────────────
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

  // ── Due-From Analyzer state ───────────────────────────────────────────────
  const [dueFromOpen, setDueFromOpen] = useState(false);
  const [dueFromDate, setDueFromDate] = useState(todayStr);
  const [dueToDate, setDueToDate] = useState('');
  const [dueFromListOpen, setDueFromListOpen] = useState(false);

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
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = toYMD(yesterday);
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = toYMD(tomorrow);

  const yesterdayCount = (chequesByDueDate[yesterdayStr] || []).length;
  const todayCount = (chequesByDueDate[todayStr] || []).length;
  const tomorrowCount = (chequesByDueDate[tomorrowStr] || []).length;

  // ─── Due-From Analyzer data ───────────────────────────────────────────────
  // All PENDING cheques with dueDate >= dueFromDate (and <= dueToDate if set), sorted ascending
  const dueFromCheques = useMemo(() => {
    if (!dueFromDate) return [];
    return cheques
      .filter(c =>
        c.status === 'PENDING' &&
        c.dueDate >= dueFromDate &&
        (!dueToDate || c.dueDate <= dueToDate)
      )
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [cheques, dueFromDate, dueToDate]);

  const dueFromTotal = useMemo(
    () => dueFromCheques.reduce((s, c) => s + c.amount, 0),
    [dueFromCheques]
  );

  // ─── Monthly schedule pivot data ──────────────────────────────────────────
  // For the selected month: collect all due dates that have at least one cheque.
  // Build rows: date → cheques sorted by amount desc.
  // Max columns = max cheques on any single date.
  const scheduleData = useMemo(() => {
    const monthStr = `${scheduleYear}-${String(scheduleMonth + 1).padStart(2, '0')}`;
    // All cheques due in this month
    const monthCheques = cheques.filter(c => c.dueDate.startsWith(monthStr));
    // Group by dueDate
    const byDate: Record<string, Cheque[]> = {};
    monthCheques.forEach(c => {
      if (!byDate[c.dueDate]) byDate[c.dueDate] = [];
      byDate[c.dueDate].push(c);
    });
    const dates = Object.keys(byDate).sort();
    const maxCols = dates.reduce((m, d) => Math.max(m, byDate[d].length), 0);
    return { dates, byDate, maxCols };
  }, [cheques, scheduleYear, scheduleMonth]);

  // ─── Excel Export ────────────────────────────────────────────────────────
  const exportScheduleToExcel = () => {
    const { byDate, maxCols } = scheduleData;
    const totalDays = getDaysInMonth(scheduleYear, scheduleMonth);
    const colsCount = Math.max(1, maxCols);

    // Header: Date | #1 | #2 | ... | Total
    const header = ['Date', ...Array.from({ length: colsCount }, (_, i) => `#${i + 1}`), 'Total'];
    const rows: (string | number)[][] = [header];

    let grandTotal = 0;
    for (let day = 1; day <= totalDays; day++) {
      const dateStr = `${scheduleYear}-${String(scheduleMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayCheques = byDate[dateStr] || [];
      const dayTotal = dayCheques.reduce((s, c) => s + c.amount, 0);
      grandTotal += dayTotal;

      // Day number only for date, raw numeric amounts for cheque cols
      const amountCols: (number | string)[] = dayCheques.map(c => c.amount);
      while (amountCols.length < colsCount) amountCols.push('');
      rows.push([day, ...amountCols, dayCheques.length > 0 ? dayTotal : '']);
    }
    // Grand total row
    rows.push(['TOTAL', ...Array(colsCount).fill(''), grandTotal]);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 8 },
      ...Array(colsCount).fill({ wch: 16 }),
      { wch: 16 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `${MONTH_NAMES[scheduleMonth]} ${scheduleYear}`);
    XLSX.writeFile(wb, `Due-Schedule-${MONTH_NAMES[scheduleMonth]}-${scheduleYear}.xlsx`);
  };

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 animate-fade-in">

      {/* ── SUMMARY CARDS ────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-rose-200 bg-rose-25/40 p-4 shadow-2xs">
          <p className="text-2xs font-semibold text-rose-700 uppercase tracking-wider">Due Yesterday</p>
          <p className="mt-1 text-xl font-black text-rose-800 font-mono">{yesterdayCount}</p>
          <p className="text-2xs text-rose-600">{formatLKR((chequesByDueDate[yesterdayStr] || []).reduce((s, c) => s + c.amount, 0))}</p>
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

      {/* ── DUE FROM DATE ANALYZER ───────────────────────────────────────── */}
      <div
        id="due-from-analyzer"
        className={`rounded-xl border-2 overflow-hidden transition-all duration-200 shadow-sm ${dueFromOpen
          ? 'border-teal-400 bg-teal-50/40'
          : 'border-gray-200 bg-white hover:border-gray-300'
          }`}
      >
        {/* Trigger / Header row */}
        <button
          id="btn-due-from-toggle"
          onClick={() => setDueFromOpen(o => !o)}
          className="w-full flex items-center justify-between px-4 py-3 cursor-pointer group"
        >
          <div className="flex items-center gap-2.5">
            <div className={`p-1.5 rounded-lg ${dueFromOpen
              ? 'bg-teal-200 text-teal-800'
              : 'bg-gray-100 text-gray-500 group-hover:bg-gray-200'
              }`}>
              <TrendingUp className="h-3.5 w-3.5" />
            </div>
            <span className={`text-sm font-semibold ${dueFromOpen ? 'text-teal-900' : 'text-gray-700'
              }`}>
              Due Amount Checker
            </span>
            {!dueFromOpen && (
              <span className="text-2xs text-gray-400 font-medium">— check pending cheques from any date</span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {dueFromOpen && dueFromCheques.length > 0 && (
              <span className="text-xs font-bold font-mono text-teal-800">
                {formatLKR(dueFromTotal)}
              </span>
            )}
            {dueFromOpen
              ? <ChevronUp className="h-4 w-4 text-teal-600" />
              : <ChevronDown className="h-4 w-4 text-gray-400" />
            }
          </div>
        </button>

        {/* Expanded content */}
        {dueFromOpen && (
          <div className="border-t-2 border-teal-300 px-4 pt-4 pb-5 space-y-4">

            {/* Date picker row */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 flex-shrink-0 text-teal-600" />
                <span className="text-xs font-semibold text-teal-800">
                  Show all PENDING cheques due from:
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-2xs font-bold text-teal-700 uppercase tracking-wider w-6 text-right">From</span>
                  <input
                    id="input-due-from-date"
                    type="date"
                    value={dueFromDate}
                    onChange={e => {
                      setDueFromDate(e.target.value);
                      setDueFromListOpen(false);
                    }}
                    className="rounded-lg border-2 border-teal-300 bg-teal-100/60 text-teal-950 px-3 py-1.5 text-sm font-mono font-semibold shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-400 focus:outline-none cursor-pointer"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-2xs font-bold text-teal-700 uppercase tracking-wider w-6 text-right">To</span>
                  <input
                    id="input-due-to-date"
                    type="date"
                    value={dueToDate}
                    min={dueFromDate || undefined}
                    onChange={e => {
                      setDueToDate(e.target.value);
                      setDueFromListOpen(false);
                    }}
                    className="rounded-lg border-2 border-teal-300 bg-teal-100/60 text-teal-950 px-3 py-1.5 text-sm font-mono font-semibold shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-400 focus:outline-none cursor-pointer"
                    placeholder="Any"
                  />
                  {dueToDate && (
                    <button
                      id="btn-clear-due-to-date"
                      onClick={() => { setDueToDate(''); setDueFromListOpen(false); }}
                      title="Clear end date"
                      className="p-1 rounded-md text-teal-600 hover:bg-teal-200 transition-colors cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Result summary */}
            {dueFromCheques.length === 0 ? (
              <div className="flex items-center gap-2.5 py-3 px-4 rounded-lg bg-teal-100/60 border border-teal-200">
                <CheckCircle2 className="h-4 w-4 text-teal-600 flex-shrink-0" />
                <p className="text-xs font-semibold text-teal-800">
                  No PENDING cheques due {dueToDate
                    ? <>from {formatFriendlyDate(dueFromDate)} to {formatFriendlyDate(dueToDate)}</>
                    : <>from {formatFriendlyDate(dueFromDate)} onwards</>}. All clear!
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Summary stats strip */}
                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl border-2 border-teal-300 bg-teal-100/50">
                  <div className="text-center">
                    <p className="text-2xl font-black font-mono text-teal-900">
                      {dueFromCheques.length}
                    </p>
                    <p className="text-2xs font-semibold uppercase tracking-wider text-teal-700">
                      Pending Cheques
                    </p>
                  </div>
                  <div className="text-center border-l-2 border-teal-300">
                    <p className="text-2xl font-black font-mono text-teal-900">
                      {formatLKR(dueFromTotal)}
                    </p>
                    <p className="text-2xs font-semibold uppercase tracking-wider text-teal-700">
                      Total Amount
                    </p>
                  </div>
                </div>

                {/* Expand/collapse cheque list */}
                <button
                  id="btn-due-from-list-toggle"
                  onClick={() => setDueFromListOpen(o => !o)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg border-2 border-teal-300 bg-teal-100/60 text-teal-800 text-xs font-semibold hover:bg-teal-100 cursor-pointer transition-colors"
                >
                  <span>{dueFromListOpen ? 'Hide' : 'View'} cheque breakdown</span>
                  {dueFromListOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>

                {/* Cheque breakdown list */}
                {dueFromListOpen && (
                  <div className="rounded-xl border-2 border-teal-300 overflow-hidden">
                    {/* Table header */}
                    <div className="grid grid-cols-[1fr_auto_auto] gap-2 px-3 py-2 text-2xs font-bold uppercase tracking-wider bg-teal-200/80 text-teal-900">
                      <span>Shop / Cheque</span>
                      <span className="text-right">Due Date</span>
                      <span className="text-right">Amount</span>
                    </div>
                    <div className="divide-y divide-gray-200 max-h-72 overflow-y-auto bg-white">
                      {dueFromCheques.map(c => (
                        <div
                          key={c.id}
                          className="grid grid-cols-[1fr_auto_auto] gap-2 px-3 py-2.5 items-center text-2xs hover:bg-teal-50/50"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-gray-900 truncate">{c.shop || 'Unknown Shop'}</p>
                            <p className="text-gray-500 font-mono text-3xs">{c.bank} · #{c.chequeNumber}</p>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <span className="inline-block font-mono font-bold text-3xs px-1.5 py-0.5 rounded bg-teal-100 text-teal-800">
                              {formatFriendlyDate(c.dueDate)}
                            </span>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <span className="font-mono font-bold text-gray-900">{formatLKR(c.amount)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                    {/* Footer total */}
                    <div className="grid grid-cols-[1fr_auto_auto] gap-2 px-3 py-2.5 border-t-2 border-teal-300 bg-teal-100 text-teal-900">
                      <span className="text-xs font-black uppercase tracking-wider col-span-2">Total</span>
                      <span className="text-xs font-black font-mono text-right">{formatLKR(dueFromTotal)}</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── TAB BAR ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-1 bg-gray-100 rounded-xl p-1 w-fit">
        <button
          id="tab-calendar-view"
          onClick={() => setActiveTab('calendar')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${activeTab === 'calendar'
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
          className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${activeTab === 'seeAll'
            ? 'bg-white text-teal-700 shadow-sm border border-gray-200'
            : 'text-gray-500 hover:text-gray-700'
            }`}
        >
          <List className="h-4 w-4" />
          See All
          <span className="ml-1 inline-flex items-center justify-center rounded-full bg-gray-200 px-1.5 py-0.5 text-2xs font-bold text-gray-700">{cheques.length}</span>
        </button>
        <button
          id="tab-schedule"
          onClick={() => setActiveTab('schedule')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${activeTab === 'schedule'
            ? 'bg-white text-teal-700 shadow-sm border border-gray-200'
            : 'text-gray-500 hover:text-gray-700'
            }`}
        >
          <Table2 className="h-4 w-4" />
          Monthly Schedule
        </button>
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/*  CALENDAR VIEW                                                    */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'calendar' && (
        <div className="space-y-4">
          <div className="rounded-xl border-2 border-gray-300 bg-white shadow-sm overflow-hidden">

            {/* Calendar header */}
            <div className="flex items-center justify-between px-6 py-4 border-b-2 border-gray-300 bg-gray-100/80">
              <button
                onClick={prevMonth}
                className="p-2 rounded-lg bg-white border border-gray-300 hover:bg-gray-100 text-gray-700 hover:text-gray-900 transition-colors shadow-2xs cursor-pointer"
                title="Previous Month"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <h3 className="text-lg font-extrabold text-gray-900">
                {MONTH_NAMES[calMonth]} {calYear}
              </h3>
              <button
                onClick={nextMonth}
                className="p-2 rounded-lg bg-white border border-gray-300 hover:bg-gray-100 text-gray-700 hover:text-gray-900 transition-colors shadow-2xs cursor-pointer"
                title="Next Month"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            {/* Day labels */}
            <div className="grid grid-cols-7 border-b-2 border-gray-300 bg-gray-100">
              {DAY_LABELS.map((d, idx) => (
                <div
                  key={d}
                  className={`py-2.5 text-center text-xs font-extrabold uppercase tracking-wider border-r border-gray-300 last:border-r-0 ${idx === 0 ? 'text-red-600' : 'text-gray-700'
                    }`}
                >
                  {d}
                </div>
              ))}
            </div>

            {/* Calendar grid */}
            <div className="grid grid-cols-7">
              {/* Empty leading cells */}
              {Array.from({ length: calFirstDay }).map((_, i) => (
                <div key={`empty-${i}`} className="border-r border-b border-gray-300 min-h-[72px] sm:min-h-[85px] bg-gray-100/50" />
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

                return (
                  <button
                    key={dateStr}
                    onClick={() => setSelectedDay(isSelected ? null : dateStr)}
                    className={`relative border-r border-b border-gray-300 min-h-[72px] sm:min-h-[85px] p-1 sm:p-2 text-left transition-all cursor-pointer group ${isSelected
                      ? 'bg-teal-50 ring-2 ring-inset ring-teal-500 z-10'
                      : isToday
                        ? 'bg-teal-50/60'
                        : isSunday
                          ? 'bg-red-50/30'
                          : 'hover:bg-gray-100/70'
                      }`}
                  >
                    {/* Day number */}
                    <span className={`inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-full text-xs font-extrabold ${isToday
                      ? 'bg-teal-600 text-white shadow-2xs'
                      : isSelected
                        ? 'bg-teal-700 text-white shadow-2xs'
                        : isSunday
                          ? 'text-red-600 font-extrabold'
                          : 'text-gray-900'
                      }`}>
                      {day}
                    </span>

                    {/* Indicators — desktop: full label, mobile: colored box badge with R/D letter + count */}
                    <div className="mt-1 space-y-1">
                      {hasReceived && (
                        <>
                          {/* Mobile compact box badge */}
                          <div className="inline-flex items-center px-1 py-0.5 rounded bg-teal-100 border border-teal-400 text-teal-950 text-3xs font-black shadow-2xs sm:hidden">
                            R: {receivedCheques.length}
                          </div>
                          {/* Desktop full */}
                          <div className="hidden sm:inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-teal-100/90 border border-teal-400 text-teal-900 text-3xs font-bold w-full shadow-2xs">
                            <span className="w-1.5 h-1.5 rounded-full bg-teal-600 flex-shrink-0" />
                            <span className="truncate">{receivedCheques.length} received</span>
                          </div>
                        </>
                      )}
                      {hasDue && (
                        <>
                          {/* Mobile compact box badge */}
                          <div className="inline-flex items-center px-1 py-0.5 rounded bg-amber-100 border border-amber-400 text-amber-950 text-3xs font-black shadow-2xs sm:hidden">
                            D: {dueCheques.length}
                          </div>
                          {/* Desktop full */}
                          <div className="hidden sm:inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-amber-100/90 border border-amber-400 text-amber-900 text-3xs font-bold w-full shadow-2xs">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-600 flex-shrink-0" />
                            <span className="truncate">{dueCheques.length} due</span>
                          </div>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="flex items-center gap-6 px-6 py-3.5 border-t-2 border-gray-300 bg-gray-100/80 text-xs font-semibold text-gray-700">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 border border-amber-600" />
                <span>Due on date</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-500 border border-teal-600" />
                <span>Received on date</span>
              </div>
            </div>
          </div>

          {/* Selected day detail panel */}
          {selectedDay && (() => {
            const dueCheques = chequesByDueDate[selectedDay] || [];
            const receivedCheques = chequesByReceivedDate[selectedDay] || [];
            const hasBoth = dueCheques.length > 0 && receivedCheques.length > 0;
            return (
              <div className="rounded-xl border-2 border-teal-500 bg-white shadow-md overflow-hidden animate-fade-in">
                <div className="flex items-center justify-between px-5 py-3.5 bg-teal-100/80 border-b-2 border-teal-300">
                  <h4 className="text-sm font-extrabold text-teal-950">
                    {formatFriendlyDate(selectedDay)}
                  </h4>
                  <button
                    onClick={() => setSelectedDay(null)}
                    className="p-1 rounded-md hover:bg-teal-200 text-teal-800 transition-colors cursor-pointer"
                    title="Close"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className={`grid ${hasBoth ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'} divide-y divide-gray-300 md:divide-y-0 md:divide-x`}>

                  {/* Due on this date */}
                  {dueCheques.length > 0 && (
                    <div className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h5 className="text-xs font-extrabold text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                          Due Cheques ({dueCheques.length})
                        </h5>
                        <span className="text-xs sm:text-sm font-mono font-extrabold text-amber-900">
                          {formatLKR(dueCheques.reduce((s, c) => s + c.amount, 0))}
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        {dueCheques.map(c => (
                          <div key={c.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 sm:p-4 rounded-xl border border-gray-200 bg-gray-50/90 gap-3 hover:bg-gray-100/70 hover:border-gray-300 transition-colors shadow-2xs">
                            <div className="flex items-center gap-2.5 text-xs sm:text-sm flex-wrap min-w-0">
                              <span className="font-bold text-gray-900 bg-white border border-gray-200 px-2.5 py-1 rounded-md shadow-2xs shrink-0">
                                {c.bank}
                              </span>
                              <span className="text-gray-300 font-light shrink-0">|</span>
                              <span className="font-mono text-gray-800 font-bold shrink-0">
                                #{c.chequeNumber}
                              </span>
                              <span className="text-gray-300 font-light shrink-0">|</span>
                              <span className="font-mono text-gray-900 text-sm sm:text-base truncate">
                                {c.shop || 'Unknown Shop'}
                              </span>
                              <span className="text-gray-300 font-light shrink-0">|</span>
                              <span className="text-amber-800 font-mono text-xs bg-amber-100/90 border border-amber-300 px-2 py-0.5 rounded-md font-bold shrink-0">
                                Due: {formatFriendlyDate(c.dueDate)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <span className="text-base sm:text-lg font-black font-mono text-gray-950">
                                {formatLKR(c.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setEditingCheque(c)}
                                aria-label={`Edit cheque ${c.chequeNumber}`}
                                className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-600 hover:border-teal-400 hover:text-teal-700 transition-colors cursor-pointer"
                              >
                                <Edit className="h-3.5 w-3.5" />
                                Edit
                              </button>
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
                        <h5 className="text-xs font-extrabold text-teal-800 uppercase tracking-wider flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-teal-500" />
                          Received Cheques ({receivedCheques.length})
                        </h5>
                        <span className="text-xs sm:text-sm font-mono font-extrabold text-teal-900">
                          {formatLKR(receivedCheques.reduce((s, c) => s + c.amount, 0))}
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        {receivedCheques.map(c => (
                          <div key={c.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 sm:p-4 rounded-xl border border-gray-200 bg-gray-50/90 gap-3 hover:bg-gray-100/70 hover:border-gray-300 transition-colors shadow-2xs">
                            <div className="flex items-center gap-2.5 text-xs sm:text-sm flex-wrap min-w-0">
                              <span className="font-bold text-gray-900 bg-white border border-gray-200 px-2.5 py-1 rounded-md shadow-2xs shrink-0">
                                {c.bank}
                              </span>
                              <span className="text-gray-300 font-light shrink-0">|</span>
                              <span className="font-mono text-gray-800 font-bold shrink-0">
                                #{c.chequeNumber}
                              </span>
                              <span className="text-gray-300 font-light shrink-0">|</span>
                              <span className="font-mono text-gray-900 text-sm sm:text-base truncate">
                                {c.shop || 'Unknown Shop'}
                              </span>
                              <span className="text-gray-300 font-light shrink-0">|</span>
                              <span className="text-teal-800 font-mono text-xs bg-teal-100/90 border border-teal-300 px-2 py-0.5 rounded-md font-bold shrink-0">
                                Due: {formatFriendlyDate(c.dueDate)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <span className="text-base sm:text-lg font-black font-mono text-gray-950">
                                {formatLKR(c.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setEditingCheque(c)}
                                aria-label={`Edit cheque ${c.chequeNumber}`}
                                className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-600 hover:border-teal-400 hover:text-teal-700 transition-colors cursor-pointer"
                              >
                                <Edit className="h-3.5 w-3.5" />
                                Edit
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* No cheques on this day */}
                  {dueCheques.length === 0 && receivedCheques.length === 0 && (
                    <div className="p-8 text-center text-sm font-medium text-gray-500">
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
                  <div key={dateKey} className="rounded-xl border border-gray-600 bg-white shadow-xs overflow-hidden">

                    {/* Date group header with bulk actions */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-3 bg-gray-50 border-b border-gray-150">
                      <div className="flex items-center gap-3">
                        <Calendar className="h-4 w-4 text-gray-400 flex-shrink-0" />
                        <div>
                          <span className="text-sm font-bold text-gray-800">
                            {dateKey === 'Unknown Date' ? 'Unknown Received Date' : formatFriendlyDate(dateKey) + '  · '}
                          </span>
                          <span className="ml-2 text-2xs text-gray-800 font-mono">
                            {group.cheques.length} cheque{group.cheques.length !== 1 ? 's' : ''} · {formatLKR(groupTotal)}
                          </span>
                        </div>
                      </div>

                      {/* Bulk status buttons for this date */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-2xs text-gray-400 font-medium"> Mark:</span>
                        <button
                          onClick={() => handleBulkStatus(dateKey, 'BANKED', groupIds)}
                          disabled={isLoading}
                          title="Mark all as Banked"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-green-50 border border-green-200 text-green-700 text-xs font-semibold hover:bg-green-100 disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          <CheckCheck className="h-3 w-3" />
                          All Banked
                        </button>
                        <button
                          onClick={() => handleBulkStatus(dateKey, 'PENDING', groupIds)}
                          disabled={isLoading}
                          title="Reset all to Pending"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-xs font-semibold hover:bg-amber-100 disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          <RotateCcw className="h-3 w-3" />
                          All Pending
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
                          <tr className="text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-150">
                            <th className="py-2.5 px-4">Shop</th>
                            <th className="py-2.5 px-4">Bank</th>
                            <th className="py-2.5 px-4">Cheque No</th>
                            <th className="py-2.5 px-4 text-right">Amount (Rs.)</th>
                            <th className="py-2.5 px-4">Due Date</th>
                            <th className="py-2.5 px-4 text-center">Status</th>
                            <th className="py-2.5 px-4">Remarks / Invoice No</th>
                            <th className="py-2.5 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 text-2xs text-gray-700">
                          {group.cheques.map(cheque => (
                            <tr key={cheque.id} className="hover:bg-gray-50/50 transition-colors">
                              <td className="py-3 px-4 font-semibold text-gray-900">
                                {cheque.shop || <span className="italic text-gray-300">Not entered</span>}
                              </td>
                              <td className="py-3 px-4 text-gray-700">{cheque.bank}</td>
                              <td className="py-3 px-4 font-mono font-semibold text-gray-600">{cheque.chequeNumber}</td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-gray-950">{formatLKR(cheque.amount)}</td>
                              <td className="py-3 px-4 font-mono font-semibold text-teal-700">{formatDate(cheque.dueDate)}</td>
                              <td className="py-3 px-4 text-center">
                                <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs border ${STATUS_BADGE[cheque.status]}`}>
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
                    <div className="block md:hidden p-3 space-y-2.5">
                      {group.cheques.map(cheque => (
                        <div
                          key={cheque.id}
                          className={`rounded-xl border bg-white shadow-xs overflow-hidden ${cheque.status === 'BANKED'
                            ? 'border-green-200'
                            : cheque.status === 'REJECTED'
                              ? 'border-red-200'
                              : 'border-gray-200'
                            }`}
                        >
                          {/* Card body: Bank, Cheque No, Amount, Shop, Due Date, Remarks */}
                          <div className="p-3 space-y-2.5">
                            {/* Top row: Bank + Cheque No & Amount + Status badge */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1 space-y-1">
                                {/* Bank & Cheque No (FOCUSED) */}
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-extrabold text-gray-900 text-xs bg-gray-100 px-2 py-0.5 rounded border border-gray-200">
                                    {cheque.bank}
                                  </span>
                                  <span className="font-mono font-extrabold text-xs text-gray-900">
                                    #{cheque.chequeNumber}
                                  </span>
                                </div>
                                {/* Shop Name (GRAY) */}
                                <p className="text-xs text-gray-500 truncate">
                                  {cheque.shop || <span className="italic text-gray-400">No shop</span>}
                                </p>
                              </div>

                              {/* Amount (FOCUSED) + Status badge (SMALLER) */}
                              <div className="text-right flex-shrink-0">
                                <p className="font-mono font-black text-lg text-gray-950 leading-none">{formatLKR(cheque.amount)}</p>
                                <span className={`mt-1 inline-flex items-center rounded px-1 py-0.5 text-[9px] font-bold tracking-tight border ${cheque.status === 'BANKED'
                                  ? 'bg-green-50 text-green-700 border-green-200'
                                  : cheque.status === 'REJECTED'
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                  }`}>
                                  {cheque.status === 'BANKED' ? '✓ BANKED' : cheque.status === 'REJECTED' ? '✗ REJECTED' : '● PENDING'}
                                </span>
                              </div>
                            </div>

                            {/* Middle row: Due Date (FOCUSED) & Remarks (GRAY) */}
                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-gray-100">
                              <div className="flex items-center gap-1.5">
                                <span className="text-3xs font-bold text-gray-400 uppercase tracking-wider">Due:</span>
                                <span className="font-mono font-extrabold text-xs text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
                                  {formatDate(cheque.dueDate)}
                                </span>
                              </div>
                              {cheque.remarks && (
                                <p className="text-3xs text-gray-400 italic truncate max-w-[140px]" title={cheque.remarks}>
                                  {cheque.remarks}
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Bottom row: Smaller action buttons */}
                          <div className="flex items-center justify-between px-3 py-1 bg-gray-50/70 border-t border-gray-100">
                            <div className="flex items-center gap-1">
                              {cheque.status === 'PENDING' ? (
                                <>
                                  <button
                                    onClick={() => handleQuickStatus(cheque.id, 'BANKED')}
                                    className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 bg-green-50 border border-green-200 text-green-700 text-[10px] font-semibold cursor-pointer active:scale-95 transition-transform"
                                  >
                                    <CheckCircle2 className="h-2.5 w-2.5" /> Banked
                                  </button>
                                  <button
                                    onClick={() => handleQuickStatus(cheque.id, 'REJECTED')}
                                    className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 bg-red-50 border border-red-200 text-red-700 text-[10px] font-semibold cursor-pointer active:scale-95 transition-transform"
                                  >
                                    <X className="h-2.5 w-2.5" /> Rejected
                                  </button>
                                </>
                              ) : (
                                <button
                                  onClick={() => handleQuickStatus(cheque.id, 'PENDING')}
                                  className="inline-flex items-center gap-1 rounded-md bg-white border border-gray-200 text-gray-600 px-2 py-1 text-3xs font-medium cursor-pointer"
                                >
                                  <RotateCcw className="h-2.5 w-2.5" /> Reset
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => setEditingCheque(cheque)}
                                className="p-1 rounded-md border border-gray-200 bg-white text-gray-400 hover:text-teal-600 cursor-pointer"
                              >
                                <Edit className="h-3 w-3" />
                              </button>
                              <button
                                onClick={() => handleDelete(cheque.id)}
                                className="p-1 rounded-md border border-gray-200 bg-white text-gray-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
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
                    className={`min-w-[2rem] h-8 rounded-lg text-sm font-semibold border transition-colors cursor-pointer ${pg === safePage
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

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/*  MONTHLY SCHEDULE VIEW                                            */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'schedule' && (() => {
        const { dates, byDate, maxCols } = scheduleData;
        const grandTotal = dates.reduce((s, d) => s + byDate[d].reduce((ss, c) => ss + c.amount, 0), 0);
        const prevSchedMonth = () => {
          if (scheduleMonth === 0) { setScheduleYear(y => y - 1); setScheduleMonth(11); }
          else setScheduleMonth(m => m - 1);
        };
        const nextSchedMonth = () => {
          if (scheduleMonth === 11) { setScheduleYear(y => y + 1); setScheduleMonth(0); }
          else setScheduleMonth(m => m + 1);
        };
        return (
          <div className="space-y-4 animate-fade-in">
            {/* Header bar */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              {/* Month navigator */}
              <div className="flex items-center gap-2">
                <button
                  onClick={prevSchedMonth}
                  className="p-2 rounded-lg bg-white border border-gray-300 hover:bg-gray-100 text-gray-700 transition-colors shadow-2xs cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <h3 className="text-base font-extrabold text-gray-900 min-w-[170px] text-center">
                  {MONTH_NAMES[scheduleMonth]} {scheduleYear}
                </h3>
                <button
                  onClick={nextSchedMonth}
                  className="p-2 rounded-lg bg-white border border-gray-300 hover:bg-gray-100 text-gray-700 transition-colors shadow-2xs cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              {/* Export button — desktop only */}
              <button
                id="btn-export-schedule-excel"
                onClick={exportScheduleToExcel}
                className="hidden md:inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 cursor-pointer transition-colors shadow-sm"
              >
                <Download className="h-4 w-4" />
                Export to Excel
              </button>
            </div>

            {dates.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 rounded-xl border border-gray-200 bg-white text-center">
                <Table2 className="h-8 w-8 text-gray-300 mb-3" />
                <p className="text-sm font-medium text-gray-600">No cheques due in {MONTH_NAMES[scheduleMonth]} {scheduleYear}</p>
                <p className="text-xs text-gray-400 mt-1">Navigate to a different month.</p>
              </div>
            ) : (
              <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left" style={{ minWidth: `${(maxCols + 2) * 100}px` }}>
                    <thead>
                      <tr className="bg-gray-50 border-b-2 border-gray-200">
                        <th className="py-2.5 px-3 text-xs font-extrabold text-gray-700 uppercase tracking-wider whitespace-nowrap border-r border-gray-200 sticky left-0 bg-gray-50 z-10 min-w-[52px]">
                          Date
                        </th>
                        {Array.from({ length: maxCols }, (_, i) => (
                          <th key={i} className="py-2.5 px-3 text-xs font-extrabold text-teal-700 uppercase tracking-wider whitespace-nowrap border-r border-gray-200 min-w-[110px] text-right">
                            #{i + 1}
                          </th>
                        ))}
                        <th className="py-2.5 px-3 text-xs font-extrabold text-gray-700 uppercase tracking-wider text-right whitespace-nowrap min-w-[110px]">
                          Total
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {dates.map((date, rowIdx) => {
                        const dayCheques = byDate[date];
                        const dayTotal = dayCheques.reduce((s, c) => s + c.amount, 0);
                        return (
                          <tr key={date} className={rowIdx % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
                            {/* Date cell — day number only, sticky */}
                            <td className={`py-2.5 px-3 border-r border-gray-200 sticky left-0 z-10 text-center ${rowIdx % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}`}>
                              <span className="text-sm font-extrabold text-gray-900">{parseInt(date.split('-')[2], 10)}</span>
                            </td>
                            {/* Cheque cells */}
                            {Array.from({ length: maxCols }, (_, colIdx) => {
                              const c = dayCheques[colIdx];
                              return (
                                <td key={colIdx} className="py-2.5 px-3 border-r border-gray-100 text-right">
                                  {c ? (
                                    <span className="text-sm font-black font-mono text-teal-800">{formatLKR(c.amount)}</span>
                                  ) : (
                                    <span className="text-gray-200">—</span>
                                  )}
                                </td>
                              );
                            })}
                            {/* Daily total */}
                            <td className="py-2.5 px-3 text-right">
                              <span className="text-sm font-black font-mono text-gray-950">{formatLKR(dayTotal)}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    {/* Grand total footer */}
                    <tfoot>
                      <tr className="bg-teal-50 border-t-2 border-teal-200">
                        <td className="py-3.5 px-4 border-r border-teal-200 sticky left-0 bg-teal-50 z-10">
                          <span className="text-xs font-extrabold text-teal-800 uppercase tracking-wider">Month Total</span>
                        </td>
                        {Array.from({ length: maxCols }, (_, i) => (
                          <td key={i} className="py-3.5 px-4 border-r border-teal-100" />
                        ))}
                        <td className="py-3.5 px-4 text-right">
                          <span className="text-base font-black font-mono text-teal-900">{formatLKR(grandTotal)}</span>
                          <p className="text-3xs text-teal-600 mt-0.5">{dates.reduce((s, d) => s + byDate[d].length, 0)} cheques total</p>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* ── EDIT CHEQUE MODAL ─────────────────────────────────────────────── */}
      {editingCheque && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/50 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-full overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 shadow-xl animate-scale-in">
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
                    value={toInputDate(editingCheque.receivedDate)}
                    onChange={e => setEditingCheque(prev => prev ? ({ ...prev, receivedDate: e.target.value }) : null)}
                    className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-xs shadow-2xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-semibold text-gray-600 uppercase tracking-wider mb-1">Due Date</label>
                  <input
                    type="date"
                    required
                    value={toInputDate(editingCheque.dueDate)}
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
