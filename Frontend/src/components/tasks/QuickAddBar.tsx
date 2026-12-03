import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Send, Loader2, Sparkles, Check, X, Calendar, AlertCircle } from 'lucide-react';
import { aiService, ParsedTask } from '../../services/aiService';
import { useCreateTask } from '../../hooks/useTasks';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';

// Speech recognition language default
const DEFAULT_SPEECH_LANGUAGE = 'en-IN';

// Cross-browser SpeechRecognition type definition
interface IWindow extends Window {
  SpeechRecognition?: any;
  webkitSpeechRecognition?: any;
}

export const QuickAddBar: React.FC = () => {
  const { user } = useAuth();
  const createTaskMutation = useCreateTask();

  const [text, setText] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [previewTask, setPreviewTask] = useState<ParsedTask | null>(null);

  const recognitionRef = useRef<any>(null);

  // Check speech recognition support and clean up on unmount
  useEffect(() => {
    const win = window as unknown as IWindow;
    const SpeechRecognitionClass = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      setSpeechSupported(false);
    }

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore cleanup abort errors
        }
      }
    };
  }, []);

  const handleToggleListening = () => {
    setErrorMessage(null);

    if (isListening) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setIsListening(false);
      return;
    }

    const win = window as unknown as IWindow;
    const SpeechRecognitionClass = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      setSpeechSupported(false);
      return;
    }

    try {
      const recognition = new SpeechRecognitionClass();
      recognition.lang = DEFAULT_SPEECH_LANGUAGE;
      recognition.interimResults = true;
      recognition.continuous = false;

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        if (transcript) {
          setText(transcript);
        }
      };

      recognition.onerror = (event: any) => {
        setIsListening(false);
        if (event.error === 'not-allowed') {
          setErrorMessage('Microphone access was denied. Please allow microphone permissions in your browser.');
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setErrorMessage('Could not record audio. Try typing or use the New Task form.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err: any) {
      setIsListening(false);
      setErrorMessage('Failed to start voice input. Please try again or type.');
    }
  };

  const handleSubmitText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const trimmed = text.trim();
    if (!trimmed) return;

    if (trimmed.length > 500) {
      setErrorMessage('Input exceeds 500 characters. Please shorten your description.');
      return;
    }

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }

    setErrorMessage(null);
    setIsParsing(true);
    setPreviewTask(null);

    try {
      const parsed = await aiService.parseTask(trimmed);
      setPreviewTask(parsed);
    } catch {
      setErrorMessage("Couldn't understand that. Try again or use the New Task form.");
    } finally {
      setIsParsing(false);
    }
  };

  const handleConfirmAdd = async () => {
    if (!previewTask) return;

    setIsSaving(true);
    setErrorMessage(null);

    try {
      const defaultDate = new Date().toISOString().split('T')[0];
      await createTaskMutation.mutateAsync({
        title: previewTask.title,
        description: previewTask.description || '',
        priority: previewTask.priority || 'medium',
        status: previewTask.status || 'pending',
        dueDate: previewTask.due_date || defaultDate,
        category: 'Project Development',
        userId: user?.id,
      });

      // Clear input and preview on successful save
      setText('');
      setPreviewTask(null);
    } catch {
      setErrorMessage('Failed to save the task. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelPreview = () => {
    setPreviewTask(null);
  };

  const getPriorityBadgeVariant = (priority: string) => {
    switch (priority) {
      case 'high':
        return 'danger';
      case 'medium':
        return 'warning';
      case 'low':
        return 'primary';
      default:
        return 'default';
    }
  };

  const isBusy = isParsing || isSaving;

  return (
    <div className="w-full space-y-3">
      {/* Quick Add Input Bar */}
      <form
        onSubmit={handleSubmitText}
        className="relative flex items-center gap-2 bg-white rounded-xl border border-slate-200/90 shadow-2xs p-1.5 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20 transition-all"
      >
        <div className="flex-1 flex items-center gap-2 pl-3">
          <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden="true" />
          <input
            type="text"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmitText();
              }
            }}
            placeholder="Quick add: e.g. Submit report Friday, high priority"
            disabled={isBusy}
            maxLength={550}
            className="w-full text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none disabled:opacity-60"
            aria-label="Quick add task input"
          />
        </div>

        {/* Listening indicator */}
        {isListening && (
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 text-[11px] font-medium shrink-0 animate-pulse">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
            <span>Listening...</span>
          </div>
        )}

        {/* Action Controls */}
        <div className="flex items-center gap-1 shrink-0 pr-1">
          {/* Microphone button */}
          <button
            type="button"
            onClick={handleToggleListening}
            disabled={isBusy || !speechSupported}
            title={
              !speechSupported
                ? 'Voice input works in Chrome or Edge'
                : isListening
                ? 'Stop listening'
                : 'Start voice input'
            }
            aria-label={
              !speechSupported
                ? 'Voice input works in Chrome or Edge'
                : isListening
                ? 'Stop voice recording'
                : 'Start voice input'
            }
            className={`p-2 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
              !speechSupported
                ? 'text-slate-300 cursor-not-allowed'
                : isListening
                ? 'bg-rose-100 text-rose-600 hover:bg-rose-200'
                : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
            }`}
          >
            {isListening ? (
              <MicOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Mic className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          {/* Submit / Send button */}
          <button
            type="submit"
            disabled={isBusy || !text.trim()}
            aria-label="Submit quick add task"
            title="Parse with AI (Enter)"
            className="p-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 disabled:hover:bg-indigo-600 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/30 shrink-0"
          >
            {isParsing ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </form>

      {/* Inline Live Feedback / Errors */}
      <div aria-live="polite">
        {errorMessage && (
          <div className="flex items-center gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3.5 py-2 rounded-lg">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* Task Confirmation Preview */}
      {previewTask && (
        <div
          className="p-3.5 bg-slate-50 border border-slate-200/90 rounded-xl space-y-3 animate-in fade-in"
          aria-live="polite"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs sm:text-sm font-semibold text-slate-900">
                  {previewTask.title}
                </span>
                <Badge
                  variant={getPriorityBadgeVariant(previewTask.priority)}
                  size="sm"
                  className="capitalize text-[10px] py-0"
                >
                  {previewTask.priority}
                </Badge>
                <Badge variant="default" size="sm" className="capitalize text-[10px] py-0">
                  {previewTask.status.replace('_', ' ')}
                </Badge>
                {previewTask.due_date && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <Calendar className="w-3 h-3" />
                    {previewTask.due_date}
                  </span>
                )}
              </div>
              {previewTask.description && (
                <p className="text-xs text-slate-600 leading-relaxed">
                  {previewTask.description}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCancelPreview}
                disabled={isSaving}
                leftIcon={<X className="w-3.5 h-3.5" />}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleConfirmAdd}
                isLoading={isSaving}
                disabled={isSaving}
                leftIcon={<Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                Add task
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
