import React, { useState, useRef, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Upload, Download, X, AlertCircle, Siren, Calendar, ClipboardCheck, Eye, PencilLine } from "lucide-react";
import FireEvacAssessment from "../forms/FireEvacAssessment";
import { fireEvacAnchorDate, fireEvacDueDate, fireEvacDueState } from "@/lib/fire-evac-status";

// Define interfaces for data structures
interface FireEvacPlan {
  id: string; // Changed from _id to id to match schema
  residentId: string;
  // Null for assessments filled in the app (formKey set instead).
  fileStorageId: string | null;
  fileName: string | null;
  contentType: string | null;
  formKey?: string | null;
  completedAt?: string | null;
  finalizedBy?: string | null;
  updatedAt?: string | null;
  recordStatus: "draft" | "final";
  mobilityNeeds?: string;
  assistanceRequired?: string;
  medicalEquipment?: string;
  specialInstructions?: string;
  notes?: string;
  createdAt: number; // Will map from created_at in backend response
  dueDate: number; // Calculated on backend or frontend
  status: string; // e.g., "ok", "due-soon", "overdue"
  daysUntilDue: number; // Calculated or from backend
  version: number | null;
}

type Props = {
  residentId: string;
  residentName: string;
  onClose?: () => void;
};

export default function FireEvacManagement({ residentId, residentName, onClose }: Props) {
  const [fireEvacPlans, setFireEvacPlans] = useState<FireEvacPlan[]>([]);
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [drafts, setDrafts] = useState<FireEvacPlan[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [openFormId, setOpenFormId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  
  const [formData, setFormData] = useState({
    mobilityNeeds: "",
    assistanceRequired: "",
    medicalEquipment: "",
    specialInstructions: "",
    notes: "",
  });

  // `silent` refreshes the list behind an open assessment. The full-panel spinner
  // unmounts the panel's children, which would remount the open editor.
  const fetchFireEvacPlans = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) setLoadingPlans(true);
    try {
      const [res, roleRes] = await Promise.all([
        fetch(`/api/care/fire-evac-plans?residentId=${residentId}`),
        fetch('/api/users/role'),
      ]);
      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }
      // The API returns the plans directly
      const data = await res.json();
      const role = roleRes.ok ? (await roleRes.json())?.role : null;
      setCanManage(role === 'admin' || role === 'supervisor');

      // Only final assessments count; the clock runs from the date completed
      // (uploads: the upload date). See lib/fire-evac-status.ts.
      const enrichedData = data.map((plan: any) => {
          const row = {
            status: plan.status ?? 'final',
            completedAt: plan.completedAt ? new Date(plan.completedAt) : null,
            createdAt: plan.createdAt ? new Date(plan.createdAt) : null,
          };
          const due = fireEvacDueDate(row) ?? new Date();
          const daysUntilDue = Math.ceil((due.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
          return {
              ...plan,
              recordStatus: row.status,
              createdAt: (fireEvacAnchorDate(row) ?? new Date()).getTime(),
              dueDate: due.getTime(),
              daysUntilDue,
              status: fireEvacDueState(due, new Date()),
          };
      });

      setDrafts(enrichedData.filter((p: FireEvacPlan) => p.recordStatus === 'draft'));
      setFireEvacPlans(
        enrichedData
          .filter((p: FireEvacPlan) => p.recordStatus === 'final')
          .sort((a: FireEvacPlan, b: FireEvacPlan) => b.createdAt - a.createdAt)
      );
    } catch (error: any) {
      console.error("Error fetching fire evac plans:", error);
      toast.error("Failed to load fire evacuation plans.");
      setFireEvacPlans([]);
    } finally {
      setLoadingPlans(false);
    }
  }, [residentId]);

  useEffect(() => {
    void fetchFireEvacPlans();
  }, [fetchFireEvacPlans]);

  const latestPlan = fireEvacPlans[0];

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!fileInputRef.current?.files?.[0]) {
      toast.error("Please select a file");
      return;
    }

    const file = fileInputRef.current.files[0];
    
    // Validate file type
    if (!file.type.includes("pdf") && !file.type.includes("document")) {
      toast.error("Please upload a PDF or document file");
      return;
    }

    setUploading(true);
    
    try {
      // Step 1: Upload file to /api/uploads
      const uploadFormData = new FormData();
      uploadFormData.append('file', file);
      uploadFormData.append('fileType', 'fire-evac');

      const uploadRes = await fetch('/api/uploads', {
        method: 'POST',
        body: uploadFormData,
      });

      if (!uploadRes.ok) {
        throw new Error("File upload failed");
      }

      const uploadData = await uploadRes.json();
      const fileId = uploadData.fileId;

      // Step 2: Create Fire Evac record with metadata
      const res = await fetch('/api/care/fire-evac-plans', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          residentId,
          fileStorageId: fileId,
          fileName: file.name,
          fileSize: file.size,
          contentType: file.type,
          mobilityNeeds: formData.mobilityNeeds,
          assistanceRequired: formData.assistanceRequired,
          medicalEquipment: formData.medicalEquipment,
          specialInstructions: formData.specialInstructions,
          notes: formData.notes,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || "Failed to save fire evacuation plan");
      }
      
      toast.success("Fire evacuation plan uploaded successfully!");
      setShowUploadForm(false);
      setFormData({
        mobilityNeeds: "",
        assistanceRequired: "",
        medicalEquipment: "",
        specialInstructions: "",
        notes: "",
      });
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      await fetchFireEvacPlans(); // Refresh plans list
    } catch (error: any) {
      console.error("Upload error:", error);
      toast.error(error.message || "Failed to upload fire evacuation plan");
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = (fileStorageId: string | null) => {
    if (!fileStorageId) return;
    window.open(`/api/uploads?fileId=${fileStorageId}`, '_blank');
  };

  // Start an assessment in the app. If an earlier in-app assessment exists,
  // offer to carry its answers over for re-evaluation.
  const startAssessment = async () => {
    setStarting(true);
    try {
      const prefillRes = await fetch(`/api/care/fire-evac-forms?residentId=${residentId}`);
      if (!prefillRes.ok) throw new Error("Could not prepare the form");
      const prefill = await prefillRes.json();
      let formData = prefill.blank;
      if (
        prefill.fromLatest &&
        window.confirm(
          `Start from the answers in version ${prefill.fromLatest.sourceVersion}? You will still need to review every item, set today's date and list the evaluators.\n\nChoose Cancel for a blank form.`
        )
      ) {
        formData = prefill.fromLatest.data;
      }
      const res = await fetch('/api/care/fire-evac-forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ residentId, formData }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "Could not start the assessment");
      const row = await res.json();
      await fetchFireEvacPlans();
      setOpenFormId(row.id);
    } catch (error: any) {
      toast.error(error.message || "Could not start the assessment");
    } finally {
      setStarting(false);
    }
  };

  const openPlan = (plan: FireEvacPlan) => {
    if (plan.formKey) setOpenFormId(plan.id);
    else handleDownload(plan.fileStorageId);
  };

  const statusColors = {
      ok: "bg-green-100 text-green-700 ring-green-600/20",
      "due-soon": "bg-yellow-100 text-yellow-800 ring-yellow-600/20",
      overdue: "bg-red-100 text-red-800 ring-red-600/20",
  };

  // Styles
  const labelClass = "text-xs font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 mb-2 block";
  const inputClass = "flex h-9 w-full rounded-md border border-gray-300 bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-50";
  const btnPrimary = "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-blue-600 text-white shadow hover:bg-blue-700 h-9 px-4 py-2";
  const btnSecondary = "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 border border-gray-200 bg-white shadow-sm hover:bg-gray-100 hover:text-gray-900 h-9 px-4 py-2";

  if (loadingPlans) {
    return (
      <div className="flex h-[300px] w-full items-center justify-center text-sm text-gray-500">
        <div className="flex flex-col items-center gap-2">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-current border-t-transparent" />
            <p>Loading plans...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 h-full max-h-[80vh] overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between border-b pb-4">
        <div>
          <h2 className="text-xl font-semibold leading-none tracking-tight">Fire Evacuation Assessments</h2>
          <p className="text-sm text-gray-500 mt-1.5">Resident evacuation assessments (F-62373) for {residentName}. Due within 3 days of admission and every 12 months.</p>
        </div>
        <div className="flex items-center gap-2">
            {canManage && !showUploadForm && (
                <button onClick={() => void startAssessment()} disabled={starting} className={btnPrimary}>
                    <ClipboardCheck className="mr-2 h-4 w-4" />
                    {starting ? "Starting…" : "Fill assessment"}
                </button>
            )}
            {!showUploadForm && (
                <button
                    onClick={() => setShowUploadForm(true)}
                    className={canManage ? btnSecondary : btnPrimary}
                >
                    <Upload className="mr-2 h-4 w-4" />
                    Upload file
                </button>
            )}
            {onClose && (
                <button onClick={onClose} className="rounded-full p-1.5 hover:bg-gray-100 transition-colors">
                    <X className="h-4 w-4" />
                    <span className="sr-only">Close</span>
                </button>
            )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pr-2 space-y-6">
        
        {/* Upload Form */}
        {showUploadForm && (
            <div className="rounded-lg border bg-gray-50/50 p-4 animate-in fade-in zoom-in-95 duration-200">
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-medium">Upload New Plan</h3>
                    <button onClick={() => setShowUploadForm(false)} className="text-xs text-gray-500 hover:text-gray-900">Cancel</button>
                </div>
                <form onSubmit={handleFileUpload} className="space-y-4">
                    <div className="space-y-2">
                        <label className={labelClass}>Plan Document (PDF/DOC) <span className="text-red-500">*</span></label>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".pdf,.doc,.docx"
                            required
                            className={inputClass}
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className={labelClass}>Mobility Needs</label>
                            <input
                                type="text"
                                className={inputClass}
                                value={formData.mobilityNeeds}
                                onChange={(e) => setFormData({ ...formData, mobilityNeeds: e.target.value })}
                                placeholder="e.g., Wheelchair, Walker"
                            />
                        </div>
                        <div className="space-y-2">
                            <label className={labelClass}>Assistance Required</label>
                            <input
                                type="text"
                                className={inputClass}
                                value={formData.assistanceRequired}
                                onChange={(e) => setFormData({ ...formData, assistanceRequired: e.target.value })}
                                placeholder="e.g., Two-person assist"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label className={labelClass}>Medical Equipment</label>
                        <input
                            type="text"
                            className={inputClass}
                            value={formData.medicalEquipment}
                            onChange={(e) => setFormData({ ...formData, medicalEquipment: e.target.value })}
                            placeholder="e.g., Oxygen tank"
                        />
                    </div>

                    <div className="space-y-2">
                         <label className={labelClass}>Special Instructions</label>
                         <textarea
                            className="flex min-h-[60px] w-full rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                            value={formData.specialInstructions}
                            onChange={(e) => setFormData({ ...formData, specialInstructions: e.target.value })}
                            placeholder="Any special evacuation instructions..."
                         />
                    </div>

                     <div className="space-y-2">
                         <label className={labelClass}>Notes</label>
                         <textarea
                            className="flex min-h-[60px] w-full rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                            value={formData.notes}
                            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                            placeholder="Additional notes..."
                         />
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                        <button type="button" onClick={() => setShowUploadForm(false)} className={btnSecondary}>Cancel</button>
                        <button type="submit" disabled={uploading} className={btnPrimary}>
                            {uploading && <div className="mr-2 h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />}
                            Upload Plan
                        </button>
                    </div>
                </form>
            </div>
        )}

        {/* In-app drafts (supervisors/admins only) */}
        {drafts.length > 0 && (
            <div>
                <h3 className="text-sm font-medium mb-3 text-gray-500 uppercase tracking-wider">In progress</h3>
                <ul className="space-y-2">
                    {drafts.map((d) => (
                        <li key={d.id} className="flex items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                            <div className="text-sm">
                                <span className="font-medium text-gray-900">Draft assessment</span>
                                <span className="ml-2 text-gray-500">
                                    last saved {new Date(d.updatedAt || d.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                                </span>
                            </div>
                            <button onClick={() => setOpenFormId(d.id)} className={btnSecondary}>
                                <PencilLine className="mr-2 h-4 w-4" />
                                Continue
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        )}

        {/* Current Plan */}
        <div>
             <h3 className="text-sm font-medium mb-3 text-gray-500 uppercase tracking-wider">Current Plan</h3>
             {latestPlan ? (
                <div className="rounded-lg border bg-white p-6 shadow-sm">
                    <div className="flex items-start justify-between mb-6">
                        <div className="flex gap-4">
                            <div className="h-10 w-10 rounded bg-red-50 flex items-center justify-center text-red-600">
                                <Siren className="h-5 w-5" />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <h4 className="font-semibold text-gray-900">Version {latestPlan.version}</h4>
                                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${statusColors[latestPlan.status as keyof typeof statusColors] || statusColors.ok}`}>
                                        {latestPlan.status === 'ok' ? 'Current' : latestPlan.status === 'due-soon' ? 'Due Soon' : 'Overdue'}
                                    </span>
                                </div>
                                <div className="text-sm text-gray-500 mt-1 flex gap-4">
                                     <span className="flex items-center gap-1">
                                        {latestPlan.formKey ? 'Completed' : 'Uploaded'}: {new Date(latestPlan.createdAt || Date.now()).toLocaleDateString()}
                                     </span>
                                     {latestPlan.finalizedBy && <span>by {latestPlan.finalizedBy}</span>}
                                </div>
                            </div>
                        </div>
                        <button onClick={() => openPlan(latestPlan)} className={btnSecondary}>
                            {latestPlan.formKey ? <Eye className="mr-2 h-4 w-4" /> : <Download className="mr-2 h-4 w-4" />}
                            {latestPlan.formKey ? 'View / Print' : 'Download Plan'}
                        </button>
                    </div>

                    <div className="grid grid-cols-2 gap-6 p-4 bg-gray-50 rounded-lg border border-gray-100 mb-4">
                        <div>
                             <span className="text-xs font-medium text-gray-500 uppercase tracking-wider block mb-1">Due Date</span>
                             <div className="flex items-center gap-2 font-medium">
                                <Calendar className="h-4 w-4 text-gray-400" />
                                {new Date(latestPlan.dueDate).toLocaleDateString()}
                             </div>
                        </div>
                        <div>
                             <span className="text-xs font-medium text-gray-500 uppercase tracking-wider block mb-1">Days Remaining</span>
                             <span className={latestPlan.daysUntilDue < 30 ? "text-red-600 font-medium" : "text-gray-900"}>
                                {latestPlan.daysUntilDue} days
                             </span>
                        </div>
                    </div>

                    {!latestPlan.formKey && <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <span className="text-sm font-medium text-gray-900 block mb-1">Mobility Needs</span>
                                <p className="text-sm text-gray-600">{latestPlan.mobilityNeeds || "None listed"}</p>
                            </div>
                            <div>
                                <span className="text-sm font-medium text-gray-900 block mb-1">Assistance Required</span>
                                <p className="text-sm text-gray-600">{latestPlan.assistanceRequired || "None listed"}</p>
                            </div>
                        </div>
                        {latestPlan.medicalEquipment && (
                             <div>
                                <span className="text-sm font-medium text-gray-900 block mb-1">Medical Equipment</span>
                                <p className="text-sm text-gray-600">{latestPlan.medicalEquipment}</p>
                            </div>
                        )}
                         {latestPlan.specialInstructions && (
                             <div>
                                <span className="text-sm font-medium text-gray-900 block mb-1">Special Instructions</span>
                                <p className="text-sm text-gray-600">{latestPlan.specialInstructions}</p>
                            </div>
                        )}
                    </div>}
                </div>
             ) : (
                <div className="rounded-lg border border-dashed p-8 text-center bg-gray-50/50">
                    <AlertCircle className="mx-auto h-8 w-8 text-gray-400 mb-2" />
                    <p className="text-sm font-medium text-gray-900">No evacuation assessment on file</p>
                    <p className="text-xs text-gray-500 mt-1">One is required within 3 days of admission. Fill it in the app or upload a signed copy.</p>
                </div>
             )}
        </div>

        {/* Previous Plans */}
        {fireEvacPlans.length > 1 && (
            <div>
                 <h3 className="text-sm font-medium mb-3 text-gray-500 uppercase tracking-wider">History</h3>
                 <div className="rounded-md border">
                    <table className="w-full caption-bottom text-sm text-left">
                        <thead className="[&_tr]:border-b">
                            <tr className="border-b transition-colors hover:bg-gray-100/50 data-[state=selected]:bg-gray-100">
                                <th className="h-10 px-4 align-middle font-medium text-gray-500">Version</th>
                                <th className="h-10 px-4 align-middle font-medium text-gray-500">Date</th>
                                <th className="h-10 px-4 align-middle font-medium text-gray-500">Notes</th>
                                <th className="h-10 px-4 align-middle font-medium text-gray-500 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="[&_tr:last-child]:border-0">
                             {fireEvacPlans.slice(1).map((plan) => (
                                <tr key={plan.id} className="border-b transition-colors hover:bg-gray-100/50">
                                    <td className="p-4 align-middle font-medium">Version {plan.version}{plan.formKey ? <span className="ml-2 text-xs font-normal text-gray-500">in app</span> : null}</td>
                                    <td className="p-4 align-middle text-gray-500">{new Date(plan.createdAt || Date.now()).toLocaleDateString()}</td>
                                    <td className="p-4 align-middle text-gray-500 max-w-[200px] truncate">{plan.notes || "-"}</td>
                                    <td className="p-4 align-middle text-right">
                                        <button 
                                            onClick={() => openPlan(plan)}
                                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-900 hover:bg-gray-100"
                                            title={plan.formKey ? "View / Print" : "Download"}
                                            aria-label={plan.formKey ? `View version ${plan.version}` : `Download version ${plan.version}`}
                                        >
                                            {plan.formKey ? <Eye className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                                        </button>
                                    </td>
                                </tr>
                             ))}
                        </tbody>
                    </table>
                 </div>
            </div>
        )}
      </div>
      {openFormId && (
        <FireEvacAssessment
          id={openFormId}
          canEdit={canManage}
          onClose={() => setOpenFormId(null)}
          onChanged={() => void fetchFireEvacPlans({ silent: true })}
        />
      )}
    </div>
  );
}

