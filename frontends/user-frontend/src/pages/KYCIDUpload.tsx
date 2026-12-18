import { useQuery, useMutation } from "@tanstack/react-query";
import { ask } from "@/components/UI/feedback";
import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Upload,
  FileText,
  CreditCard,
  IdCard,
  Eye,
  Sun,
  Camera,
  Loader2,
} from "lucide-react";
import { api } from "@/api/client";

type DocumentType = "passport" | "drivers_license" | "national_id";

export default function KYCIDUpload() {
  const navigate = useNavigate();
  const frontInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);

  const [documentType, setDocumentType] =
    useState<DocumentType>("drivers_license");
  const [frontImage, setFrontImage] = useState<File | null>(null);
  const [backImage, setBackImage] = useState<File | null>(null);

  // Upload state
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSide, setUploadSide] = useState("front");
  const docs = useQuery({
    queryKey: ["kyc-documents"],
    queryFn: api.kycGetDocuments,
    retry: false,
  });
  const checklist = useQuery({
    queryKey: ["kyc-checklist"],
    queryFn: api.kycGetChecklist,
    retry: false,
  });
  const locked = ["submitted", "under_review", "approved"].includes(
    checklist.data?.case_status??"",
  );
  const remove = useMutation({
    mutationFn: api.kycDeleteDocument,
    onSuccess: async () => {
      await Promise.all([docs.refetch(), checklist.refetch()]);
    },
  });
  const busy = isUploading || remove.isPending || locked;
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (
    side: "front" | "back",
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (file) {
      // Basic validation (the server re-checks the real file content)
      if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type)) {
        setError("Please upload a JPG, PNG or PDF file");
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        setError("File size must be less than 10MB");
        return;
      }
      if (side === "front") setFrontImage(file);
      else setBackImage(file);
      setError(null);
    }
  };

  const canContinue = frontImage && (documentType === "passport" || backImage);

  const uploadFile = async (file: File, side: "front" | "back") => {
    // 1. Get upload URL
    const { doc_id, upload_url, file_ref } = await api.kycRequestUploadUrl(
      documentType,
      side,
    );

    // 2. Upload actual file
    await api.kycUploadFile(upload_url, file);

    // 3. Confirm upload
    await api.kycConfirmUpload(doc_id, file_ref, side, file.size, file.type);
  };

  const handleSubmit = async () => {
    if (!canContinue) return;

    setIsUploading(true);
    setError(null);
    setUploadSide("front");

    try {
      // Upload front
      if (frontImage) {
        await uploadFile(frontImage, "front");
      }
      setUploadSide("back");

      // Upload back if needed
      if (documentType !== "passport" && backImage) {
        await uploadFile(backImage, "back");
      }

      navigate("/dashboard/kyc/face-verification");
    } catch (e) {
      void docs.refetch();
      setError((e instanceof Error && e.message) || "Failed to upload documents. Please try again.");
      setIsUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-secondary py-12 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Progress Stepper */}
        <div className="flex items-center justify-between mb-12">
          {[
            { num: 1, label: "Intro", completed: true },
            { num: 2, label: "Personal Info", completed: true },
            { num: 3, label: "ID Upload", active: true },
            { num: 4, label: "Face Verification", active: false },
            { num: 5, label: "Complete", active: false },
          ].map((step, idx) => (
            <div key={step.num} className="flex items-center">
              <div className="flex flex-col items-center">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold ${
                    step.completed
                      ? "bg-green-500 text-white"
                      : step.active
                        ? "bg-primary text-white"
                        : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {step.completed ? <Check className="w-5 h-5" /> : step.num}
                </div>
                <span className="text-xs mt-2 text-muted-foreground hidden sm:block">
                  {step.label}
                </span>
              </div>
              {idx < 4 && (
                <div
                  className={`w-8 sm:w-16 h-0.5 mx-2 ${step.completed ? "bg-green-500" : "bg-secondary"}`}
                />
              )}
            </div>
          ))}
        </div>

        {/* Upload Card */}
        <div className="bg-card rounded-2xl shadow-lg p-8">
          <h1 className="text-2xl font-bold text-foreground mb-2">
            Upload Your ID
          </h1>
          <p className="text-muted-foreground mb-8">
            Choose a valid government-issued ID
          </p>

          {locked && (
            <p role="status">
              Verification is under review or approved. Documents are locked.
            </p>
          )}
          {docs.isError && (
            <button className="text-link mb-4" onClick={() => docs.refetch()}>
              Uploaded documents unavailable. Retry
            </button>
          )}
          {docs.data?.documents.map((doc) => (
            <div
              key={doc.id}
              className="mb-4 p-3 bg-secondary rounded-xl text-sm"
            >
              <p>
                {doc.doc_type.replace(/_/g, " ")} · {doc.status}
              </p>
              <p>
                Front {doc.has_front ? "received" : "missing"}
                {doc.doc_type !== "passport" &&
                  (doc.has_back ? " · Back received" : " · Back missing")}
              </p>
              {!locked && checklist.data?.case_status && (
                <button
                  className="mt-2 text-loss underline"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await ask(
                        "Remove the saved " +
                          doc.doc_type.replace(/_/g, " ") +
                          " and its uploaded files? You will need to upload a replacement.",
                        "Remove document",
                      )
                    )
                      remove.mutate(doc.id);
                  }}
                >
                  Remove for replacement
                </button>
              )}
            </div>
          ))}
          {remove.isError && <p role="alert">{remove.error.message}</p>}
          {/* Document Type Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-4 mb-8">
            {[
              {
                type: "passport" as DocumentType,
                icon: FileText,
                label: "Passport",
              },
              {
                type: "drivers_license" as DocumentType,
                icon: CreditCard,
                label: "Driver's License",
              },
              {
                type: "national_id" as DocumentType,
                icon: IdCard,
                label: "National ID",
              },
            ].map(({ type, icon: Icon, label }) => (
              <button
                key={type}
                aria-pressed={documentType===type}
                onClick={() => {
                  if(documentType===type)return;
                  setDocumentType(type);
                  setFrontImage(null);
                  setBackImage(null);
                  if (frontInputRef.current) frontInputRef.current.value = "";
                  if (backInputRef.current) backInputRef.current.value = "";
                }}
                disabled={busy}
                className={`flex sm:block items-center gap-3 p-3 rounded-xl border-2 transition-all ${
                  documentType === type
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-border"
                } ${isUploading ? "opacity-50 cursor-not-allowed" : ""}`}
              >
                <Icon
                  className={`w-6 h-6 sm:mx-auto sm:mb-2 ${documentType === type ? "text-foreground" : "text-muted-foreground"}`}
                />
                <p
                  className={`text-sm font-medium ${documentType === type ? "text-foreground" : "text-muted-foreground"}`}
                >
                  {label}
                </p>
              </button>
            ))}
          </div>

          {/* Upload Zones */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
            {/* Front Upload */}
            <div>
              <p className="text-sm font-medium text-foreground mb-3">
                Front of ID
              </p>
              <input
                ref={frontInputRef}
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                onChange={(e) => handleFileChange("front", e)}
                className="hidden"
                disabled={busy}
              />
              <button
                onClick={() => frontInputRef.current?.click()}
                disabled={busy}
                className={`w-full h-40 border-2 border-dashed rounded-xl flex flex-col items-center justify-center transition-colors ${
                  frontImage
                    ? "border-green-500 bg-green-500/10"
                    : "border-border hover:border-border"
                } ${isUploading ? "opacity-50 cursor-not-allowed" : ""}`}
              >
                {frontImage ? (
                  <>
                    <Check className="w-8 h-8 text-gain mb-2" />
                    <p className="text-sm text-gain font-medium">
                      {frontImage.name}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Click to change
                    </p>
                  </>
                ) : (
                  <>
                    <Upload className="w-8 h-8 text-foreground mb-2" />
                    <p className="text-sm text-muted-foreground">
                      Choose a file
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      JPG, PNG, PDF
                    </p>
                  </>
                )}
              </button>
            </div>

            {/* Back Upload (not for passport) */}
            <div>
              <p className="text-sm font-medium text-foreground mb-3">
                Back of ID{" "}
                {documentType === "passport" && (
                  <span className="text-muted-foreground">(not required)</span>
                )}
              </p>
              <input
                ref={backInputRef}
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                onChange={(e) => handleFileChange("back", e)}
                className="hidden"
                disabled={documentType === "passport" || busy}
              />
              <button
                onClick={() => backInputRef.current?.click()}
                disabled={documentType === "passport" || busy}
                className={`w-full h-40 border-2 border-dashed rounded-xl flex flex-col items-center justify-center transition-colors ${
                  documentType === "passport"
                    ? "border-border bg-secondary cursor-not-allowed"
                    : backImage
                      ? "border-green-500 bg-green-500/10"
                      : "border-border hover:border-border"
                } ${isUploading && documentType !== "passport" ? "opacity-50 cursor-not-allowed" : ""}`}
              >
                {documentType === "passport" ? (
                  <p className="text-sm text-muted-foreground">
                    Not required for passport
                  </p>
                ) : backImage ? (
                  <>
                    <Check className="w-8 h-8 text-gain mb-2" />
                    <p className="text-sm text-gain font-medium">
                      {backImage.name}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Click to change
                    </p>
                  </>
                ) : (
                  <>
                    <Upload className="w-8 h-8 text-foreground mb-2" />
                    <p className="text-sm text-muted-foreground">
                      Choose a file
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      JPG, PNG, PDF
                    </p>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Tips */}
          <div className="bg-secondary rounded-xl p-4 mb-8">
            <p className="text-sm font-medium text-foreground mb-3">
              Tips for successful upload
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-4">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-foreground" />
                <span className="text-xs text-muted-foreground">
                  All corners visible
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Sun className="w-4 h-4 text-foreground" />
                <span className="text-xs text-muted-foreground">
                  Good lighting
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-foreground" />
                <span className="text-xs text-muted-foreground">
                  No glare or blur
                </span>
              </div>
            </div>
          </div>

          {error && (
            <div className="mb-6 p-3 bg-red-500/10 text-loss rounded-lg text-sm">
              {error}
            </div>
          )}

          {/* Navigation */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => navigate("/dashboard/kyc/personal-info")}
              disabled={busy}
              className={`flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors ${isUploading ? "opacity-50" : ""}`}
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              onClick={handleSubmit}
              disabled={!canContinue || busy}
              className={`px-8 py-3 rounded-xl font-semibold flex items-center gap-2 transition-colors ${
                canContinue && !isUploading
                  ? "bg-primary text-white hover:bg-blue-700"
                  : "bg-secondary text-muted-foreground cursor-not-allowed"
              }`}
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Uploading {uploadSide}…
                </>
              ) : (
                <>
                  Continue
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
