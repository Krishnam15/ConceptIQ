import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  Cloud,
  FileText,
  FolderOpen,
  Loader2,
  LogIn,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import type {
  ApiValidationDetail,
  AssessmentDifficulty,
  AssessmentEvaluation,
  LearningContext,
  ReferencePdfUpload,
} from '../types/assessment';

const MAX_PDF_FILES = 3;
const MAX_PDF_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_PDF_SIZE_BYTES = 10 * 1024 * 1024;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return window.btoa(binary);
}

function deriveTopicFromPdfName(fileName: string): string {
  return fileName
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

interface LearningSetupProps {
  topic: string;
  difficulty: AssessmentDifficulty;
  context: LearningContext;
  referenceFiles: ReferencePdfUpload[];
  isGenerating: boolean;
  isReopening: boolean;
  errorMessage: string | null;
  validationDetails: ApiValidationDetail[];
  reopenError: string | null;
  isSignedIn: boolean;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  savedAssessments: AssessmentEvaluation[];
  isLoadingHistory: boolean;
  historyError: string | null;
  onTopicChange: (value: string) => void;
  onDifficultyChange: (value: AssessmentDifficulty) => void;
  onContextChange: (value: LearningContext) => void;
  onReferenceFilesChange: (files: ReferencePdfUpload[]) => void;
  onSubmit: () => void;
  onReopenAssessment: (assessmentId: string) => void;
  onSignIn: () => void;
  onOpenSavedAssessment: (evaluation: AssessmentEvaluation) => void;
  onDeleteSavedAssessment: (assessmentId: string) => void;
}

type TopicCategory = 'all' | 'cs' | 'engineering' | 'sciences';

const TOPIC_CATEGORIES: { id: TopicCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'cs', label: 'CS Core' },
  { id: 'engineering', label: 'Web & Cloud' },
  { id: 'sciences', label: 'Sciences' },
];

const SUGGESTED_TOPICS: { label: string; category: Exclude<TopicCategory, 'all'> }[] = [
  { label: 'Operating Systems', category: 'cs' },
  { label: 'Database Indexing & Transactions', category: 'cs' },
  { label: 'Computer Networks', category: 'cs' },
  { label: 'Graph Algorithms & Complexity', category: 'cs' },
  { label: 'React Rendering & Reconciliation', category: 'engineering' },
  { label: 'Distributed Consensus & CAP Theorem', category: 'engineering' },
  { label: 'Thermodynamics & Entropy', category: 'sciences' },
  { label: 'Cellular Respiration & Metabolism', category: 'sciences' },
];

const DIFFICULTY_OPTIONS: {
  value: AssessmentDifficulty;
  label: string;
  summary: string;
}[] = [
  {
    value: 'beginner',
    label: 'Beginner',
    summary: 'Core mental models, foundational principles, and clear conceptual distinctions.',
  },
  {
    value: 'intermediate',
    label: 'Intermediate',
    summary: 'Applied system behavior, trade-offs, interactions, and realistic edge cases.',
  },
  {
    value: 'advanced',
    label: 'Advanced',
    summary: 'Deep architectural reasoning, subtle invariants, and complex failure modes.',
  },
];

const CONTEXT_OPTIONS: {
  value: LearningContext;
  label: string;
  description: string;
}[] = [
  {
    value: 'University Examinations',
    label: 'University Examinations',
    description: 'Academic rigor focused on theoretical mechanisms and analytical reasoning.',
  },
  {
    value: 'Technical Interviews',
    label: 'Technical Interviews',
    description: 'Scenario-driven design trade-offs, debugging intuition, and systems thinking.',
  },
  {
    value: 'Self-learning',
    label: 'Self-learning',
    description: 'Intuition-building scenarios designed to uncover and correct misconceptions.',
  },
];

export function LearningSetup({
  topic,
  difficulty,
  context,
  referenceFiles,
  isGenerating,
  isReopening,
  errorMessage,
  validationDetails,
  reopenError,
  isSignedIn,
  authReady,
  isSigningIn,
  authError,
  savedAssessments,
  isLoadingHistory,
  historyError,
  onTopicChange,
  onDifficultyChange,
  onContextChange,
  onReferenceFilesChange,
  onSubmit,
  onReopenAssessment,
  onSignIn,
  onOpenSavedAssessment,
  onDeleteSavedAssessment,
}: LearningSetupProps) {
  const [reopenId, setReopenId] = useState('');
  const [topicCategory, setTopicCategory] = useState<TopicCategory>('all');
  const [isReopenOpen, setIsReopenOpen] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeDifficulty =
    DIFFICULTY_OPTIONS.find((item) => item.value === difficulty) ?? DIFFICULTY_OPTIONS[1];
  const trimmedLength = topic.trim().length;
  const isBusy = isGenerating || isReopening || isReadingFiles;
  const canGenerate = trimmedLength >= 2 && trimmedLength <= 120 && !isBusy;
  const showReopenForm = isReopenOpen || Boolean(reopenError) || isReopening;
  const totalAttachedBytes = referenceFiles.reduce((sum, item) => sum + item.sizeBytes, 0);
  const remainingFileSlots = Math.max(0, MAX_PDF_FILES - referenceFiles.length);

  const visibleSuggestions =
    topicCategory === 'all'
      ? SUGGESTED_TOPICS.slice(0, 6)
      : SUGGESTED_TOPICS.filter((item) => item.category === topicCategory);

  async function processSelectedFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) {
      return;
    }

    setIsReadingFiles(true);
    setFileError(null);

    const nextFiles: ReferencePdfUpload[] = [...referenceFiles];
    let runningBytes = totalAttachedBytes;
    const issues: string[] = [];

    try {
      for (const file of incoming) {
        if (nextFiles.length >= MAX_PDF_FILES) {
          issues.push(`Maximum of ${MAX_PDF_FILES} PDF files allowed per assessment.`);
          break;
        }

        const isPdfMime = file.type.toLowerCase() === 'application/pdf';
        const hasPdfExtension = file.name.toLowerCase().endsWith('.pdf');
        if (!isPdfMime && !hasPdfExtension) {
          issues.push(`"${file.name}" skipped — only PDF files are supported.`);
          continue;
        }

        if (file.size === 0) {
          issues.push(`"${file.name}" skipped — file is empty.`);
          continue;
        }

        if (file.size > MAX_PDF_SIZE_BYTES) {
          issues.push(`"${file.name}" exceeds the 5 MB per-file limit.`);
          continue;
        }

        if (runningBytes + file.size > MAX_TOTAL_PDF_SIZE_BYTES) {
          issues.push(
            `"${file.name}" exceeds the 10 MB combined PDF limit across all attached files.`,
          );
          continue;
        }

        const isDuplicate = nextFiles.some(
          (existing) => existing.name === file.name && existing.sizeBytes === file.size,
        );
        if (isDuplicate) {
          issues.push(`"${file.name}" is already attached.`);
          continue;
        }

        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);

        if (!hasPdfMagicHeader(bytes)) {
          issues.push(`"${file.name}" does not appear to be a valid PDF document.`);
          continue;
        }

        const dataBase64 = bytesToBase64(bytes);
        nextFiles.push({
          id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          mimeType: 'application/pdf',
          dataBase64,
          sizeBytes: file.size,
        });
        runningBytes += file.size;
      }

      if (nextFiles.length !== referenceFiles.length) {
        onReferenceFilesChange(nextFiles);

        if (topic.trim().length === 0 && nextFiles[0]) {
          const suggested = deriveTopicFromPdfName(nextFiles[0].name);
          if (suggested.length >= 2) {
            onTopicChange(suggested);
          }
        }
      }

      if (issues.length > 0) {
        setFileError(issues.join(' '));
      }
    } catch {
      setFileError('Unable to read one or more selected PDF files. Please try again.');
    } finally {
      setIsReadingFiles(false);
    }
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files && event.target.files.length > 0) {
      void processSelectedFiles(event.target.files);
    }
    // Reset input value so selecting the same file again after removal works cleanly
    event.target.value = '';
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!isBusy && remainingFileSlots > 0) {
      setIsDraggingOver(true);
    }
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDraggingOver(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDraggingOver(false);
    if (isBusy) {
      return;
    }
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      void processSelectedFiles(event.dataTransfer.files);
    }
  }

  function handleRemoveFile(fileId: string) {
    setFileError(null);
    onReferenceFilesChange(referenceFiles.filter((file) => file.id !== fileId));
  }

  function handleClearAllFiles() {
    setFileError(null);
    onReferenceFilesChange([]);
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canGenerate) {
      return;
    }
    onSubmit();
  }

  function handleReopenSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = reopenId.trim();
    if (!cleaned || isBusy) {
      return;
    }
    onReopenAssessment(cleaned);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-10"
    >
      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left Editorial Column */}
        <section className="lg:col-span-5">
          <p className="text-xs font-semibold tracking-wide text-sky-700">
            Conceptual Assessment Engine
          </p>
          <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-slate-950 text-balance sm:text-4xl">
            Test conceptual mastery, not rote memorization.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            ConceptIQ generates five targeted multiple-choice scenarios calibrated to your subject, difficulty level, and study context, diagnoses likely misconceptions, and builds adaptive practice tailored to your results.
          </p>

          <ol className="mt-8 divide-y divide-slate-200 border-y border-slate-200">
            <li className="py-3.5">
              <p className="text-sm font-semibold text-slate-900">
                01. Configure your focus area
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                Choose any technical or academic topic, optionally attach PDF notes or readings, and select the rigor and exam style you are preparing for.
              </p>
            </li>
            <li className="py-3.5">
              <p className="text-sm font-semibold text-slate-900">
                02. Diagnose likely misconceptions
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                Answer five conceptual questions with answer keys held strictly server-side, then review why each distractor may have seemed appealing.
              </p>
            </li>
            <li className="py-3.5">
              <p className="text-sm font-semibold text-slate-900">
                03. Practice adaptively &amp; track progress
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                Follow your personalized learning path with fresh scenarios per priority concept and inspect your before-and-after improvement report.
              </p>
            </li>
          </ol>

          {/* Categorized Quick-Fill Topic Starter */}
          <div className="mt-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">
                Quick-fill example topics
              </p>
              <div
                role="tablist"
                aria-label="Filter example topics by subject"
                className="inline-flex items-center gap-0.5 rounded-lg bg-slate-200/70 p-0.5"
              >
                {TOPIC_CATEGORIES.map((category) => {
                  const isActive = topicCategory === category.id;
                  return (
                    <button
                      key={category.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setTopicCategory(category.id)}
                      className={`min-h-[30px] cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                        isActive
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {category.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {visibleSuggestions.map((suggestion) => {
                const isSelected =
                  topic.trim().toLowerCase() === suggestion.label.toLowerCase();
                return (
                  <button
                    key={suggestion.label}
                    type="button"
                    disabled={isBusy}
                    onClick={() => onTopicChange(suggestion.label)}
                    className={`min-h-[38px] cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                      isSelected
                        ? 'border-sky-700 bg-sky-50 text-sky-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-sky-600 hover:text-sky-800'
                    }`}
                  >
                    {suggestion.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right Interactive Setup Form */}
        <section
          aria-labelledby="setup-form-heading"
          className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-7"
        >
          <div className="border-b border-slate-200 pb-5">
            <h2
              id="setup-form-heading"
              className="text-xl font-semibold tracking-tight text-slate-950"
            >
              Configure Your Assessment
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              5 questions · 4 options each · Server-side grading &amp; misconception diagnosis
            </p>
          </div>

          <form onSubmit={handleFormSubmit} className="mt-6 space-y-6" noValidate>
            {/* Topic Input */}
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <label
                  htmlFor="conceptiq-topic"
                  className="text-sm font-semibold text-slate-900"
                >
                  Topic
                </label>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    trimmedLength > 105 ? 'text-amber-700' : 'text-slate-500'
                  }`}
                >
                  {trimmedLength}/120
                </span>
              </div>
              <div className="relative mt-2">
                <input
                  id="conceptiq-topic"
                  name="topic"
                  type="text"
                  required
                  maxLength={120}
                  disabled={isBusy}
                  value={topic}
                  onChange={(event) => onTopicChange(event.target.value)}
                  placeholder="e.g., Operating Systems, Distributed Consensus, Organic Chemistry"
                  className="block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3.5 pr-10 text-sm text-slate-950 placeholder:text-slate-400 transition-colors duration-150 focus:border-sky-600 focus:outline-2 focus:outline-offset-0 focus:outline-sky-600/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                />
                {topic.length > 0 && !isBusy && (
                  <button
                    type="button"
                    aria-label="Clear topic"
                    onClick={() => onTopicChange('')}
                    className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-sky-600"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              {topic.length > 0 && trimmedLength < 2 && (
                <p className="mt-1.5 text-xs text-red-700">
                  Enter at least 2 characters to describe your topic.
                </p>
              )}
            </div>

            {/* Difficulty Selector */}
            <fieldset disabled={isBusy}>
              <legend className="text-sm font-semibold text-slate-900">
                Difficulty Level
              </legend>
              <div
                role="radiogroup"
                aria-label="Difficulty level"
                className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1"
              >
                {DIFFICULTY_OPTIONS.map((option) => {
                  const isSelected = option.value === difficulty;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => onDifficultyChange(option.value)}
                      className={`min-h-[40px] cursor-pointer rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed ${
                        isSelected
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-slate-600">{activeDifficulty.summary}</p>
            </fieldset>

            {/* Learning Context Selector */}
            <fieldset disabled={isBusy}>
              <legend className="text-sm font-semibold text-slate-900">
                Learning Context
              </legend>
              <div
                role="radiogroup"
                aria-label="Learning context"
                className="mt-2 grid grid-cols-1 gap-2.5"
              >
                {CONTEXT_OPTIONS.map((option) => {
                  const isSelected = option.value === context;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => onContextChange(option.value)}
                      className={`flex min-h-[56px] w-full cursor-pointer items-start justify-between gap-4 rounded-lg border px-4 py-3 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed ${
                        isSelected
                          ? 'border-sky-700 bg-sky-50/60'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-950">
                          {option.label}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {option.description}
                        </p>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
                          isSelected
                            ? 'border-sky-700 bg-sky-700 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Reference PDF Materials Upload */}
            <fieldset disabled={isBusy}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <legend className="text-sm font-semibold text-slate-900">
                  Reference Materials{' '}
                  <span className="font-normal text-slate-500">(Optional PDFs)</span>
                </legend>
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  {referenceFiles.length}/{MAX_PDF_FILES} files
                  {totalAttachedBytes > 0
                    ? ` · ${formatFileSize(totalAttachedBytes)} / 10 MB`
                    : ' · Max 5 MB each'}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Attach lecture notes, chapters, or study guides so the generated scenarios reflect your exact material and terminology.
              </p>

              <input
                ref={fileInputRef}
                id="conceptiq-reference-pdfs"
                type="file"
                accept=".pdf,application/pdf"
                multiple
                disabled={isBusy || remainingFileSlots === 0}
                onChange={handleFileInputChange}
                className="sr-only"
              />

              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`mt-2.5 rounded-lg border border-dashed px-4 py-4 transition-colors duration-150 ${
                  remainingFileSlots === 0
                    ? 'border-slate-200 bg-slate-50/70'
                    : isDraggingOver
                      ? 'border-sky-600 bg-sky-50/70'
                      : 'border-slate-300 bg-slate-50/40 hover:border-sky-500 hover:bg-sky-50/30'
                }`}
              >
                <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600"
                    >
                      {isReadingFiles ? (
                        <Loader2 className="h-4 w-4 animate-spin text-sky-700" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">
                        {remainingFileSlots === 0
                          ? 'Maximum 3 PDF files attached'
                          : isReadingFiles
                            ? 'Reading selected PDF files...'
                            : 'Drop PDF files here or browse from your device'}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {remainingFileSlots === 0
                          ? 'Remove a file below if you want to attach a different document.'
                          : 'PDF only · Up to 3 files · 5 MB per file, 10 MB total'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy || remainingFileSlots === 0}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                  >
                    <span>Add PDF</span>
                  </button>
                </div>
              </div>

              {fileError && (
                <div
                  role="alert"
                  className="mt-2.5 flex items-start justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700"
                      aria-hidden="true"
                    />
                    <span className="leading-relaxed">{fileError}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss file notice"
                    onClick={() => setFileError(null)}
                    className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-amber-700 hover:bg-amber-100 hover:text-amber-950"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {referenceFiles.length > 0 && (
                <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-3.5 py-2">
                    <span className="text-xs font-medium text-slate-600">
                      Attached reference {referenceFiles.length === 1 ? 'document' : 'documents'}
                    </span>
                    {referenceFiles.length > 1 && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={handleClearAllFiles}
                        className="cursor-pointer text-xs font-medium text-slate-600 transition-colors hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                  <ul className="divide-y divide-slate-200">
                    {referenceFiles.map((file) => (
                      <li
                        key={file.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText
                            className="h-4 w-4 shrink-0 text-sky-700"
                            aria-hidden="true"
                          />
                          <span className="truncate text-xs font-medium text-slate-900">
                            {file.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="font-mono text-xs tabular-nums text-slate-500">
                            {formatFileSize(file.sizeBytes)}
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Remove ${file.name}`}
                            onClick={() => handleRemoveFile(file.id)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-sky-600"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </fieldset>

            {/* Error State */}
            {errorMessage && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50/80 px-4 py-3.5 text-sm text-red-900"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-red-900">
                      Unable to generate assessment
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-red-800">
                      {errorMessage}
                    </p>
                    {validationDetails.length > 0 && (
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-red-800">
                        {validationDetails.map((detail) => (
                          <li key={`${detail.field}-${detail.message}`}>
                            {detail.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Submit Row with Live Session Preview */}
            <div className="flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 text-xs text-slate-500">
                <p className="font-medium text-slate-700">
                  <span>5 scenarios</span>
                  <span aria-hidden="true"> · </span>
                  <span>{activeDifficulty.label}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{context}</span>
                  {referenceFiles.length > 0 && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="text-sky-800">
                        {referenceFiles.length}{' '}
                        {referenceFiles.length === 1 ? 'PDF attached' : 'PDFs attached'}
                      </span>
                    </>
                  )}
                </p>
                <p className="mt-0.5 text-slate-500">
                  {referenceFiles.length > 0
                    ? 'Questions will be grounded in your uploaded PDF context with server-side keys.'
                    : 'Generated fresh per session with server-side answer keys.'}
                </p>
              </div>

              <button
                type="submit"
                disabled={!canGenerate}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                <span>Generate Assessment</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Firestore Saved Assessments History */}
      {authReady && (
        <section
          aria-labelledby="saved-history-heading"
          className="overflow-hidden rounded-xl border border-slate-200 bg-white"
        >
          <div className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3 min-w-0">
              <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
              <div className="min-w-0">
                <h2
                  id="saved-history-heading"
                  className="text-sm font-semibold text-slate-950"
                >
                  Saved Assessments (Cloud Firestore)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isSignedIn
                    ? 'Completed diagnostic results, misconception diagnoses, learning paths, and adaptive reports are saved automatically to Firestore.'
                    : 'Sign in with Google to automatically persist your completed assessment results and adaptive reports in Firestore across sessions.'}
                </p>
              </div>
            </div>

            {!isSignedIn && (
              <button
                type="button"
                disabled={isBusy || isSigningIn}
                onClick={onSignIn}
                className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                {isSigningIn ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign in with Google</span>
                  </>
                )}
              </button>
            )}
          </div>

          {(authError || historyError) && (
            <div
              role="alert"
              className="border-t border-red-200 bg-red-50/80 px-6 py-3 text-xs text-red-900"
            >
              <div className="flex items-start gap-2">
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600"
                  aria-hidden="true"
                />
                <span>{authError || historyError}</span>
              </div>
            </div>
          )}

          {isSignedIn && (
            <div className="border-t border-slate-200">
              {isLoadingHistory ? (
                <div className="flex items-center gap-2 px-6 py-5 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-700" aria-hidden="true" />
                  <span>Loading saved assessments from Firestore...</span>
                </div>
              ) : savedAssessments.length === 0 ? (
                <p className="px-6 py-5 text-xs text-slate-500">
                  No saved assessments yet. Complete any diagnostic assessment and it will appear here automatically.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {savedAssessments.map((item) => {
                    const isConfirmingDelete = confirmDeleteId === item.assessmentId;
                    const formattedDate = item.submittedAt
                      ? new Date(item.submittedAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';

                    return (
                      <li
                        key={item.assessmentId}
                        className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-950">
                            {item.topic}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            <span className="capitalize">{item.difficulty}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{item.context}</span>
                            {item.referenceFileNames && item.referenceFileNames.length > 0 && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>
                                  {item.referenceFileNames.length}{' '}
                                  {item.referenceFileNames.length === 1 ? 'PDF' : 'PDFs'}
                                </span>
                              </>
                            )}
                            {formattedDate && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{formattedDate}</span>
                              </>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-xs font-semibold tabular-nums text-slate-800">
                            {item.correctCount}/{item.totalQuestions} ({item.accuracyPercentage}%)
                          </span>

                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  onDeleteSavedAssessment(item.assessmentId);
                                }}
                                className="min-h-[34px] cursor-pointer rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-red-700"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[34px] cursor-pointer rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => onOpenSavedAssessment(item)}
                                className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                              >
                                <span>Open</span>
                                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                aria-label={`Delete saved assessment ${item.topic}`}
                                onClick={() => setConfirmDeleteId(item.assessmentId)}
                                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-sky-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {/* Collapsible Reopen Previous Assessment Section */}
      <section
        aria-labelledby="reopen-heading"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
      >
        <button
          type="button"
          onClick={() => setIsReopenOpen((prev) => !prev)}
          aria-expanded={showReopenForm}
          className="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-4 px-6 py-4 text-left transition-colors duration-150 hover:bg-slate-50/80 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-600"
        >
          <div className="flex items-center gap-3 min-w-0">
            <FolderOpen className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <div className="min-w-0">
              <h2 id="reopen-heading" className="text-sm font-semibold text-slate-950">
                Reopen a Previous Assessment
              </h2>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                Retrieve an active session or submitted evaluation using its Assessment ID.
              </p>
            </div>
          </div>

          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 ${
              showReopenForm ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {showReopenForm && (
          <div className="border-t border-slate-200 bg-slate-50/50 px-6 py-5">
            <form
              onSubmit={handleReopenSubmit}
              className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
            >
              <label htmlFor="reopen-assessment-id" className="sr-only">
                Assessment ID
              </label>
              <input
                id="reopen-assessment-id"
                type="text"
                disabled={isBusy}
                value={reopenId}
                onChange={(event) => setReopenId(event.target.value)}
                placeholder="Paste Assessment ID (UUID)"
                className="min-h-[42px] w-full flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-sky-600 focus:outline-2 focus:outline-sky-600/20"
              />
              <button
                type="submit"
                disabled={reopenId.trim().length < 8 || isBusy}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-900 whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                {isReopening ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Loading...</span>
                  </>
                ) : (
                  <span>Open Assessment</span>
                )}
              </button>
            </form>

            {reopenError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3.5 py-2.5 text-xs text-red-900"
              >
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600"
                  aria-hidden="true"
                />
                <span>{reopenError}</span>
              </div>
            )}
          </div>
        )}
      </section>
    </motion.div>
  );
}
