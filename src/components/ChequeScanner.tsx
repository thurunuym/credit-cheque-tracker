import React, { useRef, useState } from 'react';
import {
  Camera, X, Loader2, CheckCircle2, AlertTriangle,
  Trash2, Plus
} from 'lucide-react';
import { scanChequeImage, ScannedCheque } from '../lib/api';
import BankAutocomplete from './BankAutocomplete';
import ShopAutocomplete from './ShopAutocomplete';

interface ChequeScannerProps {
  onAddCheque: (cheque: any) => Promise<any>;
  onClose: () => void;
}

interface EditableCheque extends ScannedCheque {
  _id: string; // local key for list management
  shop: string;
  remarks: string;
}

type ScanState = 'idle' | 'scanning' | 'review' | 'submitting' | 'done' | 'error';

function todayStr() {
  return new Date().toISOString().split('T')[0];
}

export default function ChequeScanner({ onAddCheque, onClose }: ChequeScannerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [scanState, setScanState] = useState<ScanState>('idle');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cheques, setCheques] = useState<EditableCheque[]>([]);
  // Shared by the whole scanned set; kept when scanning another photo
  const [receivedDate, setReceivedDate] = useState(todayStr);
  // Photo whose scan failed, so it can be retried without choosing it again
  const [failedFile, setFailedFile] = useState<File | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [addedCount, setAddedCount] = useState(0);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Show preview
    setPreviewUrl(URL.createObjectURL(file));
    scanFile(file);
  };

  const scanFile = async (file: File) => {
    setScanState('scanning');
    setFailedFile(null);
    setErrorMsg('');
    setCheques([]);

    try {
      const scanned = await scanChequeImage(file);
      if (scanned.length === 0) {
        setErrorMsg('No cheques detected in this image. Please try a clearer photo.');
        setScanState('error');
        return;
      }

      setCheques(
        scanned.map((c, i) => ({
          ...c,
          _id: `scan-${Date.now()}-${i}`,
          shop: '',
          remarks: '',
        }))
      );
      setScanState('review');
    } catch (err: any) {
      setErrorMsg(err.message ?? 'Scan failed. Please try again.');
      setFailedFile(file);
      setScanState('error');
    }
  };

  const updateCheque = (id: string, field: keyof EditableCheque, value: any) => {
    setCheques(prev =>
      prev.map(c => (c._id === id ? { ...c, [field]: value } : c))
    );
  };

  const removeCheque = (id: string) => {
    setCheques(prev => prev.filter(c => c._id !== id));
  };

  const handleSubmitAll = async () => {
    const validCheques = cheques.filter(c => c.bank && c.chequeNumber && c.amount && c.dueDate);
    if (validCheques.length === 0 || !receivedDate) return;

    setScanState('submitting');
    try {
      await Promise.all(
        validCheques.map(c =>
          onAddCheque({
            shop: c.shop || '',
            bank: c.bank!,
            chequeNumber: c.chequeNumber!,
            amount: Number(c.amount),
            receivedDate,
            dueDate: c.dueDate!,
            status: 'PENDING',
            remarks: c.remarks || '',
          })
        )
      );
      setAddedCount(validCheques.length);
      setScanState('done');
    } catch (err: any) {
      setErrorMsg(err.message ?? 'Failed to save cheques.');
      setScanState('error');
    }
  };

  const handleRetry = () => {
    setScanState('idle');
    setPreviewUrl(null);
    setCheques([]);
    setErrorMsg('');
    setFailedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validCount = cheques.filter(c => c.bank && c.chequeNumber && c.amount && c.dueDate).length;

  return (
    /* Backdrop */
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-sm overflow-y-auto py-8 px-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl flex flex-col overflow-hidden my-auto">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-teal-700 text-white">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5" />
            <h2 className="text-base font-bold tracking-tight">Scan Cheque(s)</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">

          {/* IDLE: Upload prompt */}
          {scanState === 'idle' && (
            <div>
              <p className="text-sm text-gray-600 mb-4">
                Take or upload a photo of one or more cheques. The AI will read the details automatically.
              </p>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-teal-300 bg-teal-50 hover:bg-teal-100 hover:border-teal-500 p-10 text-teal-700 transition-all cursor-pointer group"
              >
                <Camera className="h-10 w-10 text-teal-400 group-hover:text-teal-600 transition-colors" />
                <div className="text-center">
                  <p className="text-sm font-semibold">Click to upload or take a photo</p>
                  <p className="text-xs text-teal-500 mt-1">JPG, PNG, HEIC · Max 15 MB</p>
                </div>
              </button>
            </div>
          )}

          {/* SCANNING: Loading state */}
          {scanState === 'scanning' && (
            <div className="flex flex-col items-center gap-5 py-6">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Cheque preview"
                  className="max-h-48 rounded-xl border border-gray-200 shadow-md object-contain"
                />
              )}
              <div className="flex items-center gap-3 text-teal-700">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="text-sm font-semibold">Analysing cheque with AI…</span>
              </div>
              <p className="text-xs text-gray-400">This usually takes 5–10 seconds</p>
            </div>
          )}

          {/* ERROR state */}
          {scanState === 'error' && (
            <div className="space-y-4">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Cheque preview"
                  className="max-h-48 rounded-xl border border-gray-200 shadow-md object-contain mx-auto"
                />
              )}
              <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 p-4">
                <AlertTriangle className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-red-800">Scan failed</p>
                  <p className="text-xs text-red-600 mt-0.5">{errorMsg}</p>
                </div>
              </div>
              {failedFile && (
                <button
                  onClick={() => scanFile(failedFile)}
                  className="w-full py-2.5 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 transition-colors cursor-pointer"
                >
                  Try again with this photo
                </button>
              )}
              <button
                onClick={handleRetry}
                className="w-full py-2.5 rounded-xl border-2 border-teal-300 text-teal-700 text-sm font-semibold hover:bg-teal-50 transition-colors cursor-pointer"
              >
                Try again with a different photo
              </button>
            </div>
          )}

          {/* DONE state */}
          {scanState === 'done' && (
            <div className="flex flex-col items-center gap-4 py-8">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
                <CheckCircle2 className="h-8 w-8 text-green-600" />
              </div>
              <div className="text-center">
                <p className="text-base font-bold text-gray-900">
                  {addedCount} cheque{addedCount !== 1 ? 's' : ''} added!
                </p>
                <p className="text-sm text-gray-500 mt-1">All records saved successfully.</p>
              </div>
              <button
                onClick={onClose}
                className="mt-2 px-6 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          )}

          {/* REVIEW / SUBMITTING: Editable cheque cards */}
          {(scanState === 'review' || scanState === 'submitting') && (
            <div className="space-y-4">
              {/* Image thumbnail */}
              {previewUrl && (
                <div className="flex items-center gap-3">
                  <img
                    src={previewUrl}
                    alt="Scanned"
                    className="h-16 w-24 rounded-lg border border-gray-200 object-cover shadow-sm flex-shrink-0"
                  />
                  <div>
                    <p className="text-sm font-semibold text-gray-800">
                      {cheques.length} cheque{cheques.length !== 1 ? 's' : ''} detected
                    </p>
                    <p className="text-xs text-gray-500">Review and edit the details below before saving.</p>
                  </div>
                </div>
              )}

              {/* Received Date — shared by every scanned cheque */}
              <div>
                <label htmlFor="scan-received-date" className="block text-xs font-medium text-gray-700">
                  Received Date{cheques.length > 1 && ' (applies to all cheques)'} <span className="text-red-500">*</span>
                </label>
                <input
                  id="scan-received-date"
                  type="date"
                  value={receivedDate}
                  disabled={scanState === 'submitting'}
                  onChange={e => setReceivedDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                />
              </div>

              {/* Cheque cards */}
              <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-1">
                {cheques.map((c, idx) => (
                  <div
                    key={c._id}
                    className="rounded-xl border-2 border-gray-200 bg-gray-50 p-4 space-y-3"
                  >
                    {/* Card header */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-100 text-teal-800 text-xs font-extrabold">
                          {idx + 1}
                        </div>
                        <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                          Cheque #{idx + 1}
                        </span>
                      </div>
                      <button
                        onClick={() => removeCheque(c._id)}
                        title="Remove this cheque"
                        className="p-1 rounded-md text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Fields grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Bank */}
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Bank <span className="text-red-500">*</span>
                        </label>
                        <BankAutocomplete
                          value={c.bank ?? ''}
                          onChange={val => updateCheque(c._id, 'bank', val)}
                        />
                      </div>

                      {/* Cheque Number */}
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Cheque No <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={c.chequeNumber ?? ''}
                          onChange={e => updateCheque(c._id, 'chequeNumber', e.target.value)}
                          placeholder="e.g. 001234"
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono shadow-xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                        />
                      </div>

                      {/* Amount */}
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Amount (Rs.) <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="number"
                          value={c.amount ?? ''}
                          onChange={e => updateCheque(c._id, 'amount', e.target.value === '' ? null : Number(e.target.value))}
                          placeholder="e.g. 50000"
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono shadow-xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                        />
                      </div>

                      {/* Due Date */}
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Cheque Date <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="date"
                          value={c.dueDate ?? ''}
                          onChange={e => updateCheque(c._id, 'dueDate', e.target.value)}
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                        />
                      </div>

                      {/* Shop */}
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Shop</label>
                        <ShopAutocomplete
                          value={c.shop}
                          onChange={val => updateCheque(c._id, 'shop', val)}
                        />
                      </div>

                      {/* Remarks */}
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Remarks / Invoice No
                        </label>
                        <input
                          type="text"
                          value={c.remarks}
                          onChange={e => updateCheque(c._id, 'remarks', e.target.value)}
                          placeholder="Optional"
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Footer actions */}
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-gray-200">
                <button
                  onClick={handleRetry}
                  disabled={scanState === 'submitting'}
                  className="px-4 py-2 rounded-xl border border-gray-300 text-gray-600 text-sm font-medium hover:bg-gray-50 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Scan different photo
                </button>
                <button
                  onClick={handleSubmitAll}
                  disabled={scanState === 'submitting' || validCount === 0 || !receivedDate}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-bold hover:bg-teal-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-md"
                >
                  {scanState === 'submitting' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" />
                      Add {validCount} Cheque{validCount !== 1 ? 's' : ''}
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={handleFileChange}
      />
    </div>
  );
}
