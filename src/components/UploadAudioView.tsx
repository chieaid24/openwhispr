import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Upload, FileAudio, X, AlertCircle, Copy, Check, Loader2 } from "lucide-react";
import { Button } from "./ui/button";
import { cn } from "./lib/utils";
import { useSettingsStore } from "../stores/settingsStore";

type UploadState = "idle" | "selected" | "transcribing" | "complete" | "error";

const SUPPORTED_EXTENSIONS = ["mp3", "wav", "m4a", "webm", "ogg", "oga", "flac", "aac"];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function UploadAudioView() {
  const { t } = useTranslation();
  const [state, setState] = useState<UploadState>("idle");
  const [file, setFile] = useState<{ name: string; path: string; size: string } | null>(null);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const cleanup = window.electronAPI?.onUploadTranscriptionProgress?.((data: any) => {
      if (typeof data?.percent === "number") setProgress(data.percent);
    });
    return () => {
      cleanup?.();
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  const acceptPath = async (filePath: string, name: string) => {
    const ext = name.split(".").pop()?.toLowerCase() ?? "";
    if (!SUPPORTED_EXTENSIONS.includes(ext)) {
      setError(t("notes.upload.supportedFormats"));
      setState("error");
      return;
    }
    const sizeBytes = (await window.electronAPI?.getFileSize?.(filePath)) ?? 0;
    setFile({ name, path: filePath, size: formatFileSize(sizeBytes) });
    setTranscript("");
    setError("");
    setState("selected");
  };

  const pickFile = async () => {
    const res = await window.electronAPI?.selectAudioFile?.();
    if (res && !res.canceled && res.filePath) {
      const name = res.filePath.replace(/\\/g, "/").split("/").pop() || res.filePath;
      await acceptPath(res.filePath, name);
    }
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    const filePath = window.electronAPI?.getPathForFile?.(f);
    if (filePath) await acceptPath(filePath, f.name);
  };

  const transcribe = async () => {
    if (!file) return;
    setState("transcribing");
    setProgress(null);
    setError("");
    try {
      const s = useSettingsStore.getState();
      const res = await window.electronAPI.transcribeAudioFile(file.path, {
        provider: s.localTranscriptionProvider === "nvidia" ? "nvidia" : "whisper",
        model: s.localTranscriptionProvider === "nvidia" ? s.parakeetModel : s.whisperModel,
        language: s.preferredLanguage,
      });
      if (res.success && res.text) {
        setTranscript(res.text);
        setState("complete");
        // Store in the dictation history so the transcript survives the session.
        void window.electronAPI.saveTranscription(res.text, null, {});
      } else {
        setError(res.error || t("notes.upload.transcriptionFailed"));
        setState("error");
      }
    } catch (err) {
      setError((err as Error).message || t("notes.upload.transcriptionFailed"));
      setState("error");
    }
  };

  const copyTranscript = async () => {
    await navigator.clipboard.writeText(transcript);
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2000);
  };

  const reset = () => {
    setFile(null);
    setTranscript("");
    setError("");
    setProgress(null);
    setState("idle");
  };

  return (
    <div className="px-4 pt-4 pb-6">
      <div className="mx-auto max-w-3xl space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{t("notes.upload.title")}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t("notes.upload.supportedFormats")}
          </p>
        </div>

        {(state === "idle" || state === "error") && (
          <button
            onClick={pickFile}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={onDrop}
            className={cn(
              "w-full rounded-lg border-2 border-dashed p-10 flex flex-col items-center justify-center gap-2 transition-colors",
              isDragOver
                ? "border-primary bg-primary/5"
                : "border-border hover:border-primary/50 hover:bg-foreground/2"
            )}
          >
            <Upload size={22} className="text-muted-foreground" />
            <span className="text-sm text-foreground">{t("notes.upload.dropOrBrowse")}</span>
            <span className="text-xs text-muted-foreground">{SUPPORTED_EXTENSIONS.join(", ")}</span>
          </button>
        )}

        {state === "error" && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 flex items-start gap-2.5">
            <AlertCircle size={15} className="text-destructive shrink-0 mt-0.5" />
            <p className="text-xs text-destructive leading-relaxed">{error}</p>
          </div>
        )}

        {file && state !== "idle" && state !== "error" && (
          <div className="rounded-lg border border-border bg-card/50 p-3 flex items-center gap-3">
            <FileAudio size={18} className="text-primary shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-foreground truncate">{file.name}</p>
              <p className="text-[11px] text-muted-foreground">{file.size}</p>
            </div>
            {state === "selected" && (
              <>
                <Button size="sm" className="h-7 text-xs" onClick={transcribe}>
                  {t("notes.upload.transcribe")}
                </Button>
                <button
                  onClick={reset}
                  aria-label={t("common.close")}
                  className="p-1 rounded-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X size={14} />
                </button>
              </>
            )}
            {state === "transcribing" && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 size={13} className="animate-spin" />
                {progress != null
                  ? `${Math.round(progress)}%`
                  : t("notes.upload.transcribingLocal")}
              </div>
            )}
          </div>
        )}

        {state === "complete" && (
          <div className="rounded-lg border border-border bg-card/50 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                {t("notes.upload.transcriptionComplete")}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={copyTranscript}
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  {copied ? t("controlPanel.history.copiedTitle") : t("common.copy")}
                </Button>
                <Button variant="outline" size="sm" className="h-7 text-xs" onClick={reset}>
                  {t("notes.upload.uploadAnother")}
                </Button>
              </div>
            </div>
            <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed max-h-96 overflow-y-auto">
              {transcript}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
