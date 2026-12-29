"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Upload,
  Download,
  Eye,
  FileText,
  Archive,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  Trash2,
  LogOut,
  RefreshCw,
  Image as ImageIcon,
  X,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Check,
  MapPin,
  HelpCircle,
  Info,
} from "lucide-react";
import InteractiveTutorial from "@/components/InteractiveTutorial";
import IdCardPreview from "@/components/IdCardPreview";
import {
  OFFICE_LOCATIONS,
  DEFAULT_OFFICE_ID,
  getOfficeById,
} from "@/lib/offices";

interface UserInfo {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface BatchItem {
  id: string;
  batch_name: string;
  uploaded_by: string;
  uploaded_by_name?: string;
  source_file_name: string;
  total_records: number;
  valid_records: number;
  failed_records: number;
  generated_records: number;
  office_id?: string;
  status: string;
  created_at: string;
  completed_at: string | null;
}

interface ValidationErrorItem {
  field: string;
  message: string;
}

interface EmployeeItem {
  id: string;
  batch_id: string;
  row_number: number;
  employee_id: string;
  name: string;
  dob: string;
  gender: string;
  doj: string;
  designation: string;
  uid: string;
  emergency_contact: string;
  blood_group: string;
  photo_filename: string;
  photo_storage_key: string | null;
  photo_zoom?: number;
  photo_offset_x?: number;
  photo_offset_y?: number;
  photo_rotation?: number;
  office_id?: string;
  updated_at?: string;
  pdf_storage_key: string | null;
  generation_status: string;
  generation_error: string | null;
  validation_errors: ValidationErrorItem[];
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(d);
}

export default function DashboardClient({
  user,
  initialBatches,
}: {
  user: UserInfo;
  initialBatches: BatchItem[];
}) {
  const router = useRouter();
  const [batches, setBatches] = useState<BatchItem[]>(initialBatches);
  const [selectedLocation, setSelectedLocation] = useState<string>("all");
  const [viewAllMode, setViewAllMode] = useState<boolean>(false);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(
    initialBatches[0]?.id ?? null
  );
  const [activeBatch, setActiveBatch] = useState<BatchItem | null>(
    initialBatches[0] ?? null
  );
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [loadingBatch, setLoadingBatch] = useState(false);

  // Upload state
  const [batchName, setBatchName] = useState("");
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState("");

  // Generation & filter state
  const [generating, setGenerating] = useState(false);
  const [actionError, setActionError] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "valid" | "errors">("all");
  const [previewEmployee, setPreviewEmployee] = useState<EmployeeItem | null>(
    null
  );
  const [photoZoom, setPhotoZoom] = useState(1);
  const [photoOffsetX, setPhotoOffsetX] = useState(0);
  const [photoOffsetY, setPhotoOffsetY] = useState(0);
  const [photoRotation, setPhotoRotation] = useState(0);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [photoSavedMsg, setPhotoSavedMsg] = useState("");
  const [updatingOffice, setUpdatingOffice] = useState(false);
  const [previewVersion, setPreviewVersion] = useState(0);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [blankModalOpen, setBlankModalOpen] = useState(false);
  const [blankOfficeId, setBlankOfficeId] = useState("all");
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    try {
      if (!localStorage.getItem("ina_tutorial_seen")) {
        setTutorialOpen(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  function handleCloseTutorial() {
    setTutorialOpen(false);
    try {
      localStorage.setItem("ina_tutorial_seen", "1");
    } catch {
      // Ignore storage access errors
    }
  }

  const fetchBatchDetails = useCallback(async (batchId: string) => {
    setLoadingBatch(true);
    setActionError("");
    try {
      const res = await fetch(`/api/batches/${batchId}`);
      if (!res.ok) return;
      const data = await res.json();
      setActiveBatch(data.batch);
      setEmployees(data.employees || []);
      setBatches((prev) =>
        prev.map((b) => (b.id === data.batch.id ? data.batch : b))
      );
    } finally {
      setLoadingBatch(false);
    }
  }, []);

  const fetchAllEmployees = useCallback(async () => {
    setLoadingBatch(true);
    setActionError("");
    try {
      const res = await fetch("/api/employees");
      if (!res.ok) return;
      const data = await res.json();
      setActiveBatch(null);
      setEmployees(data.employees || []);
    } finally {
      setLoadingBatch(false);
    }
  }, []);

  useEffect(() => {
    if (viewAllMode) {
      fetchAllEmployees();
    } else if (selectedBatchId) {
      fetchBatchDetails(selectedBatchId);
    } else {
      setActiveBatch(null);
      setEmployees([]);
    }
  }, [viewAllMode, selectedBatchId, fetchBatchDetails, fetchAllEmployees]);

  useEffect(() => {
    if (viewAllMode) return;
    const visible =
      selectedLocation === "all"
        ? batches
        : batches.filter(
          (b) => (b.office_id || DEFAULT_OFFICE_ID) === selectedLocation
        );
    if (visible.length === 0) {
      if (selectedBatchId !== null) setSelectedBatchId(null);
    } else if (!visible.some((b) => b.id === selectedBatchId)) {
      setSelectedBatchId(visible[0].id);
    }
  }, [viewAllMode, selectedLocation, batches, selectedBatchId]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!excelFile) {
      setUploadError("Please select an Excel (.xlsx) file.");
      return;
    }

    setUploading(true);
    setUploadError("");
    setUploadSuccess("");

    try {
      const formData = new FormData();
      formData.append("excel", excelFile);
      if (batchName.trim()) formData.append("batchName", batchName.trim());

      const res = await fetch("/api/batches", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setUploadError(data.error || "Upload failed");
        return;
      }

      const createdList: BatchItem[] = Array.isArray(data.batches)
        ? data.batches
        : [data.batch];

      const nextBatchId = createdList[0]?.id ?? null;
      const sameBatchSelected = !viewAllMode && selectedBatchId === nextBatchId;

      setBatches(createdList);
      setSelectedLocation("all");
      setSelectedBatchId(nextBatchId);
      setBatchName("");
      setExcelFile(null);
      setUploadSuccess(
        data.deduplicated
          ? `Same sheet already uploaded — showing existing ${data.summary.total} entries without duplicating.`
          : createdList.length > 1
            ? `Uploaded ${data.summary.total} employees split into ${createdList.length} location batches.`
            : `Batch "${createdList[0].batch_name}" uploaded: ${data.summary.valid} valid, ${data.summary.invalid} with errors.`
      );
      setFilterTab(data.summary.invalid > 0 ? "errors" : "all");

      if (viewAllMode) {
        await fetchAllEmployees();
      } else if (sameBatchSelected && nextBatchId) {
        await fetchBatchDetails(nextBatchId);
      }
    } catch {
      setUploadError("Network error while uploading batch.");
    } finally {
      setUploading(false);
    }
  }

  async function handleGenerate(options?: { retryOnly?: boolean; force?: boolean }) {
    if (!activeBatch) return;
    setGenerating(true);
    setActionError("");
    try {
      const res = await fetch(`/api/batches/${activeBatch.id}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(options || {}),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || "PDF generation failed.");
        return;
      }
      setActiveBatch(data.batch);
      setEmployees(data.employees || []);
      setBatches((prev) =>
        prev.map((b) => (b.id === data.batch.id ? data.batch : b))
      );
    } catch {
      setActionError("Network error while generating PDFs.");
    } finally {
      setGenerating(false);
    }
  }

  function openPreview(emp: EmployeeItem) {
    setPreviewEmployee(emp);
    setPhotoZoom(emp.photo_zoom ?? 1);
    setPhotoOffsetX(emp.photo_offset_x ?? 0);
    setPhotoOffsetY(emp.photo_offset_y ?? 0);
    setPhotoRotation(emp.photo_rotation ?? 0);
    setPhotoSavedMsg("");
    setPreviewVersion((v) => v + 1);
  }

  async function handleBatchOfficeChange(officeId: string) {
    if (!activeBatch) return;
    setUpdatingOffice(true);
    setActionError("");
    try {
      const res = await fetch(`/api/batches/${activeBatch.id}/office`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ officeId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || "Failed to update office address.");
        return;
      }
      setActiveBatch(data.batch);
      setEmployees(data.employees || []);
      setBatches((prev) =>
        prev.map((b) => (b.id === data.batch.id ? data.batch : b))
      );
    } finally {
      setUpdatingOffice(false);
    }
  }

  async function handleEmployeeOfficeChange(officeId: string) {
    if (!previewEmployee) return;
    setUpdatingOffice(true);
    try {
      const res = await fetch(`/api/employees/${previewEmployee.id}/office`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ officeId }),
      });
      const data = await res.json();
      if (res.ok && data.employee) {
        setPreviewEmployee(data.employee);
        setEmployees((prev) =>
          prev.map((e) => (e.id === data.employee.id ? data.employee : e))
        );
        setPreviewVersion((v) => v + 1);
        if (selectedBatchId) {
          fetchBatchDetails(selectedBatchId);
        }
      }
    } finally {
      setUpdatingOffice(false);
    }
  }

  function applyLivePhotoTransform(
    zoom: number,
    offsetX: number,
    offsetY: number,
    rotation: number
  ) {
    const doc = previewIframeRef.current?.contentDocument;
    const img = doc?.querySelector(".photo-img") as HTMLImageElement | null;
    if (img) {
      img.style.transform = `translate(${offsetX}%, ${offsetY}%) rotate(${rotation}deg) scale(${zoom})`;
      img.style.transformOrigin = "center center";
    }
  }

  useEffect(() => {
    if (previewEmployee) {
      applyLivePhotoTransform(photoZoom, photoOffsetX, photoOffsetY, photoRotation);
    }
  }, [photoZoom, photoOffsetX, photoOffsetY, photoRotation, previewEmployee]);

  function getPreviewUrl(emp: EmployeeItem): string {
    const key = `${emp.office_id || ""}_${emp.photo_zoom ?? 1}_${emp.photo_offset_x ?? 0}_${emp.photo_offset_y ?? 0}_${emp.photo_rotation ?? 0}`;
    return `/api/employees/${emp.id}/preview?v=${encodeURIComponent(key)}`;
  }

  async function savePhotoFraming(
    target: EmployeeItem,
    framing?: { zoom: number; offsetX: number; offsetY: number; rotation: number },
    options?: { quiet?: boolean }
  ): Promise<EmployeeItem | null> {
    const payload = framing ?? {
      zoom: photoZoom,
      offsetX: photoOffsetX,
      offsetY: photoOffsetY,
      rotation: photoRotation,
    };
    if (!options?.quiet) {
      setSavingPhoto(true);
      setPhotoSavedMsg("");
    }
    try {
      const res = await fetch(`/api/employees/${target.id}/photo`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.employee) {
        setEmployees((prev) =>
          prev.map((e) => (e.id === data.employee.id ? data.employee : e))
        );
        return data.employee as EmployeeItem;
      }
      return null;
    } finally {
      if (!options?.quiet) {
        setSavingPhoto(false);
      }
    }
  }

  async function handleSavePhotoFraming() {
    if (!previewEmployee) return;
    const updated = await savePhotoFraming(previewEmployee);
    if (updated) {
      setPreviewEmployee(updated);
      setPhotoSavedMsg("Saved!");
    }
  }

  function hasUnsavedPhotoChanges(emp: EmployeeItem): boolean {
    const baseZoom = emp.photo_zoom ?? 1;
    const baseX = emp.photo_offset_x ?? 0;
    const baseY = emp.photo_offset_y ?? 0;
    const baseRot = emp.photo_rotation ?? 0;
    return (
      Math.abs(photoZoom - baseZoom) > 0.001 ||
      Math.abs(photoOffsetX - baseX) > 0.05 ||
      Math.abs(photoOffsetY - baseY) > 0.05 ||
      Math.abs(photoRotation - baseRot) > 0.05
    );
  }

  function navigatePreview(direction: -1 | 1) {
    if (!previewEmployee) return;
    const list = filteredEmployees.length > 0 ? filteredEmployees : employees;
    const currentIdx = list.findIndex((e) => e.id === previewEmployee.id);
    if (currentIdx === -1) return;
    const nextIdx = currentIdx + direction;
    if (nextIdx < 0 || nextIdx >= list.length) return;

    const currentEmp = previewEmployee;
    if (hasUnsavedPhotoChanges(currentEmp)) {
      const framing = {
        zoom: Number(photoZoom.toFixed(2)),
        offsetX: Number(photoOffsetX.toFixed(1)),
        offsetY: Number(photoOffsetY.toFixed(1)),
        rotation: Number(photoRotation.toFixed(1)),
      };
      // Optimistically update local state so switching back is instant
      setEmployees((prev) =>
        prev.map((e) =>
          e.id === currentEmp.id
            ? {
              ...e,
              photo_zoom: framing.zoom,
              photo_offset_x: framing.offsetX,
              photo_offset_y: framing.offsetY,
              photo_rotation: framing.rotation,
            }
            : e
        )
      );
      void savePhotoFraming(currentEmp, framing, { quiet: true });
    }
    openPreview(list[nextIdx]);
  }

  async function handleClosePreview() {
    if (previewEmployee && hasUnsavedPhotoChanges(previewEmployee) && !savingPhoto) {
      void savePhotoFraming(previewEmployee, undefined, { quiet: true });
    }
    setPreviewEmployee(null);
  }

  const previewKeyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => { });
  previewKeyHandlerRef.current = (e: KeyboardEvent) => {
    if (!previewEmployee) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      void navigatePreview(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      void navigatePreview(1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      void handleClosePreview();
    }
  };

  async function handleDeleteBatch(batchId: string) {
    if (!confirm("Delete this batch and all its private photos and PDFs?")) {
      return;
    }
    const res = await fetch(`/api/batches/${batchId}`, { method: "DELETE" });
    if (res.ok) {
      const remaining = batches.filter((b) => b.id !== batchId);
      setBatches(remaining);
      if (selectedBatchId === batchId) {
        setSelectedBatchId(remaining[0]?.id ?? null);
      }
    }
  }

  const filteredEmployees = employees.filter((emp) => {
    if (filterTab === "valid") return emp.validation_errors.length === 0;
    if (filterTab === "errors")
      return (
        emp.validation_errors.length > 0 || emp.generation_status === "failed"
      );
    return true;
  });

  useEffect(() => {
    if (!previewEmployee) return;
    const onKeyDown = (e: KeyboardEvent) => previewKeyHandlerRef.current(e);
    window.addEventListener("keydown", onKeyDown);

    // Prefetch adjacent card photos so Next/Prev switching is instant
    const list = filteredEmployees.length > 0 ? filteredEmployees : employees;
    const idx = list.findIndex((e) => e.id === previewEmployee.id);
    if (idx !== -1) {
      for (const offset of [1, 2, 3, -1, -2]) {
        const adj = list[idx + offset];
        if (adj?.photo_storage_key) {
          const img = new window.Image();
          img.src = `/api/employees/${adj.id}/photo${adj.updated_at ? `?v=${encodeURIComponent(adj.updated_at)}` : ""}`;
        }
      }
    }

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewEmployee, filteredEmployees, employees]);

  const hasGenerationFailures = employees.some(
    (e) => e.generation_status === "failed"
  );
  const hasAnyErrors = employees.some(
    (e) => e.validation_errors.length > 0 || e.generation_status === "failed"
  );

  const locationBatches =
    selectedLocation === "all"
      ? batches
      : batches.filter(
        (b) => (b.office_id || DEFAULT_OFFICE_ID) === selectedLocation
      );

  const locationCounts = new Map<string, number>();
  for (const b of batches) {
    const oid = b.office_id || DEFAULT_OFFICE_ID;
    locationCounts.set(oid, (locationCounts.get(oid) || 0) + 1);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-[#0089C7] flex items-center justify-center text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 leading-tight">
                Ina TechFM
              </h1>
              <p className="text-xs text-slate-500">
                Bulk ID Card Generation System
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setBlankModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition cursor-pointer"
            >
              <Download className="h-4 w-4 text-[#0089C7]" />
              Blank IDs
            </button>

            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition cursor-pointer"
            >
              <Info className="h-4 w-4 text-[#0089C7]" />
              Info
            </button>

            <button
              type="button"
              onClick={() => setTutorialOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 px-3 py-2 text-xs font-semibold text-[#0089C7] transition cursor-pointer"
            >
              <HelpCircle className="h-4 w-4" />
              Tutorial
            </button>

            <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-slate-200 text-xs text-slate-600">
              <span className="font-medium text-slate-800">{user.name}</span>
              <span className="rounded bg-sky-50 text-[#0089C7] px-1.5 py-0.5 font-medium uppercase text-[10px]">
                {user.role}
              </span>
            </div>

            <button
              onClick={handleLogout}
              title="Sign Out"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Upload & Batch History */}
        <div className="lg:col-span-4 space-y-6">
          {/* Upload New Batch */}
          <section
            data-tour="upload-panel"
            className="bg-white rounded-xl border border-slate-200 shadow-sm p-5"
          >
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Upload className="h-4 w-4 text-[#0089C7]" />
              Upload New Employee Batch
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Upload your Excel workbook (with embedded images in the{" "}
              <code>Photo</code> column, or an optional <code>.zip</code> of
              employee photos).
            </p>

            <form onSubmit={handleUpload} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Batch Name (optional)
                </label>
                <input
                  type="text"
                  value={batchName}
                  onChange={(e) => setBatchName(e.target.value)}
                  placeholder="e.g. Mumbai December Onboarding"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0089C7] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Excel Workbook (.xlsx) *
                </label>
                <input
                  type="file"
                  accept=".xlsx"
                  required
                  onChange={(e) => setExcelFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-sky-50 file:text-[#0089C7] hover:file:bg-sky-100 cursor-pointer"
                />
              </div>

              {uploadError && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-700 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{uploadError}</span>
                </div>
              )}

              {uploadSuccess && (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-700 flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{uploadSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={uploading}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#0089C7] hover:bg-[#0074aa] disabled:opacity-60 text-white font-semibold py-2 text-xs transition cursor-pointer"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Validating & Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    Upload & Validate Batch
                  </>
                )}
              </button>
            </form>
          </section>

          {/* Batch History by Location */}
          <section
            data-tour="batches-panel"
            className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Batches by Location ({locationBatches.length})
                </h2>
              </div>
              {batches.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLocation("all");
                      setViewAllMode(true);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${selectedLocation === "all" && viewAllMode
                        ? "bg-[#0089C7] text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                  >
                    All Entries ({batches.reduce((s, b) => s + b.total_records, 0)})
                  </button>
                  {OFFICE_LOCATIONS.filter((o) =>
                    locationCounts.has(o.id)
                  ).map((office) => (
                    <button
                      key={office.id}
                      type="button"
                      onClick={() => {
                        setViewAllMode(false);
                        setSelectedLocation(office.id);
                        const first = batches.find(
                          (b) =>
                            (b.office_id || DEFAULT_OFFICE_ID) === office.id
                        );
                        if (first) setSelectedBatchId(first.id);
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${selectedLocation === office.id
                          ? "bg-[#0089C7] text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                    >
                      {office.city} ({locationCounts.get(office.id)})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {locationBatches.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No batches in this location yet. Download the Excel template
                above to get started.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {locationBatches.map((b) => {
                  const isSelected = b.id === selectedBatchId;
                  const office = getOfficeById(b.office_id);
                  return (
                    <div
                      key={b.id}
                      onClick={() => {
                        setViewAllMode(false);
                        setSelectedBatchId(b.id);
                      }}
                      className={`px-4 py-3 cursor-pointer transition flex items-start justify-between gap-2 ${!viewAllMode && isSelected
                          ? "bg-sky-50/80 border-l-4 border-l-[#0089C7]"
                          : "hover:bg-slate-50"
                        }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {b.batch_name}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-0.5 text-[#0089C7] font-medium">
                            <MapPin className="h-3 w-3" />
                            {office.city}
                          </span>
                          <span>•</span>
                          <span>
                            {b.valid_records}/{b.total_records} valid
                          </span>
                          <span>•</span>
                          <span>{b.generated_records} PDFs</span>
                        </p>
                        <p className="text-[10px] text-slate-400 mt-0.5" suppressHydrationWarning>
                          {formatTimestamp(b.created_at)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <StatusBadge status={b.status} />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteBatch(b.id);
                          }}
                          title="Delete Batch"
                          className="p-1 text-slate-400 hover:text-red-600 rounded transition cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Active Batch Details or All Total Entries */}
        <div className="lg:col-span-8 space-y-5">
          {!activeBatch && !viewAllMode ? (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-12 text-center">
              <FileText className="h-10 w-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-semibold text-slate-800">
                No Batch Selected
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Upload a new Excel workbook and photo ZIP on the left, or select
                an existing batch from Batch History to inspect validation
                results and generate ID cards.
              </p>
            </div>
          ) : (
            <>
              {/* Batch Header & Summary */}
              <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                {viewAllMode ? (
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        All Total Entries ({employees.length})
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Showing all employee ID card entries across {batches.length} batch(es).
                      </p>
                    </div>
                    {employees.length > 0 && (
                      <a
                        href="/api/employees/combined-pdf"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0089C7] hover:bg-[#0074aa] text-white px-3.5 py-2 text-xs font-semibold transition"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Download Combined Printable PDF ({employees.length})
                      </a>
                    )}
                  </div>
                ) : (
                  activeBatch && (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2.5">
                            <h2 className="text-base font-bold text-slate-900">
                              {activeBatch.batch_name}
                            </h2>
                            <StatusBadge status={activeBatch.status} />
                          </div>
                          <p className="text-xs text-slate-500 mt-1" suppressHydrationWarning>
                            Source: {activeBatch.source_file_name} • Uploaded by{" "}
                            {activeBatch.uploaded_by_name || "Admin"} on{" "}
                            {formatTimestamp(activeBatch.created_at)}
                          </p>
                        </div>

                        <div
                          data-tour="pdf-actions"
                          className="flex flex-wrap items-center gap-2"
                        >
                          <a
                            href={`/api/batches/${activeBatch.id}/combined-pdf`}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white px-3.5 py-2 text-xs font-semibold transition"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Combined Printable PDF
                          </a>

                          {activeBatch.valid_records > 0 &&
                            activeBatch.status !== "completed" && (
                              <button
                                onClick={() => handleGenerate()}
                                disabled={generating}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0089C7] hover:bg-[#0074aa] disabled:opacity-60 text-white px-3.5 py-2 text-xs font-semibold transition cursor-pointer"
                              >
                                {generating ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <FileText className="h-3.5 w-3.5" />
                                )}
                                {generating
                                  ? "Generating PDFs..."
                                  : "Generate All PDFs"}
                              </button>
                            )}

                          {hasGenerationFailures && (
                            <button
                              onClick={() => handleGenerate({ retryOnly: true })}
                              disabled={generating}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white px-3.5 py-2 text-xs font-semibold transition cursor-pointer"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Retry Failed
                            </button>
                          )}

                          {activeBatch.generated_records > 0 && (
                            <a
                              href={`/api/batches/${activeBatch.id}/download`}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-semibold transition"
                            >
                              <Archive className="h-3.5 w-3.5" />
                              Download All ZIP ({activeBatch.generated_records})
                            </a>
                          )}

                          {hasAnyErrors && (
                            <a
                              href={`/api/batches/${activeBatch.id}/errors?format=csv`}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 px-3 py-2 text-xs font-semibold transition"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Error Report (CSV)
                            </a>
                          )}
                        </div>
                      </div>

                      <div
                        data-tour="office-selector"
                        className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2 text-xs text-slate-700">
                          <MapPin className="h-4 w-4 text-[#0089C7] shrink-0" />
                          <span className="font-semibold">
                            Reverse-Side Office Address (Page 2):
                          </span>
                        </div>
                        <div className="flex items-center gap-2 flex-1 max-w-md">
                          <select
                            value={activeBatch.office_id || DEFAULT_OFFICE_ID}
                            disabled={updatingOffice || generating}
                            onChange={(e) => handleBatchOfficeChange(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-[#0089C7] focus:outline-none cursor-pointer disabled:opacity-60"
                          >
                            {OFFICE_LOCATIONS.map((office) => (
                              <option key={office.id} value={office.id}>
                                {office.label}
                              </option>
                            ))}
                          </select>
                          {updatingOffice && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0089C7] shrink-0" />
                          )}
                        </div>
                      </div>

                      {actionError && (
                        <div className="mt-4 rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-700 flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>{actionError}</span>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
                        <MetricCard
                          label="Total Rows"
                          value={activeBatch.total_records}
                          tone="slate"
                        />
                        <MetricCard
                          label="Valid Rows"
                          value={activeBatch.valid_records}
                          tone="sky"
                        />
                        <MetricCard
                          label="Errors / Failed"
                          value={activeBatch.failed_records}
                          tone={activeBatch.failed_records > 0 ? "red" : "slate"}
                        />
                        <MetricCard
                          label="Generated PDFs"
                          value={activeBatch.generated_records}
                          tone="emerald"
                        />
                      </div>
                    </>
                  )
                )}
              </section>

              {/* Employee Table */}
              <section
                data-tour="employee-table"
                className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { key: "all", label: `All (${employees.length})` },
                        {
                          key: "valid",
                          label: `Valid (${employees.filter(
                            (e) => e.validation_errors.length === 0
                          ).length
                            })`,
                        },
                        {
                          key: "errors",
                          label: `Errors (${employees.filter(
                            (e) =>
                              e.validation_errors.length > 0 ||
                              e.generation_status === "failed"
                          ).length
                            })`,
                        },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.key}
                        onClick={() => setFilterTab(tab.key)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${filterTab === tab.key
                            ? "bg-[#0089C7] text-white"
                            : "text-slate-600 hover:bg-slate-100"
                          }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {loadingBatch && (
                    <span className="text-xs text-slate-400 flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Loading records...
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                        <th className="py-2.5 px-4">Row</th>
                        <th className="py-2.5 px-4">Emp. ID</th>
                        <th className="py-2.5 px-4">Name & Designation</th>
                        <th className="py-2.5 px-4">Photo</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredEmployees.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-8 text-center text-slate-400"
                          >
                            No records match this filter.
                          </td>
                        </tr>
                      ) : (
                        filteredEmployees.map((emp) => {
                          const hasErr =
                            emp.validation_errors.length > 0 ||
                            emp.generation_status === "failed";
                          return (
                            <tr
                              key={emp.id}
                              className={
                                hasErr ? "bg-red-50/40" : "hover:bg-slate-50/70"
                              }
                            >
                              <td className="py-3 px-4 font-mono text-slate-500">
                                {emp.row_number}
                              </td>
                              <td className="py-3 px-4 font-semibold text-slate-900">
                                {emp.employee_id || "—"}
                              </td>
                              <td className="py-3 px-4">
                                <div className="font-medium text-slate-900">
                                  {emp.name || "—"}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {emp.designation || "—"} • Bld:{" "}
                                  {emp.blood_group || "—"}
                                </div>
                                {emp.validation_errors.length > 0 && (
                                  <ul className="mt-1.5 space-y-0.5 text-[11px] text-red-600">
                                    {emp.validation_errors.map((err, idx) => (
                                      <li key={idx}>
                                        • <strong>{err.field}:</strong>{" "}
                                        {err.message}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {emp.generation_error && (
                                  <p className="mt-1 text-[11px] text-red-600">
                                    • Generation error: {emp.generation_error}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                {emp.photo_storage_key ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-medium">
                                    <ImageIcon className="h-3 w-3" />
                                    Matched
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-red-700 bg-red-50 px-2 py-0.5 rounded text-[11px] font-medium">
                                    <XCircle className="h-3 w-3" />
                                    Missing
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                <StatusBadge status={emp.generation_status} />
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                                <button
                                  onClick={() => openPreview(emp)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition cursor-pointer"
                                >
                                  <Eye className="h-3 w-3" />
                                  Preview / Adjust
                                </button>
                                {(emp.employee_id || emp.name) && (
                                  <a
                                    href={`/api/employees/${emp.id}/pdf`}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#0089C7] hover:bg-[#0074aa] px-2.5 py-1 text-[11px] font-medium text-white transition"
                                  >
                                    <Download className="h-3 w-3" />
                                    PDF
                                  </a>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      </main>

      {/* Card Preview Modal */}
      {previewEmployee && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-y-auto flex flex-col max-h-[95vh]">
            <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  ID Card Preview — {previewEmployee.name} (
                  {previewEmployee.employee_id})
                </h3>
                <p className="text-xs text-slate-500">
                  55mm × 85mm Print Layout (Front & Reverse)
                </p>
              </div>
              <div className="flex items-center gap-2">
                {(() => {
                  const list =
                    filteredEmployees.length > 0 ? filteredEmployees : employees;
                  const idx = list.findIndex((e) => e.id === previewEmployee.id);
                  return (
                    <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1">
                      <button
                        type="button"
                        onClick={() => navigatePreview(-1)}
                        disabled={idx <= 0 || savingPhoto}
                        title="Previous Card (auto-saves photo changes)"
                        className="p-1 rounded text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="text-[11px] font-semibold text-slate-600 px-1 tabular-nums">
                        {idx >= 0 ? `${idx + 1} / ${list.length}` : "-"}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigatePreview(1)}
                        disabled={idx === -1 || idx >= list.length - 1 || savingPhoto}
                        title="Next Card (auto-saves photo changes)"
                        className="p-1 rounded text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })()}
                {(previewEmployee.employee_id || previewEmployee.name) && (
                  <a
                    href={`/api/employees/${previewEmployee.id}/pdf`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0089C7] hover:bg-[#0074aa] text-white px-3 py-1.5 text-xs font-semibold transition"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download PDF
                  </a>
                )}
                <button
                  onClick={handleClosePreview}
                  disabled={savingPhoto}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-200 overflow-auto p-2 flex items-center justify-center min-h-[260px]">
              <IdCardPreview
                employee={previewEmployee}
                photoZoom={photoZoom}
                photoOffsetX={photoOffsetX}
                photoOffsetY={photoOffsetY}
                photoRotation={photoRotation}
              />
            </div>

            {/* Reverse-Side Address Selector inside Preview */}
            <div className="px-5 py-2.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#0089C7]" />
                Back-Side Office Address:
              </label>
              <select
                value={previewEmployee.office_id || DEFAULT_OFFICE_ID}
                disabled={updatingOffice}
                onChange={(e) => handleEmployeeOfficeChange(e.target.value)}
                className="flex-1 max-w-sm rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-[#0089C7] focus:outline-none cursor-pointer"
              >
                {OFFICE_LOCATIONS.map((office) => (
                  <option key={office.id} value={office.id}>
                    {office.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Interactive Photo Zoom & Alignment Controls */}
            {previewEmployee.photo_storage_key && (
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 space-y-2.5 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Adjust Photo Zoom &amp; Center Alignment
                  </span>
                  <div className="flex items-center gap-2">
                    {photoSavedMsg && (
                      <span className="text-xs font-medium text-emerald-600 flex items-center gap-1">
                        <Check className="h-3.5 w-3.5" />
                        {photoSavedMsg}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoZoom(1);
                        setPhotoOffsetX(0);
                        setPhotoOffsetY(0);
                        setPhotoRotation(0);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={handleSavePhotoFraming}
                      disabled={savingPhoto}
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      {savingPhoto ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      Save Photo
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  {/* Zoom Slider */}
                  <div className="flex items-center gap-2 flex-1 min-w-[190px]">
                    <button
                      type="button"
                      onClick={() =>
                        setPhotoZoom((z) => Math.max(0.8, Number((z - 0.05).toFixed(2))))
                      }
                      className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
                      title="Zoom Out"
                    >
                      <ZoomOut className="h-3.5 w-3.5 text-slate-600" />
                    </button>
                    <input
                      type="range"
                      min={0.8}
                      max={2.5}
                      step={0.05}
                      value={photoZoom}
                      onChange={(e) => setPhotoZoom(Number(e.target.value))}
                      className="w-full accent-[#0089C7] cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPhotoZoom((z) => Math.min(2.5, Number((z + 0.05).toFixed(2))))
                      }
                      className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
                      title="Zoom In"
                    >
                      <ZoomIn className="h-3.5 w-3.5 text-slate-600" />
                    </button>
                    <span className="font-mono text-[11px] text-slate-600 w-10 text-right">
                      {photoZoom.toFixed(2)}x
                    </span>
                  </div>

                  {/* Left / Center / Right, Up / Down & Diagonal Nudge */}
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPhotoOffsetX((x) => Math.max(-40, x - 3))}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 cursor-pointer"
                      title="Move Photo Left"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      Left
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoOffsetX(0)}
                      className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 cursor-pointer"
                      title="Center Horizontally"
                    >
                      Center
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoOffsetX((x) => Math.min(40, x + 3))}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 cursor-pointer"
                      title="Move Photo Right"
                    >
                      Right
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoOffsetY((y) => Math.max(-40, y - 3))}
                      className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                      title="Move Photo Up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoOffsetY((y) => Math.min(40, y + 3))}
                      className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                      title="Move Photo Down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <span className="mx-0.5 text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoOffsetX((x) => Math.max(-40, x - 3));
                        setPhotoOffsetY((y) => Math.max(-40, y - 3));
                      }}
                      className="px-1.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      title="Move Diagonally Up-Left"
                    >
                      ↖
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoOffsetX((x) => Math.min(40, x + 3));
                        setPhotoOffsetY((y) => Math.max(-40, y - 3));
                      }}
                      className="px-1.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      title="Move Diagonally Up-Right"
                    >
                      ↗
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoOffsetX((x) => Math.max(-40, x - 3));
                        setPhotoOffsetY((y) => Math.min(40, y + 3));
                      }}
                      className="px-1.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      title="Move Diagonally Down-Left"
                    >
                      ↙
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoOffsetX((x) => Math.min(40, x + 3));
                        setPhotoOffsetY((y) => Math.min(40, y + 3));
                      }}
                      className="px-1.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      title="Move Diagonally Down-Right"
                    >
                      ↘
                    </button>
                  </div>
                </div>

                {/* Diagonal Tilt / Straighten Slider */}
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[11px] font-medium text-slate-600 shrink-0">
                    Tilt / Diagonal:
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPhotoRotation((r) => Math.max(-25, Number((r - 0.5).toFixed(1))))
                    }
                    className="px-1.5 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] text-slate-700 cursor-pointer"
                    title="Tilt Counter-Clockwise"
                  >
                    -0.5°
                  </button>
                  <input
                    type="range"
                    min={-25}
                    max={25}
                    step={0.5}
                    value={photoRotation}
                    onChange={(e) => setPhotoRotation(Number(e.target.value))}
                    className="flex-1 accent-[#0089C7] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPhotoRotation((r) => Math.min(25, Number((r + 0.5).toFixed(1))))
                    }
                    className="px-1.5 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] text-slate-700 cursor-pointer"
                    title="Tilt Clockwise"
                  >
                    +0.5°
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhotoRotation(0)}
                    className="px-1.5 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 cursor-pointer"
                    title="Reset Tilt to 0°"
                  >
                    0°
                  </button>
                  <span className="font-mono text-[11px] text-slate-600 w-12 text-right">
                    {photoRotation > 0 ? `+${photoRotation.toFixed(1)}°` : `${photoRotation.toFixed(1)}°`}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Live Interactive Tutorial */}
      <InteractiveTutorial open={tutorialOpen} onClose={handleCloseTutorial} />

      {/* Blank ID Cards Download Modal */}
      {blankModalOpen && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setBlankModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#0089C7]" />
                <h3 className="text-sm font-bold text-slate-900">
                  Download Blank ID Card Designs
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBlankModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              <p className="leading-relaxed">
                Download print-ready <strong>55mm × 85mm</strong> blank Form-X ID
                cards with underlined writable fields and the selected office
                address on the reverse side.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Office Address (Reverse Side)
                </label>
                <select
                  value={blankOfficeId}
                  onChange={(e) => setBlankOfficeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0089C7] focus:outline-none cursor-pointer"
                >
                  <option value="all">
                    All Office Locations ({OFFICE_LOCATIONS.length} Front &amp; Back sets)
                  </option>
                  {OFFICE_LOCATIONS.map((office) => (
                    <option key={office.id} value={office.id}>
                      {office.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBlankModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <a
                  href={`/api/templates/blank-id-pdf?officeId=${encodeURIComponent(blankOfficeId)}`}
                  onClick={() => setBlankModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0089C7] hover:bg-[#0074aa] text-white px-4 py-2 text-xs font-semibold transition"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Blank PDF
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Platform Info Modal */}
      {infoOpen && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInfoOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-[#0089C7]" />
                <h3 className="text-sm font-bold text-slate-900">
                  About Ina TechFM ID Card Platform
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInfoOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700 leading-relaxed">
              <p>
                <strong>Ina TechFM Bulk ID Card Generation System</strong>{" "}
                automates Form-X employee ID card creation directly from your
                Excel (.xlsx) workbooks — cleaning photo backgrounds to pure
                white, aligning faces, upscaling low-resolution images, matching
                office addresses by location, and exporting print-ready{" "}
                <strong>55mm × 85mm</strong> front &amp; back PDFs.
              </p>

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-1.5 text-amber-950">
                <p className="font-bold flex items-center gap-1.5 text-xs">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  Important: Active Sheet &amp; Cache Behavior
                </p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    Once a <strong>new Excel sheet</strong> is uploaded, the old
                    sheet&apos;s data is replaced and no longer shown in the
                    dashboard.
                  </li>
                  <li>
                    To recheck previous entries, you can compare with your
                    downloaded PDF or original Excel file,{" "}
                    <strong>
                      or simply upload the same Excel sheet again
                    </strong>{" "}
                    — it is saved in cache memory so it loads much faster
                    without duplicating or re-processing entries.
                  </li>
                </ul>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setInfoOpen(false)}
                  className="rounded-lg bg-[#0089C7] hover:bg-[#0074aa] text-white px-4 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "slate" | "sky" | "red" | "emerald";
}) {
  const styles = {
    slate: "bg-slate-50 border-slate-200 text-slate-900",
    sky: "bg-sky-50 border-sky-200 text-[#0089C7]",
    red: "bg-red-50 border-red-200 text-red-700",
    emerald: "bg-emerald-50 border-emerald-200 text-emerald-700",
  }[tone];

  return (
    <div className={`rounded-lg border px-3.5 py-2.5 ${styles}`}>
      <p className="text-[11px] font-medium opacity-80">{label}</p>
      <p className="text-xl font-bold mt-0.5">{value}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    ready: "bg-sky-50 text-[#0089C7] border-sky-200",
    valid: "bg-sky-50 text-[#0089C7] border-sky-200",
    processing: "bg-amber-50 text-amber-700 border-amber-200",
    completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
    failed: "bg-red-50 text-red-700 border-red-200",
    invalid: "bg-red-50 text-red-700 border-red-200",
    uploaded: "bg-slate-100 text-slate-700 border-slate-200",
    pending: "bg-slate-100 text-slate-700 border-slate-200",
  };
  const cls = map[status] || "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-wide ${cls}`}
    >
      {status}
    </span>
  );
}
