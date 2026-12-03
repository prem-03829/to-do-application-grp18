import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Send,
  Mic,
  MicOff,
  Sparkles,
  Loader2,
  Calendar,
  Clock,
  Check,
  Ban,
  AlertCircle,
  GripHorizontal,
} from 'lucide-react';
import { aiService } from '../../services/aiService';
import { DailyPlanResponse, ParsedTask } from '../../types';
import { useCreateTask } from '../../hooks/useTasks';
import { useAuth } from '../../context/AuthContext';
import { useSpeechRecognition, DEFAULT_SPEECH_LANGUAGE } from '../../hooks/useSpeechRecognition';
import { CATEGORIES } from '../../services/mock/mockData';
import { dailyPlanStore } from '../../lib/dailyPlanStore';
import { getRoundedUpStartTime } from '../../lib/routeProgress';

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text?: string;
  type?: 'text' | 'task_confirm' | 'daily_plan' | 'error';
  taskData?: ParsedTask;
  taskDecision?: 'added' | 'cancelled' | null;
  planData?: DailyPlanResponse;
}

interface WindowState {
  x: number;
  y: number;
  width: number;
  height: number;
  isOpen: boolean;
}

const STORAGE_KEY = 'taskflow_assistant_state';
const DEFAULT_WIDTH = 380;
const DEFAULT_HEIGHT = 520;
const MIN_WIDTH = 320;
const MAX_WIDTH = 600;
const MIN_HEIGHT = 360;

const getDefaultWindowState = (): WindowState => {
  const isClient = typeof window !== 'undefined';
  const screenW = isClient ? window.innerWidth : 1024;
  const screenH = isClient ? window.innerHeight : 768;
  return {
    x: Math.max(20, screenW - DEFAULT_WIDTH - 24),
    y: Math.max(20, screenH - DEFAULT_HEIGHT - 24),
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    isOpen: false,
  };
};

const loadSavedState = (): WindowState => {
  const def = getDefaultWindowState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    const screenW = window.innerWidth;
    const screenH = window.innerHeight;
    const width = Math.min(Math.max(parsed.width || DEFAULT_WIDTH, MIN_WIDTH), Math.min(MAX_WIDTH, screenW - 20));
    const maxHeight = Math.floor(screenH * 0.8);
    const height = Math.min(Math.max(parsed.height || DEFAULT_HEIGHT, MIN_HEIGHT), maxHeight);
    const x = Math.min(Math.max(0, parsed.x ?? def.x), Math.max(0, screenW - width));
    const y = Math.min(Math.max(0, parsed.y ?? def.y), Math.max(0, screenH - height));
    return {
      x,
      y,
      width,
      height,
      isOpen: Boolean(parsed.isOpen),
    };
  } catch {
    return def;
  }
};

const saveState = (state: WindowState) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // localStorage unavailable or full
  }
};

const EXAMPLE_PROMPTS = [
  'Add a task: submit report Friday',
  'Plan my day',
  'What can you help me with?',
];

export const AssistantChat: React.FC = () => {
  const { user } = useAuth();
  const createTaskMutation = useCreateTask();

  const [windowState, setWindowState] = useState<WindowState>(loadSavedState);
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);

  // Dragging state for window
  const dragRef = useRef<{
    isDragging: boolean;
    startX: number;
    startY: number;
    initialX: number;
    initialY: number;
  }>({
    isDragging: false,
    startX: 0,
    startY: 0,
    initialX: 0,
    initialY: 0,
  });

  // Dragging state for launcher button
  const [launcherPos, setLauncherPos] = useState<{ x: number; y: number } | null>(null);
  const launcherDragRef = useRef<{
    isDragging: boolean;
    hasMoved: boolean;
    startX: number;
    startY: number;
    initialX: number;
    initialY: number;
  }>({
    isDragging: false,
    hasMoved: false,
    startX: 0,
    startY: 0,
    initialX: 0,
    initialY: 0,
  });

  // Resizing state
  const resizeRef = useRef<{
    isResizing: boolean;
    startX: number;
    startY: number;
    initialWidth: number;
    initialHeight: number;
  }>({
    isResizing: false,
    startX: 0,
    startY: 0,
    initialWidth: DEFAULT_WIDTH,
    initialHeight: DEFAULT_HEIGHT,
  });

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      type: 'text',
      text: "Hi! I'm your AI assistant. I can help you add tasks quickly or build a realistic daily schedule for today. How can I help?",
    },
  ]);

  // Persist window state
  useEffect(() => {
    saveState(windowState);
  }, [windowState]);

  // Handle screen resize & clamp position
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 640;
      setIsMobile(mobile);
      if (!mobile) {
        setWindowState((prev) => {
          const maxH = Math.floor(window.innerHeight * 0.8);
          const width = Math.min(Math.max(prev.width, MIN_WIDTH), Math.min(MAX_WIDTH, window.innerWidth - 20));
          const height = Math.min(Math.max(prev.height, MIN_HEIGHT), maxH);
          const x = Math.min(Math.max(0, prev.x), Math.max(0, window.innerWidth - width));
          const y = Math.min(Math.max(0, prev.y), Math.max(0, window.innerHeight - height));
          return { ...prev, x, y, width, height };
        });
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Speech Recognition hook
  const { isListening, isSupported: speechSupported, toggleListening } = useSpeechRecognition({
    language: DEFAULT_SPEECH_LANGUAGE,
    onTranscript: (transcript) => {
      setInputText(transcript);
    },
    onError: (err) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'assistant',
          type: 'error',
          text: err,
        },
      ]);
    },
  });

  // Focus input when chat opens
  useEffect(() => {
    if (windowState.isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
  }, [windowState.isOpen]);

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    if (windowState.isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isTyping, windowState.isOpen]);

  // Handle Escape key to close window
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && windowState.isOpen) {
        setWindowState((prev) => ({ ...prev, isOpen: false }));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [windowState.isOpen]);

  // Double-click header resets position and size
  const handleResetPositionAndSize = useCallback(() => {
    const def = getDefaultWindowState();
    setWindowState((prev) => ({
      ...prev,
      x: def.x,
      y: def.y,
      width: DEFAULT_WIDTH,
      height: DEFAULT_HEIGHT,
    }));
  }, []);

  // Header Pointer Down (Dragging Window)
  const handleHeaderPointerDown = (e: React.PointerEvent) => {
    if (isMobile) return;
    if ((e.target as HTMLElement).closest('button')) return;

    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    dragRef.current = {
      isDragging: true,
      startX: e.clientX,
      startY: e.clientY,
      initialX: windowState.x,
      initialY: windowState.y,
    };
  };

  const handleHeaderPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.isDragging || isMobile) return;
    e.preventDefault();

    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;

    const newX = dragRef.current.initialX + dx;
    const newY = dragRef.current.initialY + dy;

    const currentW = windowState.width;
    const currentH = windowState.height;

    const clampedX = Math.min(Math.max(0, newX), Math.max(0, window.innerWidth - currentW));
    const clampedY = Math.min(Math.max(0, newY), Math.max(0, window.innerHeight - currentH));

    setWindowState((prev) => ({
      ...prev,
      x: clampedX,
      y: clampedY,
    }));
  };

  const handleHeaderPointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current.isDragging) return;
    dragRef.current.isDragging = false;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  // Resize Pointer Down
  const handleResizePointerDown = (e: React.PointerEvent) => {
    if (isMobile) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    resizeRef.current = {
      isResizing: true,
      startX: e.clientX,
      startY: e.clientY,
      initialWidth: windowState.width,
      initialHeight: windowState.height,
    };
  };

  const handleResizePointerMove = (e: React.PointerEvent) => {
    if (!resizeRef.current.isResizing || isMobile) return;
    e.preventDefault();

    const dw = e.clientX - resizeRef.current.startX;
    const dh = e.clientY - resizeRef.current.startY;

    const maxH = Math.floor(window.innerHeight * 0.8);
    const maxW = Math.min(MAX_WIDTH, window.innerWidth - windowState.x);

    const newWidth = Math.min(Math.max(resizeRef.current.initialWidth + dw, MIN_WIDTH), maxW);
    const newHeight = Math.min(
      Math.max(resizeRef.current.initialHeight + dh, MIN_HEIGHT),
      Math.min(maxH, window.innerHeight - windowState.y)
    );

    setWindowState((prev) => ({
      ...prev,
      width: newWidth,
      height: newHeight,
    }));
  };

  const handleResizePointerUp = (e: React.PointerEvent) => {
    if (!resizeRef.current.isResizing) return;
    resizeRef.current.isResizing = false;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  // Launcher drag handler
  const handleLauncherPointerDown = (e: React.PointerEvent) => {
    if (isMobile) return;
    const rect = launcherRef.current?.getBoundingClientRect();
    launcherDragRef.current = {
      isDragging: true,
      hasMoved: false,
      startX: e.clientX,
      startY: e.clientY,
      initialX: rect ? rect.left : 20,
      initialY: rect ? rect.top : window.innerHeight - 76,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleLauncherPointerMove = (e: React.PointerEvent) => {
    if (!launcherDragRef.current.isDragging || isMobile) return;
    const dx = e.clientX - launcherDragRef.current.startX;
    const dy = e.clientY - launcherDragRef.current.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      launcherDragRef.current.hasMoved = true;
    }
    const newX = Math.min(Math.max(10, launcherDragRef.current.initialX + dx), window.innerWidth - 66);
    const newY = Math.min(Math.max(10, launcherDragRef.current.initialY + dy), window.innerHeight - 66);
    setLauncherPos({ x: newX, y: newY });
  };

  const handleLauncherPointerUp = (e: React.PointerEvent) => {
    if (!launcherDragRef.current.isDragging) return;
    const wasMoved = launcherDragRef.current.hasMoved;
    launcherDragRef.current.isDragging = false;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (!wasMoved) {
      setWindowState((prev) => ({ ...prev, isOpen: true }));
    }
  };

  // Only render for regular users (hidden for admins)
  if (user?.role === 'admin') {
    return null;
  }

  const handleSendMessage = async (customText?: string) => {
    const textToSend = (customText || inputText).trim();
    if (!textToSend || isTyping) return;

    if (textToSend.length > 500) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'assistant',
          type: 'error',
          text: 'Message exceeds 500 characters. Please shorten it.',
        },
      ]);
      return;
    }

    const userMsgId = `user-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        sender: 'user',
        type: 'text',
        text: textToSend,
      },
    ]);

    setInputText('');
    setIsTyping(true);

    try {
      const res = await aiService.assistant(textToSend);

      if (res.intent === 'add_task' && res.task) {
        setMessages((prev) => [
          ...prev,
          {
            id: `task-${Date.now()}`,
            sender: 'assistant',
            type: 'task_confirm',
            taskData: {
              title: res.task?.title || '',
              description: res.task?.description || '',
              priority: res.task?.priority || 'medium',
              status: res.task?.status || 'pending',
              due_date: res.task?.due_date || null,
            },
            taskDecision: null,
          },
        ]);
      } else if (res.intent === 'daily_plan') {
        const rounded = getRoundedUpStartTime();
        const endWindowMinutes = 18 * 60; // 18:00

        // If rounded start time is after 18:00, do not generate automatically; ask user for a window
        if (rounded.totalMinutes >= endWindowMinutes) {
          setMessages((prev) => [
            ...prev,
            {
              id: `reply-${Date.now()}`,
              sender: 'assistant',
              type: 'text',
              text: `It's already past 6:00 PM (${rounded.time}). What time window would you like me to plan for (for example, until 9:00 PM or 10:00 PM)? You can also open the schedule planner on your dashboard.`,
            },
          ]);
        } else {
          try {
            const planRes = await aiService.dailyPlan(rounded.time, '18:00');
            // Auto-save daily plan to dailyPlanStore for the current user
            dailyPlanStore.save(user?.id, {
              startTime: rounded.time,
              endTime: '18:00',
              summary: planRes.summary,
              provider: planRes.provider,
              plan: planRes.plan,
            });

            setMessages((prev) => [
              ...prev,
              {
                id: `plan-${Date.now()}`,
                sender: 'assistant',
                type: 'daily_plan',
                planData: planRes,
              },
            ]);
          } catch {
            setMessages((prev) => [
              ...prev,
              {
                id: `err-${Date.now()}`,
                sender: 'assistant',
                type: 'error',
                text: 'Could not generate daily timetable right now. Please try again.',
              },
            ]);
          }
        }
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `reply-${Date.now()}`,
            sender: 'assistant',
            type: 'text',
            text: res.reply || "I can help you add tasks and plan your day. Try saying 'Add a task' or 'Plan my day'.",
          },
        ]);
      }
    } catch (err: any) {
      let errorText = 'Something went wrong. Please try again.';
      if (err?.response?.status === 429) {
        errorText = 'Rate limit exceeded (maximum 10 requests per minute). Please wait a moment before asking again.';
      } else if (err?.response?.data?.error) {
        errorText = err.response.data.error;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'assistant',
          type: 'error',
          text: errorText,
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleSaveEditedTask = async (
    msgId: string,
    taskDetails: {
      title: string;
      description: string;
      priority: 'low' | 'medium' | 'high';
      status: 'pending' | 'in_progress' | 'completed';
      due_date: string;
      category: string;
    }
  ) => {
    setSavingTaskId(msgId);
    try {
      await createTaskMutation.mutateAsync({
        title: taskDetails.title.trim(),
        description: taskDetails.description.trim(),
        priority: taskDetails.priority,
        status: taskDetails.status,
        dueDate: taskDetails.due_date,
        category: taskDetails.category || 'Project Development',
        userId: user?.id,
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                taskDecision: 'added',
                taskData: {
                  ...m.taskData!,
                  title: taskDetails.title.trim(),
                  description: taskDetails.description.trim(),
                  priority: taskDetails.priority,
                  status: taskDetails.status,
                  due_date: taskDetails.due_date,
                },
              }
            : m
        )
      );
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'assistant',
          type: 'error',
          text: 'Failed to save task to your list. Please try again.',
        },
      ]);
    } finally {
      setSavingTaskId(null);
    }
  };

  const handleCancelTask = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId ? { ...m, taskDecision: 'cancelled' } : m
      )
    );
  };

  return (
    <>
      {/* 1. Launcher button: light UI, round, soft shadow, thin neutral border, draggable */}
      {!windowState.isOpen && (
        <button
          ref={launcherRef}
          type="button"
          onPointerDown={handleLauncherPointerDown}
          onPointerMove={handleLauncherPointerMove}
          onPointerUp={handleLauncherPointerUp}
          onClick={() => {
            if (isMobile) {
              setWindowState((prev) => ({ ...prev, isOpen: true }));
            }
          }}
          aria-label="Open assistant"
          title="Open assistant"
          style={
            !isMobile && launcherPos
              ? { left: `${launcherPos.x}px`, top: `${launcherPos.y}px` }
              : undefined
          }
          className={`${
            isMobile || !launcherPos ? 'fixed bottom-5 left-5' : 'fixed'
          } z-40 w-12 h-12 rounded-full bg-white text-indigo-600 hover:bg-slate-50 border border-slate-200/90 shadow-md hover:shadow-lg flex items-center justify-center transition-all hover:scale-105 active:scale-95 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 cursor-pointer select-none`}
        >
          <Sparkles className="w-5 h-5 text-indigo-600" aria-hidden="true" />
        </button>
      )}

      {/* 2. Open Floating Window */}
      {windowState.isOpen && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="AI Assistant"
          style={
            isMobile
              ? undefined
              : {
                  left: `${windowState.x}px`,
                  top: `${windowState.y}px`,
                  width: `${windowState.width}px`,
                  height: `${windowState.height}px`,
                }
          }
          className={
            isMobile
              ? 'fixed inset-x-0 bottom-0 z-40 w-full max-h-[85vh] h-[540px] bg-white rounded-t-2xl border-t border-slate-200 shadow-2xl flex flex-col overflow-hidden select-text'
              : 'fixed z-40 bg-white rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden select-text'
          }
        >
          {/* Header with drag grip and Close (X) control */}
          <div
            onPointerDown={handleHeaderPointerDown}
            onPointerMove={handleHeaderPointerMove}
            onPointerUp={handleHeaderPointerUp}
            onDoubleClick={handleResetPositionAndSize}
            title={!isMobile ? 'Drag to move. Double-click to reset position and size.' : undefined}
            className={`p-3 bg-slate-50 border-b border-slate-200 text-slate-800 flex items-center justify-between shrink-0 select-none ${
              !isMobile ? 'cursor-move' : ''
            }`}
          >
            {/* Grip & Title */}
            <div className="flex items-center gap-2">
              {!isMobile && (
                <div
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-move"
                  aria-hidden="true"
                >
                  <GripHorizontal className="w-4 h-4" />
                </div>
              )}
              <div className="w-6 h-6 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <span className="text-[14px] font-semibold text-slate-900 leading-none">
                Assistant
              </span>
            </div>

            {/* Header controls: Close (X) only */}
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => setWindowState((prev) => ({ ...prev, isOpen: false }))}
                aria-label="Close assistant"
                title="Close (Esc)"
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Container */}
          <div
            className="flex-1 p-3.5 space-y-3.5 overflow-y-auto bg-slate-50/40 text-[13px]"
            aria-live="polite"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.sender === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                {/* Standard text bubble */}
                {msg.type === 'text' && (
                  <div
                    className={`max-w-[85%] p-3 rounded-xl text-[13px] leading-relaxed ${
                      msg.sender === 'user'
                        ? 'bg-indigo-600 text-white rounded-br-xs'
                        : 'bg-white text-slate-800 border border-slate-200 shadow-xs rounded-bl-xs'
                    }`}
                  >
                    {msg.text}
                  </div>
                )}

                {/* Inline error bubble */}
                {msg.type === 'error' && (
                  <div className="max-w-[90%] p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[13px] flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                    <span>{msg.text}</span>
                  </div>
                )}

                {/* Editable Task Confirmation Card */}
                {msg.type === 'task_confirm' && msg.taskData && (
                  <EditableTaskCard
                    key={msg.id}
                    msgId={msg.id}
                    taskData={msg.taskData}
                    decision={msg.taskDecision}
                    isSaving={savingTaskId === msg.id}
                    onSave={handleSaveEditedTask}
                    onCancel={handleCancelTask}
                  />
                )}

                {/* Daily Plan Timetable Card */}
                {msg.type === 'daily_plan' && msg.planData && (
                  <div className="w-full max-w-[95%] p-3.5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-2.5">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
                        <Clock className="w-4 h-4 text-indigo-600" />
                        <span>Today's Daily Schedule</span>
                      </div>
                      {msg.planData.provider && (
                        <span className="text-[12px] text-slate-400 uppercase font-medium">
                          {msg.planData.provider}
                        </span>
                      )}
                    </div>

                    <p className="text-[13px] text-slate-700 font-medium leading-relaxed">
                      {msg.planData.summary}
                    </p>

                    {msg.planData.plan.length > 0 ? (
                      <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                        {msg.planData.plan.map((item, idx) => (
                          <div
                            key={idx}
                            className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 text-[13px] space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-1 text-[13px] font-semibold text-indigo-700">
                              <span>
                                {item.start} - {item.end}
                              </span>
                            </div>
                            <div className="font-medium text-slate-800 text-[13px]">
                              Task #{item.taskId}
                            </div>
                            {item.note && (
                              <div className="text-[13px] text-slate-500 italic">
                                "{item.note}"
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-3 text-center bg-slate-50 rounded-lg text-[13px] text-slate-500">
                        No pending tasks scheduled for this window.
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[13px] text-emerald-700 font-medium">
                      <div className="flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Saved to your dashboard</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Typing Indicator */}
            {isTyping && (
              <div className="flex items-center gap-1.5 p-3 max-w-[70px] bg-white rounded-xl rounded-bl-xs border border-slate-200 text-slate-400">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:0.2s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:0.4s]" />
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Example Prompts Pill List (if conversation has only welcome message) */}
          {messages.length === 1 && !isTyping && (
            <div className="px-3.5 py-2 bg-white border-t border-slate-100 flex flex-wrap gap-1.5">
              {EXAMPLE_PROMPTS.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSendMessage(prompt)}
                  className="text-[13px] font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-3 py-1 rounded-full border border-indigo-200 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Input Footer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-1.5 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Ask me anything, e.g. Add report Friday..."
              disabled={isTyping}
              className="flex-1 px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
              aria-label="Assistant chat input"
            />

            {/* Mic button */}
            <button
              type="button"
              onClick={toggleListening}
              disabled={isTyping || !speechSupported}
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
                  ? 'Stop listening'
                  : 'Start voice input'
              }
              className={`p-2 rounded-lg transition-colors focus:outline-none ${
                !speechSupported
                  ? 'text-slate-300 cursor-not-allowed'
                  : isListening
                  ? 'bg-rose-100 text-rose-600 animate-pulse'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
              }`}
            >
              {isListening ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>

            {/* Send button (primary app style: indigo-600, disabled opacity clearly readable) */}
            <button
              type="submit"
              disabled={isTyping || !inputText.trim()}
              aria-label="Send message"
              title="Send"
              className="p-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-indigo-300 disabled:cursor-not-allowed transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1 shrink-0"
            >
              {isTyping ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </form>

          {/* Resize handle in bottom-right corner (desktop only) */}
          {!isMobile && (
            <div
              onPointerDown={handleResizePointerDown}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerUp}
              title="Drag to resize window"
              aria-hidden="true"
              className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize flex items-end justify-end p-0.5 select-none text-slate-400 hover:text-slate-600"
            >
              <svg
                viewBox="0 0 6 6"
                className="w-2.5 h-2.5 fill-current"
                aria-hidden="true"
              >
                <circle cx="5" cy="5" r="0.8" />
                <circle cx="5" cy="2.5" r="0.8" />
                <circle cx="2.5" cy="5" r="0.8" />
              </svg>
            </div>
          )}
        </div>
      )}
    </>
  );
};

// Sub-component: Editable Task Confirmation Card
interface EditableTaskCardProps {
  msgId: string;
  taskData: ParsedTask;
  decision: 'added' | 'cancelled' | null | undefined;
  isSaving: boolean;
  onSave: (
    msgId: string,
    taskDetails: {
      title: string;
      description: string;
      priority: 'low' | 'medium' | 'high';
      status: 'pending' | 'in_progress' | 'completed';
      due_date: string;
      category: string;
    }
  ) => void;
  onCancel: (msgId: string) => void;
}

const EditableTaskCard: React.FC<EditableTaskCardProps> = ({
  msgId,
  taskData,
  decision,
  isSaving,
  onSave,
  onCancel,
}) => {
  const [title, setTitle] = useState(taskData.title || '');
  const [description, setDescription] = useState(taskData.description || '');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>(
    taskData.priority || 'medium'
  );
  const [status, setStatus] = useState<'pending' | 'in_progress' | 'completed'>(
    taskData.status || 'pending'
  );
  const [dueDate, setDueDate] = useState<string>(taskData.due_date || '');
  const [category, setCategory] = useState<string>('Project Development');

  const isTitleValid = title.trim().length >= 1 && title.trim().length <= 120;
  const isDueDateValid = /^\d{4}-\d{2}-\d{2}$/.test(dueDate.trim());
  const isValid = isTitleValid && isDueDateValid;

  const isDisabled = isSaving || decision !== null;

  if (decision === 'added') {
    return (
      <div className="w-full max-w-[95%] p-3.5 bg-white border border-emerald-200 rounded-xl shadow-xs space-y-2">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-emerald-700">
          <Check className="w-4 h-4 shrink-0" />
          <span>Added "{title.trim()}"</span>
        </div>
      </div>
    );
  }

  if (decision === 'cancelled') {
    return (
      <div className="w-full max-w-[95%] p-3.5 bg-slate-100 border border-slate-200 rounded-xl text-slate-600 text-[13px] flex items-center gap-2">
        <Ban className="w-4 h-4 shrink-0 text-slate-400" />
        <span>Cancelled, nothing was saved.</span>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[95%] p-3.5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-3 text-[13px]">
      <div className="flex items-center gap-1.5 font-semibold text-slate-900 border-b border-slate-100 pb-2">
        <Sparkles className="w-4 h-4 text-indigo-600" />
        <span>Confirm or edit task</span>
      </div>

      <div className="space-y-2.5">
        {/* Title */}
        <div>
          <label className="block text-[13px] font-medium text-slate-700 mb-1">
            Title <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={title}
            disabled={isDisabled}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
              }
            }}
            placeholder="Task title (required, max 120 chars)"
            className={`w-full px-2.5 py-1.5 text-[13px] bg-slate-50 border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors ${
              !isTitleValid ? 'border-rose-300' : 'border-slate-200'
            }`}
          />
          {!isTitleValid && (
            <p className="text-[12px] text-rose-600 mt-0.5">
              Title is required (1-120 characters).
            </p>
          )}
        </div>

        {/* Description */}
        <div>
          <label className="block text-[13px] font-medium text-slate-700 mb-1">
            Description
          </label>
          <textarea
            rows={2}
            value={description}
            disabled={isDisabled}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add details (optional)..."
            className="w-full px-2.5 py-1.5 text-[13px] bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors resize-none"
          />
        </div>

        {/* Priority & Status */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[13px] font-medium text-slate-700 mb-1">
              Priority
            </label>
            <select
              value={priority}
              disabled={isDisabled}
              onChange={(e) => setPriority(e.target.value as any)}
              className="w-full px-2 py-1.5 text-[13px] bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>

          <div>
            <label className="block text-[13px] font-medium text-slate-700 mb-1">
              Status
            </label>
            <select
              value={status}
              disabled={isDisabled}
              onChange={(e) => setStatus(e.target.value as any)}
              className="w-full px-2 py-1.5 text-[13px] bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
            >
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </div>

        {/* Due date & Category */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[13px] font-medium text-slate-700 mb-1">
              Due Date <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type="date"
                value={dueDate}
                disabled={isDisabled}
                onChange={(e) => setDueDate(e.target.value)}
                className={`w-full px-2 py-1.5 text-[13px] bg-slate-50 border rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors ${
                  !isDueDateValid ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
                }`}
              />
            </div>
            {!isDueDateValid && (
              <p className="text-[12px] text-rose-600 mt-0.5 font-medium flex items-center gap-1">
                <Calendar className="w-3 h-3 shrink-0" />
                <span>Pick a due date</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-[13px] font-medium text-slate-700 mb-1">
              Category
            </label>
            <select
              value={category}
              disabled={isDisabled}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-2 py-1.5 text-[13px] bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Buttons: Cancel & Add task (using app's primary indigo button style) */}
      <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
        <button
          type="button"
          disabled={isDisabled}
          onClick={() => onCancel(msgId)}
          className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 text-[13px] font-medium transition-colors shadow-2xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={isDisabled || !isValid}
          onClick={() =>
            onSave(msgId, {
              title,
              description,
              priority,
              status,
              due_date: dueDate,
              category,
            })
          }
          className="flex-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:bg-indigo-300 disabled:cursor-not-allowed text-[13px] font-medium transition-colors shadow-xs flex items-center justify-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1"
        >
          {isSaving ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <span>Add task</span>
          )}
        </button>
      </div>
    </div>
  );
};
